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
  [/user_(\d+)_\w+/g, "user_$1"],
  [/\b(past\d+)-[0-9a-f]{8}@/g, "$1@"],
  // A link with a key in it, and any other key.
  [
    /\b(receipt|stop|gift|pickup|calendar|claim|web|join|email-back|sign-everyone-out|invite|arrived|friend|files\/private\/\w+)\/[\w.-]{16,}/g,
    "$1/KEY",
  ],
  [/(?<![\w-])[\w-]{32,}(?![\w-])/g, "KEY"],
  // Codes that are thrown anew each time: to sign in, for a tablet, the word that proves whose page it is, and one that stands alone in a letter.
  [/\b\d{3} \d{3}\b/g, "CODE"],
  [/(\/tablet\/|\btype )[A-Z\d]{3} ?[A-Z\d]{3}\b/g, "$1CODE"],
  [/\beightblocks-\d{4}\b/g, "eightblocks-CODE"],
  [/“\d{4}”/g, "“CODE”"],
  [/^\d{4}(?=\\?$)/gm, "CODE"],
  [/\bending (\d{4}|CODE)\b/g, "ending 0000"],
  // A clock that runs while the page is looked at.
  [/\b\d+:\d\d (left|until)\b/g, "0:00 $1"],
  [/\bfor \d+:\d\d\b(?! [ap]m)/g, "for 0:00"],
  [/^\d+:\d\d$/gm, "0:00"],
  [/\bin \d+ seconds?\b/g, "in 0 seconds"],
];
/** The code for the counter is thrown anew each time. An email or a page says it first as "code: 1234". */
const codesIn = (text) =>
  [...text.matchAll(/[Cc]ode:? (\d{4})\b|[Cc]ode:? (\d \d \d \d)\b/g)].map((m) =>
    (m[1] ?? m[2]).replaceAll(" ", ""),
  );
const masked = (text, codes) => {
  // First of all: the number of its port can be the code of somebody.
  let it = text.replace(/localhost:\d+/g, "localhost");
  // Not where the same four numbers stand in something else: "60647", "EB-1008".
  for (const code of codes)
    for (const way of [code, [...code].join(" ")])
      it = it.replace(new RegExp(`(?<![\\w-])${way}(?![\\w-])`, "g"), "CODE");
  for (const [what, instead] of MASKS) it = it.replace(what, instead);
  return it;
};
/** What goes away by itself after a moment: "Saved". Whether a look still finds it is chance. */
const passing = (names) => [...(names ?? "").matchAll(/^- status: "?(.+?)"?$/gm)].map((m) => m[1]);

/** Lines of text, without what differs by chance. */
function plain(look, codes) {
  const { key: _key, look: _look, ...saw } = look;
  const inAnyOrder = (list) => {
    const order = (x) => masked(JSON.stringify(x).replace(ID, "#").replaceAll("\\n", "\n"), codes);
    return list
      .map((x) => [order(x), JSON.stringify(x)])
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, x]) => x);
  };
  for (const what of ["mails", "notices"]) if (saw[what]) saw[what] = inAnyOrder(saw[what]);
  const gone = passing(saw.names);
  if (saw.says) saw.says = saw.says.split("\n").filter((l) => !gone.includes(l.trim()));
  // The browser tells a screen reader the title of a page a moment later.
  if (saw.names) saw.names = saw.names.split("\n").filter((l) => !/^- (alert|status)(: |$)/.test(l));
  const text = JSON.stringify(saw, null, 1).replaceAll("\\n", "\n").replaceAll('\\"', '"');
  const ids = [...new Set(text.match(ID))];
  return masked(
    text.replace(ID, (id) => `#${ids.indexOf(id) + 1}`),
    codes,
  )
    .split("\n")
    .map((l) => l.trimEnd());
}

const AN_HOUR = /\b(\d{1,2}):(\d\d)\s([ap]m)\b/g;
/** On a slow machine somebody presses a minute later. */
const NEAR = 2;
/** Each line without its hours, and these in minutes. */
const withoutHours = (lines) =>
  lines.map((l) => ({
    line: l,
    rest: l.replace(AN_HOUR, "0:00"),
    at: [...l.matchAll(AN_HOUR)].map(
      (m) => (Number(m[1]) % 12) * 60 + Number(m[2]) + (m[3] === "pm" ? 720 : 0),
    ),
  }));
const isSame = (a, b) =>
  a.line === b.line ||
  (a.at.length > 0 && a.rest === b.rest && a.at.every((m, i) => Math.abs(m - b.at[i]) <= NEAR));

/** The lines that only one of them has, in their order. */
function differing(before, after) {
  const [a, b] = [withoutHours(before), withoutHours(after)];
  const rows = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      rows[i][j] = isSame(a[i], b[j]) ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
  const gone = [];
  const come = [];
  for (let i = 0, j = 0; i < a.length || j < b.length; ) {
    if (i < a.length && j < b.length && isSame(a[i], b[j])) [i, j] = [i + 1, j + 1];
    else if (j >= b.length || (i < a.length && rows[i + 1][j] >= rows[i][j + 1]))
      gone.push(a[i++].line.trim());
    else come.push(b[j++].line.trim());
  }
  return { gone, come };
}

/** Many people do many things at once there, and who is first is different each time. */
const BY_CHANCE = ["test/busy.test.ts"];

const load = (file) => {
  const looks = new Map();
  const codes = new Map();
  for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
    const look = JSON.parse(line);
    if (BY_CHANCE.some((name) => look.key.startsWith(name))) continue;
    looks.set(`${look.key}\n${look.look}`, look);
    codes.set(look.key, new Set([...(codes.get(look.key) ?? []), ...codesIn(line)]));
  }
  return { looks, codes };
};

/** Each difference once, with the number of looks that have it and the first place. */
function compare(before, after) {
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
  // No `process.exit`: it cuts off what a pipe has not taken yet, and a long list ended in the middle.
  const judge = (before, after) => {
    process.exitCode = tell(compare(before, after)) === 0 ? 0 : 1;
  };
  if (args[0] === "--compare") return judge(args[1], args[2]);
  const suites = args.filter((a) => a in SUITES);
  const more = args.filter((a) => !(a in SUITES));
  const root = git("rev-parse", "--show-toplevel");
  // Several copies of this repository can stand on one computer.
  const home = path.join(os.tmpdir(), "said", path.basename(root));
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
  judge(before, after);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(process.argv.slice(2));
