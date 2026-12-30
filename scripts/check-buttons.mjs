// A button that asks our server can fail: there is no signal, somebody was faster, or it is our mistake. Then it says so, in words. Whoever takes
// `busy` and `run` from one of our hooks and leaves `wrong` out has built a button that does nothing and says nothing. Run with `pnpm lint`. Exits 1
// and lists every place.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const WHERE = ["apps/web/src", "apps/mobile/src", "apps/roasters/src", "packages/phone"];
const files = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", ...WHERE], {
  cwd: root,
  encoding: "utf8",
})
  .split("\n")
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));

const TAKES = /const (\{[^}]*\}|\w+) = use(?:Press|PersonPress|Tap|Call|AtOnce)\(([^)]*)\)/g;
const problems = [];
let buttons = 0;
for (const file of files) {
  const text = readFileSync(path.join(root, file), "utf8");
  for (const [all, takes = "", how = ""] of text.matchAll(TAKES)) {
    buttons++;
    // "Follow" has no room for words, so a short word at the edge of the screen says it (`say`).
    if (/aloud: true/.test(how) || /\bwrong\b/.test(takes)) continue;
    // `const press = usePress()`, or the rest of it: then its words are taken further down.
    const rest = takes.startsWith("{") ? /\.\.\.(\w+)/.exec(takes)?.[1] : takes;
    const after = text.slice(text.indexOf(all) + all.length);
    if (rest && new RegExp(`\\b${rest}\\.wrong\\b|\\.\\.\\.${rest}\\b`).test(after)) continue;
    problems.push(`${file}: ${all.replace(/\s+/g, " ")}`);
  }
}

if (problems.length > 0) {
  console.error(
    `These buttons do not say it when something did not work:\n${problems.map((p) => `  - ${p}`).join("\n")}`,
  );
  process.exit(1);
}
console.log(`Buttons check passed (${buttons} places that ask our server).`);
