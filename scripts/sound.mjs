// Is the code sound, and may this change go in? CLAUDE.md says what an agent does with the answer.
//
//   pnpm sound                  what is open: Important findings, and changes that nobody has reviewed
//   pnpm sound --change <base>  may this change go in? CI asks it for every pull request. Without a base: origin/main
//
// What a linter can count stands in biome.json: how tangled a function may be and how long a file. This is only the rest.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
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

/** The tests that were there before and are not, or are not the same. `diff`: git diff without lines around it. */
export const oldTests = (diff) =>
  lines(diff).flatMap(
    (line) => /^-\s*(?:test|it)(?:\.\w+(?:\([^)]*\))?)*\(\s*["'`](.+?)["'`]/.exec(line)?.[1] ?? [],
  );

/** Every limit by its name, from quality.json and biome.json. In biome.json one rule can have a number for each folder. */
export const limitsIn = (quality, biome) => [
  ...Object.entries(JSON.parse(quality || "{}").oneChange ?? {}),
  ...[...biome.matchAll(/"(maxAllowedComplexity|maxLines)": (\d+)/g)].map(([, name, n]) => [name, Number(n)]),
];
/** Limits that are higher than they were, or gone. */
export const raised = (before, after) =>
  before.flatMap(([name, n], i) =>
    after[i]?.[0] === name && after[i][1] <= n
      ? []
      : [
          `${name} was ${n} and is ${after[i]?.[0] === name ? after[i][1] : "gone"}. Only Mike raises a limit.`,
        ],
  );
const ESCAPES =
  /biome-ignore(-all|-start)? lint\/(complexity\/noExcessiveCognitiveComplexity|style\/noExcessiveLinesPerFile)/;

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
  const code = ["--", "apps", "packages", "db"];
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
  const files = lines(git("ls-files")).filter(
    (f) => kindOf(f) === "product" && existsSync(path.join(root, f)),
  );
  const problems = [
    ...tooMuch(addedSince(from), oneChange),
    ...raised(
      limitsIn(was(from, "quality.json"), was(from, "biome.json")),
      limitsIn(read("quality.json"), read("biome.json")),
    ),
    ...files
      .filter((f) => ESCAPES.test(read(f)))
      .map((f) => `${f} goes around a limit of the linter. Split it instead.`),
  ];
  if (process.env.CI) {
    const verdicts = git("log", "--format=%B", `${from}..HEAD`).match(/^Reviewed: sound/gm) ?? [];
    const review = missingReview({
      isReviewed: notReviewed(from).length === 0,
      verdicts: verdicts.length,
      touches: lines(git("diff", "--name-only", "--no-renames", from)),
      risky: twoReviewers,
    });
    if (review) problems.push(review);
  }
  const old = oldTests(
    git("diff", "--unified=0", "--no-renames", from, "--", "*.test.ts", "*.test.tsx", "*.spec.ts"),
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
