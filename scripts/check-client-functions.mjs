// A page is put together on the server. From a file with "use client" it can only place a component there: a function or a
// constant of such a file is not there, and the page fails when somebody opens it. The compiler does not see that, so we do.
// Run with `pnpm lint`. Exits 1 and lists every place.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const app = path.join(root, "apps/web/app");

const ENTRY =
  /^(page|layout|route|template|default|not-found|sitemap|robots|manifest|opengraph-image)\.tsx?$/;
const entries = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? entries(full) : ENTRY.test(e.name) ? [full] : [];
  });

const IMPORT = /import\s+(type\s+)?([^'";]*?)\s*from\s*["'](\.[^"']+)["']/g;
const find = (from, spec) =>
  [".tsx", ".ts", "/index.tsx", "/index.ts"]
    .map((end) => path.resolve(path.dirname(from), spec) + end)
    .find((file) => existsSync(file));

const cache = new Map();
function look(file) {
  if (!cache.has(file)) {
    const text = readFileSync(file, "utf8");
    cache.set(file, {
      isClient: /^\s*(\/\*[\s\S]*?\*\/\s*|\/\/.*\n\s*)*["']use client["']/.test(text),
      imports: [...text.matchAll(IMPORT)]
        .filter(([, type]) => !type)
        .map(([, , names, spec]) => ({
          to: find(file, spec),
          names: (/\{([\s\S]*)\}/.exec(names)?.[1] ?? "")
            .split(",")
            .map((n) => n.trim())
            .filter((n) => n && !n.startsWith("type "))
            .map((n) => n.split(/\s+as\s+/)[0]),
        }))
        .filter((i) => i.to),
    });
  }
  return cache.get(file);
}

const isComponent = (name) => /^[A-Z]/.test(name) && !/^[A-Z][A-Z0-9_]+$/.test(name);
const problems = new Set();
const seen = new Set();
const waiting = entries(app);
while (waiting.length > 0) {
  const file = waiting.pop();
  if (seen.has(file)) continue;
  seen.add(file);
  const { isClient, imports } = look(file);
  // From here on everything is the browser's, whoever asks for it.
  if (isClient) continue;
  for (const { to, names } of imports) {
    if (look(to).isClient) {
      for (const name of names) {
        if (!isComponent(name)) {
          problems.add(
            `${path.relative(root, file)}: takes "${name}" from ${path.relative(root, to)}, which only the browser has`,
          );
        }
      }
    } else waiting.push(to);
  }
}

if (problems.size > 0) {
  console.error(
    `A server page uses what only the browser has:\n${[...problems].map((p) => `  - ${p}`).join("\n")}`,
  );
  process.exit(1);
}
console.log(`Client functions check passed (${seen.size} files on the server's side).`);
