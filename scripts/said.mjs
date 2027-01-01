// What does every page, email, notice and lock screen say before a change, and what after it? For a change that nobody should see.
//
//   pnpm said                               every browser test and every test of the server
//   pnpm said website tests/orders.spec.ts  only some of them: website, app, roasters or server, and what else Playwright or Vitest takes
//   pnpm said --compare a.jsonl b.jsonl     two recordings that are there already, as on GitHub
//
// "Before" is where this branch left `overhaul` or `main`, in a second folder. Without a commit since then, and nothing changed, the
// same code runs twice: then no difference may show. The worker stands right behind the server, so nothing depends on the moment.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SUITES = {
  website: {
    build: ["--filter", "@eightblocks/web", "build"],
    run: ["--filter", "@eightblocks/e2e", "exec", "playwright", "test", "--project=computer"],
  },
  app: {
    build: ["--filter", "@eightblocks/mobile", "browser"],
    run: ["--filter", "@eightblocks/e2e", "app", "--project=iphone"],
  },
  roasters: {
    build: ["--filter", "@eightblocks/roasters", "browser"],
    run: ["--filter", "@eightblocks/e2e", "roasters", "--project=iphone", "--project=ipad"],
  },
  server: { build: null, run: ["--filter", "@eightblocks/stage", "exec", "vitest", "run"] },
};

// ---- What is not the same twice, and says nothing ----------------------------------------------------------------------

const ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const MASKS = [
  [/localhost:\d+/g, "localhost"],
  [/user_(\d+)_\w+/g, "user_$1"],
  // A link with a key in it, and any other key.
  [
    /\b(receipt|stop|gift|pickup|calendar|claim|web|join|email-back|sign-everyone-out|invite|arrived|friend)\/[\w-]{16,}/g,
    "$1/KEY",
  ],
  [/\b[\w-]{32,}\b/g, "KEY"],
  // A clock that runs while the page is looked at.
  [/\b\d+:\d\d left\b/g, "0:00 left"],
  [/\bin \d+ seconds?\b/g, "in 0 seconds"],
];
/** The code for the counter is thrown anew each time. An email or a page says it first as "code: 1234". */
const codesIn = (text) =>
  [...text.matchAll(/[Cc]ode:? (\d{4})\b|[Cc]ode:? (\d \d \d \d)\b/g)].map((m) =>
    (m[1] ?? m[2]).replaceAll(" ", ""),
  );

/** Lines of text, without what differs by chance. */
export function plain(look, codes) {
  const inAnyOrder = (list) => list.map((x) => JSON.stringify(x)).sort();
  const { key: _key, look: _look, ...saw } = look;
  for (const what of ["mails", "notices"]) if (saw[what]) saw[what] = inAnyOrder(saw[what]);
  // The browser tells a screen reader the title of a page a moment later.
  if (saw.names) saw.names = saw.names.split("\n").filter((l) => !l.startsWith("- alert: "));
  let text = JSON.stringify(saw, null, 1).replaceAll("\\n", "\n").replaceAll('\\"', '"');
  const ids = [...new Set(text.match(ID))];
  text = text.replace(ID, (id) => `#${ids.indexOf(id) + 1}`);
  for (const code of codes) text = text.replaceAll(code, "CODE").replaceAll([...code].join(" "), "CODE");
  for (const [what, instead] of MASKS) text = text.replace(what, instead);
  return text.split("\n").map((l) => l.trimEnd());
}

/** The lines that only one of them has, in their order. */
export function differing(a, b) {
  const rows = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      rows[i][j] = a[i] === b[j] ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
  const gone = [];
  const come = [];
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && a[i] === b[j]) [i, j] = [i + 1, j + 1];
    else if (j >= b.length || (i < a.length && rows[i + 1][j] >= rows[i][j + 1])) gone.push(a[i++].trim());
    else come.push(b[j++].trim());
  }
  return { gone, come };
}

const load = (file) => {
  const looks = new Map();
  const codes = new Map();
  for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
    const look = JSON.parse(line);
    looks.set(`${look.key}\n${look.look}`, look);
    codes.set(look.key, new Set([...(codes.get(look.key) ?? []), ...codesIn(line)]));
  }
  return { looks, codes };
};

/** Each difference once, with the number of looks that have it and the first place. */
export function compare(before, after) {
  const [a, b] = [load(before), load(after)];
  const found = new Map();
  let same = 0;
  for (const [at, look] of a.looks) {
    const now = b.looks.get(at);
    if (!now) continue;
    const { gone, come } = differing(plain(look, a.codes.get(look.key)), plain(now, b.codes.get(look.key)));
    if (gone.length + come.length === 0) {
      same++;
      continue;
    }
    const what = [...new Set(gone.map((l) => `- ${l}`)), ...new Set(come.map((l) => `+ ${l}`))].join("\n");
    const known = found.get(what);
    found.set(what, { times: (known?.times ?? 0) + 1, first: known?.first ?? look });
  }
  return {
    same,
    found: [...found].map(([what, o]) => ({ what, ...o })).sort((x, y) => y.times - x.times),
    gone: [...a.looks.keys()].filter((k) => !b.looks.has(k)),
    come: [...b.looks.keys()].filter((k) => !a.looks.has(k)),
  };
}

const MOST_LINES = 6;
function tell({ same, found, gone, come }) {
  const different = found.reduce((sum, f) => sum + f.times, 0);
  for (const { what, times, first } of found) {
    console.log(
      `\n${times === 1 ? "once" : `${times} times`}, first in: ${first.key} | look ${first.look} | ${first.at ?? ""}`,
    );
    for (const sign of ["- ", "+ "]) {
      const lines = what.split("\n").filter((l) => l.startsWith(sign));
      for (const line of lines.slice(0, MOST_LINES)) console.log(`   ${line.slice(0, 240)}`);
      if (lines.length > MOST_LINES) console.log(`   ${sign}and ${lines.length - MOST_LINES} more lines`);
    }
  }
  for (const [list, when] of [
    [gone, "before"],
    [come, "after"],
  ])
    if (list.length > 0)
      console.log(`\n${list.length} looks only ${when}, such as: ${list[0].replace("\n", " | look ")}`);
  console.log(`\n${same} looks say the same. ${different} differ, in ${found.length} ways.`);
  return different + gone.length + come.length;
}

// ---- Running both ------------------------------------------------------------------------------------------------------

const git = (...how) => execFileSync("git", how, { encoding: "utf8" }).trim();
const pnpm = (cwd, how, env = {}) =>
  spawnSync("pnpm", how, { cwd, stdio: "inherit", env: { ...process.env, ...env } }).status;

function record(where, suites, more, to) {
  rmSync(to, { force: true });
  for (const name of suites) {
    const { build, run } = SUITES[name];
    if (build && pnpm(where, build) !== 0) throw new Error(`${name} cannot be built in ${where}`);
    // A test that fails has written down what it saw until then.
    if (pnpm(where, [...run, ...more], { SAID: to, WORKER_MS: "0" }) !== 0)
      console.log(`Not every test of ${name} passed in ${where}.`);
  }
  if (!existsSync(to)) throw new Error(`Nothing was written down in ${where}`);
  return to;
}

function main(args) {
  if (args[0] === "--compare") process.exit(tell(compare(args[1], args[2])) === 0 ? 0 : 1);
  const suites = args.filter((a) => a in SUITES);
  const more = args.filter((a) => !(a in SUITES));
  const root = git("rev-parse", "--show-toplevel");
  const home = path.join(os.tmpdir(), "said");
  mkdirSync(home, { recursive: true });
  const trunk = ["origin/overhaul", "origin/main"].find(
    (b) => spawnSync("git", ["rev-parse", "-q", "--verify", b]).status === 0,
  );
  const base = git("merge-base", "HEAD", trunk ?? "HEAD");
  const old = path.join(home, "code");
  if (existsSync(old)) git("-C", old, "checkout", "-q", "--detach", base);
  else git("worktree", "add", "-q", "--detach", old, base);
  if (pnpm(old, ["install", "--frozen-lockfile", "--silent"]) !== 0)
    throw new Error(`pnpm install fails in ${old}`);
  const all = suites.length > 0 ? suites : Object.keys(SUITES);
  const before = record(old, all, more, path.join(home, "before.jsonl"));
  const after = record(root, all, more, path.join(home, "after.jsonl"));
  process.exit(tell(compare(before, after)) === 0 ? 0 : 1);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2));
