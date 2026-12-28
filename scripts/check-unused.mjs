// Everything that a file hands out is used somewhere in the product. What only a test uses, or nobody, is often a rule that was written
// down and never asked: a message that nobody sends, or a number that stands a second time on a page.
// Run with `pnpm lint`. Exits 1 and lists every name.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const TEST = /\.test\.tsx?$|\/tests?\/|\/testing\/|^apps\/(stage|e2e)\//;
/** Next, and the router of the app, ask for these by their name. */
const FOR_NEXT =
  /^(metadata|generateMetadata|viewport|dynamic|size|contentType|GET|POST|proxy|config|register|onRequestError|unstable_settings|redirectSystemPath)$/;
/** Only a test can use them, and it has a reason. */
const FOR_TESTS = new Set([
  // Compares both lists of first words with the folders of the website.
  "apps/web/src/private-paths.ts PUBLIC",
  // The type of the whole server, for the tests that start it.
  "apps/api/src/server.ts Server",
  // Every kind of email, so that the browser tests can say which one they never saw.
  "packages/backend/src/mail/mail-room.ts MAIL_NAMES",
]);

const files = ["apps", "packages"]
  .flatMap((folder) =>
    readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
      .filter(
        (f) =>
          f.isFile() &&
          /\.tsx?$/.test(f.name) &&
          !/node_modules|\.next|apps\/mobile\/dist/.test(f.parentPath),
      )
      .map((f) => path.relative(root, path.join(f.parentPath, f.name)).split(path.sep).join("/")),
  )
  .filter((f) => !f.endsWith(".d.ts"));

const NAME = /[A-Za-z_$][\w$]*/g;
/** Without comments, and without what a file only passes on. A page of the app is passed on as `default`, and that is its use. */
const plain = (text) =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|\s)\/\/.*$/gm, "$1")
    .replace(/export (?:type )?(?:\{[^}]*\}|\*(?: as \w+)?) from "[^"]+";/g, (all) =>
      / as default\b/.test(all) ? all : "",
    );
const texts = new Map(files.map((f) => [f, plain(readFileSync(path.join(root, f), "utf8"))]));
const usedIn = new Map();
for (const [file, text] of texts)
  for (const name of new Set(text.match(NAME) ?? [])) usedIn.set(name, [...(usedIn.get(name) ?? []), file]);

const unused = [];
for (const [file, text] of texts) {
  if (TEST.test(file)) continue;
  for (const [, name] of text.matchAll(
    /^export (?:async )?(?:const|function|class|type|interface) ([\w$]+)/gm,
  )) {
    if (FOR_NEXT.test(name) || FOR_TESTS.has(`${file} ${name}`)) continue;
    const isUsedHere = text.match(new RegExp(`(?<![\\w$])${name}(?![\\w$])`, "g")).length > 1;
    const others = usedIn.get(name).filter((f) => f !== file && !TEST.test(f));
    if (!isUsedHere && others.length === 0) unused.push(`${file}  ${name}`);
  }
}
if (unused.length > 0) {
  console.error(`Nobody in the product uses these:\n${unused.join("\n")}`);
  process.exit(1);
}
console.log(`Unused check passed (${files.length} files).`);
