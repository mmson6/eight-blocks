// Every address that is written in the code leads to a page of the website. A link that nobody has pressed yet is found here and not
// by a customer. What an address holds of its own (`${…}`) counts as one word. An address is put together in one place,
// packages/contracts/src/paths.ts, so whoever puts one together by hand is listed, too.
// Run with `pnpm lint`. Exits 1 and lists every address without a page.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isPage, PAGES } from "../packages/testing/src/pages.ts";

const root = path.resolve(import.meta.dirname, "..");
const files = (folder, end) =>
  readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && end.test(f.name) && !f.parentPath.includes("node_modules"))
    .map((f) => path.join(f.parentPath, f.name));

/** The words of an address, in quotes or in backticks. What stands in `${…}` may hold quotes of its own. */
const TEXT = '["`]((?:\\$\\{[^}]*\\}|[^"`$])*)["`]';
/** One after the other: `"a"`, or `isNew ? "a" : "b"`. */
const EITHER = new RegExp(`(?:^|[?:])\\s*${TEXT}`, "g");

/** What somebody hands over: `f(a, g(b, c))` is `a` and `g(b, c)`. */
function handedOver(text, from) {
  const all = [""];
  let depth = 0;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if ("([{".includes(c)) depth++;
    else if (")]}".includes(c) && depth-- === 0) return all.map((a) => a.trim());
    if (c === "," && depth === 0) all.push("");
    else all[all.length - 1] += c;
  }
  return all;
}

/** Functions that make an address: which of what they get is the page, and what stands before it. */
const MADE_BY = [
  [/\bpaths\.shop\(/g, 1, "/roaster/x/"],
  [/\bpaths\.business\(/g, 1, "/business/x/"],
  [/\bpaths\.admin\(/g, 0, "/admin/"],
  [/\bpaths\.order\(/g, 1, "/orders/x/"],
  [/\bpaths\.regular\(/g, 1, "/orders/regular/x/"],
  [/\bpaths\.claim\(/g, 1, "/claim/x/"],
  [/\bworkFor\(/g, 1, "/roaster/x/"],
  [/\b(?:push|replace|redirect)\((?=["`]\/)/g, 0, ""],
];
const WRITTEN = [[new RegExp(`\\b(?:to|href)=\\{?(?=["\`]/)${TEXT}`, "g"), ""]];
const BACK = [
  [/app\/roaster\//, "/roaster/x/"],
  [/app\/admin\//, "/admin/"],
  [/app\/business\//, "/business/x/"],
];
/** An address that somebody puts together: a page of a city, of a shop or of an invite, signing in, or anything behind the name of the website. */
const BY_HAND =
  /\$\{[^}]*\}\/(?:coffee|roasters|near|told)\b|\bwebUrl\}\/(?!pictures|test-label|v1\/)|["`]\/(?:roaster|join|prepared|claim)\/\$\{|["`]\/signin\?/g;
/** Files that anybody can fetch, and what the API answers itself. */
const NO_PAGE = /^\/(pictures|files-to-fill|files|v1)\//;

const wrong = [];
const byHand = [];
let count = 0;
for (const file of [
  ...files(path.join(root, "apps/web/app"), /\.tsx?$/),
  ...files(path.join(root, "apps/web/src"), /\.tsx?$/),
  ...files(path.join(root, "packages/backend/src"), /\.ts$/),
  ...files(path.join(root, "apps/api/src"), /\.ts$/),
  ...files(path.join(root, "apps/mobile/src"), /\.tsx?$/),
  ...files(path.join(root, "apps/roasters/src"), /\.tsx?$/),
]) {
  if (/\.test\.tsx?$|\/gallery\//.test(file)) continue;
  const text = readFileSync(file, "utf8");
  const look = (at, before, words) => {
    // A page that names itself in a variable, or something at the end that may be empty.
    if (/^\$\{(here|page)\}/.test(words)) return;
    const address = `${before}${words.replace(/(?<=\w)\$\{[^}]*\}$/, "").replace(/\$\{[^}]*\}/g, "x")}`;
    if (NO_PAGE.test(address)) return;
    count++;
    if (isPage(address)) return;
    wrong.push(`${path.relative(root, file)}:${text.slice(0, at).split("\n").length}  ${address}`);
  };
  // The apps have pages of their own.
  const isOwn = /apps\/(mobile|roasters)\//.test(file);
  for (const found of isOwn && file.endsWith("src/paths.ts") ? [] : text.matchAll(BY_HAND))
    byHand.push(`${path.relative(root, file)}:${text.slice(0, found.index).split("\n").length}  ${found[0]}`);
  if (isOwn) continue;
  for (const [call, nth, before] of MADE_BY)
    for (const found of text.matchAll(call)) {
      const page = handedOver(text, found.index + found[0].length)[nth] ?? "";
      for (const [, words] of page.matchAll(EITHER)) look(found.index, before, words);
    }
  for (const [pattern, before] of WRITTEN)
    for (const found of text.matchAll(pattern)) look(found.index, before, found[1]);
  const back = BACK.find(([where]) => where.test(file))?.[1];
  if (back)
    for (const found of text.matchAll(/\bback=(\{[^}]*\}|"[^"]*")/g))
      for (const [, words] of found[1].replace(/^\{|\}$/g, "").matchAll(EITHER))
        look(found.index, back, words);
}
if (wrong.length > 0) {
  console.error(`These addresses lead to no page:\n${wrong.join("\n")}`);
  process.exit(1);
}
if (byHand.length > 0) {
  console.error(`Take these addresses from packages/contracts/src/paths.ts:\n${byHand.join("\n")}`);
  process.exit(1);
}
console.log(`Address check passed (${count} addresses, ${PAGES.length} pages).`);
