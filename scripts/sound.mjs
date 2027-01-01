// Is the code sound, and may this change go in? CLAUDE.md says what an agent does with the answer.
//
//   pnpm sound                  what is open: Important findings, and changes that nobody has reviewed
//   pnpm sound --change <base>  may this change go in? CI asks it for every pull request. Without a base: origin/main
//

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const git = (...args) =>
  execFileSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 1e9,
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
const lines = (text) => text.split("\n").filter(Boolean);
const read = (file) => readFileSync(path.join(root, file), "utf8");
/** A clone that somebody made in a hurry does not reach back far enough. */
function needs(commit) {
  try {
    git("merge-base", commit, "HEAD");
  } catch {
    console.error(`This clone does not know ${commit}. Run: git fetch --unshallow origin`);
    process.exit(2);
  }
}

const CODE = /\.(ts|tsx|mjs|css|sql|swift|kt)$/;
const GENERATED = /(^|\/)(light|answers|next-env\.d)\.ts$|postgres\/schema\.ts$/;
const TEST = /\.(test|spec)\.|\/(tests?|testing|flows)\/|^apps\/(e2e|stage)\/|^packages\/testing\//;
/** "product", "test", or null for what nobody writes by hand. */
export const kindOf = (file) =>
  !CODE.test(file) || GENERATED.test(file) ? null : TEST.test(file) ? "test" : "product";

/** `added`: new lines less deleted ones, of product code and of tests. */
export function tooMuch(added, allowed) {
  const problems = [];
  if (added.product > allowed.productLines)
    problems.push(
      `${added.product} more lines of product code, and one change may add ${allowed.productLines}. Split it, take something out, or ask Mike.`,
    );
  const forTests = Math.max(allowed.testLines, added.product);
  if (added.test > forTests)
    problems.push(
      `${added.test} more lines of tests, and this change may add ${forTests}. Ask the three questions of .claude/rules/tests.md for each new test.`,
    );
  return problems;
}

const TEST_BEGINS =
  /^\s*(?:test|it)(?:\.\w+(?:\([^)]*\))?)*\(\s*$|^\s*(?:test|it)(?:\.\w+(?:\([^)]*\))?)*\(\s*["'`](.+?)["'`]/;
/**
 * The tests of before that are gone now, or not the same: for each line that is gone, the test in which it stood. `diff`: git diff without lines
 * around it. `before`: what stood in a file.
 */
export function oldTests(diff, before) {
  const found = new Set();
  let file = "";
  for (const line of lines(diff)) {
    file = /^--- a\/(.+)$/.exec(line)?.[1] ?? file;
    const [, from, many = "1"] = /^@@ -(\d+)(?:,(\d+))? /.exec(line) ?? [];
    // Nothing of before is gone here. In a new file there is no before.
    if (!from || many === "0") continue;
    const source = before(file).split("\n");
    for (let at = Number(from) - 1; at < Number(from) - 1 + Number(many); at++) {
      let begins = at;
      while (begins >= 0 && !TEST_BEGINS.test(source[begins])) begins--;
      const title =
        TEST_BEGINS.exec(source[begins] ?? "")?.[1] ?? source[begins + 1]?.match(/["'`](.+?)["'`]/)?.[1];
      found.add(`${file}: ${begins < 0 ? "above its first test" : title}`);
    }
  }
  return [...found];
}

/** Limits of quality.json that are higher than they were, or gone. */
export const raised = (before, after) =>
  Object.entries(before).flatMap(([name, n]) =>
    after[name] <= n ? [] : [`${name} was ${n} and is ${after[name] ?? "gone"}. Only Mike raises a limit.`],
  );

/** The lines below "## Important" and below "## Nits" of docs/FINDINGS.md. */
export const findings = (text) => {
  const below = (title) =>
    (text.split(new RegExp(`^## ${title}.*$`, "m"))[1] ?? "").split(/^## /m)[0].match(/^- .+$/gm) ?? [];
  return { important: below("Important"), nits: below("Nits") };
};

/** The commits that say "Reviewed: sound", once for each reviewer. */
const reviews = (since) => lines(git("log", "--format=%H", "--grep=^Reviewed: sound", `${since}..HEAD`));
/** A commit that says "Reviewed: sound" speaks for everything before it. */
function notReviewed(since) {
  needs(since);
  // What only tells people something needs no reviewer.
  const code = ["--", ".", ":(exclude)docs", ":(exclude)pnpm-lock.yaml"];
  return lines(
    git("log", "--no-merges", "--format=%h  %s", "HEAD", "--not", since, ...reviews(since), ...code),
  );
}

function addedSince(from) {
  const added = { product: 0, test: 0 };
  const count = (file, n) => {
    const kind = kindOf(file);
    if (kind) added[kind] += n;
  };
  for (const line of lines(git("diff", "--numstat", "--no-renames", from))) {
    const [more, less, file] = line.split("\t");
    count(file, Number(more) - Number(less));
  }
  for (const file of lines(git("ls-files", "--others", "--exclude-standard")))
    count(file, read(file).split("\n").length);
  return added;
}
const was = (commit, file) => (git("ls-tree", commit, file) === "" ? "" : git("show", `${commit}:${file}`));

/** What is missing: each change needs one reviewer, and two if it touches money, who may what, or private data. */
export function missingReview({ isReviewed, verdicts, touches, risky }) {
  const why = touches.find((file) => risky.some((folder) => file.startsWith(folder)));
  if (!isReviewed)
    return "No commit of this change says “Reviewed: sound”. Let the reviewer look at it (CLAUDE.md, Review).";
  if (why && verdicts < 2)
    return `It touches ${why}, so a second reviewer has to say “Reviewed: sound” as well.`;
  return null;
}

function mayItGoIn(base, { oneChange, twoReviewers }) {
  needs(base);
  const from = git("merge-base", base, "HEAD");
  const before = { oneChange: {}, twoReviewers: [], ...JSON.parse(was(from, "quality.json") || "{}") };
  const problems = [...tooMuch(addedSince(from), oneChange), ...raised(before.oneChange, oneChange)];
  if (process.env.CI) {
    const verdicts = git("log", "--format=%B", `${from}..HEAD`).match(/^Reviewed: sound/gm) ?? [];
    const review = missingReview({
      isReviewed: notReviewed(from).length === 0,
      verdicts: verdicts.length,
      touches: lines(git("diff", "--name-only", "--no-renames", from)),
      // Nobody takes a folder off the list and changes it at once.
      risky: [...before.twoReviewers, ...twoReviewers],
    });
    if (review) problems.push(review);
  }
  const old = oldTests(
    git("diff", "-w", "--unified=0", "--no-renames", from, "--", "*.test.*", "*.spec.ts"),
    (file) => was(from, file),
  );
  if (old.length > 0)
    console.log(`Old tests that this change touches, for the reviewer:\n  ${old.join("\n  ")}\n`);
  console.log(problems.length === 0 ? "This change may go in." : problems.join("\n"));
  return problems.length === 0;
}

function isItSound({ lastAudit }) {
  const { important, nits } = findings(read("docs/FINDINGS.md"));
  const open = lastAudit ? notReviewed(lastAudit) : [];
  const since = open.length === 0 ? "and nothing else has changed" : "but not these changes:";
  console.log(`Findings   ${important.length} Important open, ${nits.length} nits noted (docs/FINDINGS.md)`);
  console.log(`Reviewed   ${lastAudit ? `all up to ${lastAudit}, ${since}` : "never as a whole"}`);
  for (const line of open) console.log(`             ${line}`);
  const isSound = lastAudit !== null && important.length === 0 && open.length === 0;
  console.log(
    isSound
      ? "\nSOUND. Another review would only find nits. Do not start one."
      : `\nNOT SOUND YET. Work on what is listed above and on nothing else.${lastAudit ? "" : " The first audit ends the overhaul (docs/OVERHAUL.md)."}`,
  );
  return isSound;
}

if (process.argv[1] === import.meta.filename) {
  const [mode, base] = process.argv.slice(2);
  const quality = JSON.parse(read("quality.json"));
  process.exitCode = (mode === "--change" ? mayItGoIn(base ?? "origin/main", quality) : isItSound(quality))
    ? 0
    : 1;
}
