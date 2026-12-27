// One class, one meaning. All styles reach every page, so a name that two files style by itself gives one page the look of the other,
// and nobody sees it who works on only one of them. A file may still say how something of another file looks inside of its own parts.
// Run with `pnpm lint`. Exits 1 and lists every name.

import { readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const FILES = [
  "packages/ui/src/tokens.css",
  "packages/ui/src/kit.css",
  "packages/ui/src/charts.css",
  "apps/web/app/site.css",
  "apps/web/app/shop.css",
  "apps/web/app/ours.css",
];

/** The files in which a class stands alone: `.card { … }`, and not `.gift .card { … }`. */
const homes = new Map();
for (const file of FILES) {
  const text = readFileSync(path.join(root, file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, selectors] of text.matchAll(/([^{}]+)\{/g))
    for (const one of selectors.split(",")) {
      const name = /^\s*\.([a-zA-Z][\w-]*)\s*$/.exec(one)?.[1];
      if (name) homes.set(name, new Set([...(homes.get(name) ?? []), file]));
    }
}
const twice = [...homes].filter(([, files]) => files.size > 1);
if (twice.length > 0) {
  console.error(
    `These classes mean two things:\n${twice.map(([name, files]) => `.${name}  ${[...files].join(", ")}`).join("\n")}`,
  );
  process.exit(1);
}
console.log(`Style check passed (${homes.size} classes).`);
