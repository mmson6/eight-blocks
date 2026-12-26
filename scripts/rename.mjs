// pnpm rename "Long Pier" longpier.market LP
//
// Another name for everything: pages, emails, the agreement, the documents, the code, the tables. It is meant for one day, before
// anything is on the internet. After that the tables hold the old word, and people have the old address in their emails.
// The name of today stands in name.json. A logo cannot be written, so at the end it says what is left to do by hand.

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "..");

const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** How a name is written in the different places. */
const forms = ({ name, address, letters }) => ({
  name,
  // `eightblocks` in an address, a table or a file, `EightBlocks` inside a word of the code, "EIGHT BLOCKS" on a bank statement.
  short: name.replaceAll(" ", "").toLowerCase(),
  joined: name
    .split(" ")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(""),
  loud: name.toUpperCase(),
  address,
  backwards: address.split(".").reverse().join("."),
  letters,
  small: letters.toLowerCase(),
});

export function check({ name, address, letters }) {
  if (!/^[A-Z][A-Za-z]*( [A-Z][A-Za-z]*)*$/.test(name ?? ""))
    throw new Error('A name has letters and spaces, and each word begins with a capital: "Long Pier"');
  if (name.length > 22) throw new Error("A bank statement has room for 22 letters");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(address ?? ""))
    throw new Error("An address looks like longpier.market");
  if (!/^[A-Z]{2}$/.test(letters ?? ""))
    throw new Error("Two capitals stand before the number of an order: LP");
}

/** Writes the new name wherever the old one stands. */
export function renamer(from, to) {
  const [was, is] = [forms(from), forms(to)];
  const article = /^[AEIOU]/.test(is.name) ? "n" : "";
  const swaps = [
    [was.backwards, () => is.backwards],
    [was.address, () => is.address],
    [was.loud, () => is.loud],
    // "a Hereabouts order", "an Eight Blocks order"
    [`\\b([Aa])n? (?=${literal(was.name)}\\b)`, (_, a) => `${a}${article} `, "pattern"],
    // Inside a word of the code, or behind the @ of an email address, a name has no space.
    [`(?<=[a-z@])${was.joined}`, () => is.joined, "pattern"],
    [was.name, () => is.name],
    ...(was.joined === was.name ? [] : [[was.joined, () => is.joined]]),
    [was.short, () => is.short],
  ].map(([find, by, pattern]) => [new RegExp(pattern ? find : literal(find), "g"), by]);
  const letters = [
    [new RegExp(`\\b${was.letters}\\b`, "g"), is.letters],
    [new RegExp(`\\b${was.small}(?=[_-])`, "g"), is.small],
  ];
  return (text, { isLockFile = false } = {}) => {
    let done = text;
    for (const [find, by] of swaps) done = done.replace(find, by);
    // The lock file is full of random letters, and two of them are quickly found.
    if (!isLockFile) for (const [find, by] of letters) done = done.replace(find, by);
    return done;
  };
}

function start(program, args) {
  const { status, stdout } = spawnSync(program, args, {
    cwd: root,
    stdio: ["inherit", program === "git" ? "pipe" : "inherit", "inherit"],
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (status !== 0) throw new Error(`"${program} ${args[0]}" failed`);
  return stdout ?? "";
}

export function rename(to, run = start) {
  check(to);
  const from = JSON.parse(readFileSync(path.join(root, "name.json"), "utf8"));
  if (run("git", ["status", "--porcelain"]).trim() !== "")
    throw new Error("Something is not committed. Commit it first, so that everything can be taken back.");
  const written = renamer(from, to);
  let files = 0;
  for (const file of run("git", ["ls-files", "-z"]).split("\0").filter(Boolean)) {
    const at = path.join(root, file);
    const bytes = readFileSync(at);
    // A photo or a PDF.
    if (!bytes.includes(0)) {
      const text = bytes.toString("utf8");
      const next = written(text, { isLockFile: file === "pnpm-lock.yaml" });
      if (next !== text) {
        writeFileSync(at, next);
        files++;
      }
    }
    const called = written(file);
    if (called !== file) {
      mkdirSync(path.dirname(path.join(root, called)), { recursive: true });
      renameSync(at, path.join(root, called));
    }
  }
  run("pnpm", ["install"]);
  run("pnpm", ["format"]);
  return files;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [name, address, letters] = process.argv.slice(2);
  try {
    const files = rename({ name, address, letters });
    console.log(`
${files} files say "${name}" now. Look at them with \`git diff\`, then:

1. The logo: draw it again in assets/brand and in apps/web/public, in the same files. Its shape stands in
   apps/web/src/frames/logo.tsx, the mark alone in packages/ui/src/logo-mark.tsx and apps/web/app/icon.svg.
2. The agreement as a PDF: docs/DEPLOY.md, "Another name".
3. A new database on your computer: \`docker compose down --volumes && docker compose up -d\`
4. \`pnpm lint && pnpm typecheck && pnpm test && pnpm openapi && pnpm e2e\``);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
