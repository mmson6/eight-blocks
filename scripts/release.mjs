// pnpm release staging|production
//
// One release, always in the same order (docs/DEPLOY.md, part 5). The database first: a change only adds, so the servers of
// before go on working with it. Then the API and the worker, then the website, and then a look whether all of it answers.
// NOT YET RUN on Fly.io. Its test runs it with a stand-in for every program.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");
const WHERE = JSON.parse(readFileSync(path.join(root, "release.json"), "utf8"));
/** What becomes part of the scripts in the browser, so the website has to know it while it is built. */
const IN_THE_BROWSER = ["NEXT_PUBLIC_MAP_TILES_URL", "NEXT_PUBLIC_MAP_CREDIT"];

function start(program, args, env = {}) {
  const { status, stdout } = spawnSync(program, args, {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["inherit", program === "git" ? "pipe" : "inherit", "inherit"],
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`"${program} ${args[0]}" failed. Nothing after it was done.`);
  return (stdout ?? "").trim();
}

/** Asks again for two minutes: a new machine needs a moment. */
async function answers(url, isRight, { ask, wait }) {
  let last = "no answer";
  for (let n = 0; n < 24; n++) {
    try {
      const answer = await ask(url);
      const text = await answer.text();
      if (answer.ok && isRight(text)) return;
      last = `${answer.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await wait(5000);
  }
  throw new Error(`${url} does not answer as it should: ${last}`);
}

export async function release(target, tools = {}) {
  const { run = start, env = process.env, ask = fetch, say = console.log } = tools;
  const wait = tools.wait ?? ((ms) => new Promise((later) => setTimeout(later, ms)));
  const where = Object.hasOwn(WHERE, target ?? "") ? WHERE[target] : null;
  if (!where) throw new Error(`Where to? pnpm release ${Object.keys(WHERE).join("|")}`);
  if (run("git", ["status", "--porcelain"]) !== "")
    throw new Error("Something is not committed. A release is always a commit, so we can come back to it.");
  const commit = run("git", ["rev-parse", "--short=12", "HEAD"]);
  const name = `MIGRATION_DATABASE_URL_${target.toUpperCase()}`;
  const owner = env[name];
  if (!owner) throw new Error(`${name} is missing: the login that owns the tables of ${target}`);

  say(`1 of 4. The database of ${target}`);
  run("pnpm", ["db:migrate"], { MIGRATION_DATABASE_URL: owner });
  say("2 of 4. The API and the worker");
  run("fly", ["deploy", ".", "--config", "fly.api.toml", "--app", where.api, "--no-public-ips"]);
  say("3 of 4. The website");
  const args = [`RELEASE=${commit}`, ...IN_THE_BROWSER.filter((n) => env[n]).map((n) => `${n}=${env[n]}`)];
  run("fly", [
    ...["deploy", ".", "--config", "fly.web.toml", "--app", where.web],
    ...args.flatMap((a) => ["--build-arg", a]),
  ]);
  say("4 of 4. Does it answer?");
  const look = { ask, wait };
  await answers(`${where.url}/readyz`, (text) => text.includes('"ok"'), look);
  await answers(`${where.url}/workerz`, (text) => text.includes('"ok"'), look);
  await answers(`${where.url}/`, (text) => text.includes(`data-dpl-id="${commit}"`), look);
  say(`${target} runs ${commit} now: ${where.url}`);
  return commit;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await release(process.argv[2]).catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
