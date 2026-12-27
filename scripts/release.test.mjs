import assert from "node:assert/strict";
import test from "node:test";
import { release } from "./release.mjs";

const COMMIT = "0123456789ab";

/** A stand-in for every program and for the site. Remembers what was started. */
function tools({ dirty = "", fails = "", page = `<html data-dpl-id="${COMMIT}">`, slow = 0, env = {} } = {}) {
  const started = [];
  let asked = 0;
  return {
    started,
    run(program, args, more) {
      started.push({ line: [program, ...args].join(" "), more });
      if (fails && started.at(-1).line.includes(fails)) throw new Error("failed");
      if (program === "git") return args[0] === "status" ? dirty : COMMIT;
      return "";
    },
    env: { MIGRATION_DATABASE_URL_STAGING: "postgres://owner@staging", ...env },
    ask: async (url) =>
      ++asked <= slow
        ? new Response("", { status: 502 })
        : new Response(url.endsWith("z") ? '{"status":"ok"}' : page, { status: 200 }),
    wait: async () => {},
    say: () => {},
  };
}
const programs = (t) => t.started.map((s) => s.line).filter((l) => !l.startsWith("git"));

test("first the database, then the API, then the website", async () => {
  const t = tools({ slow: 3, env: { NEXT_PUBLIC_MAP_CREDIT: "© somebody" } });
  assert.equal(await release("staging", t), COMMIT);
  assert.deepEqual(programs(t), [
    "pnpm db:migrate",
    "fly deploy . --config fly.api.toml --app eightblocks-api-staging --no-public-ips",
    `fly deploy . --config fly.web.toml --app eightblocks-staging --build-arg RELEASE=${COMMIT} --build-arg NEXT_PUBLIC_MAP_CREDIT=© somebody`,
  ]);
  const [migrate] = t.started.filter((s) => s.line === "pnpm db:migrate");
  assert.deepEqual(migrate.more, { MIGRATION_DATABASE_URL: "postgres://owner@staging" });
});

test("stops where something fails, so the old website goes on with the old API", async () => {
  const t = tools({ fails: "fly.api.toml" });
  await assert.rejects(release("staging", t));
  assert.equal(programs(t).length, 2);
});

test("never releases to the wrong place, or something that nobody can find again", async () => {
  await assert.rejects(release("live", tools()), /staging\|production/);
  await assert.rejects(release("toString", tools()), /staging\|production/);
  await assert.rejects(release("staging", tools({ dirty: " M a.ts" })), /not committed/);
  // The login of one place is never taken for the other.
  const t = tools();
  await assert.rejects(release("production", t), /MIGRATION_DATABASE_URL_PRODUCTION/);
  assert.deepEqual(programs(t), []);
});

test("says so when the site still shows the release of before", async () => {
  await assert.rejects(release("staging", tools({ page: '<html data-dpl-id="old">' })), /does not answer/);
});
