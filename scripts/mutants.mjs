// Throwaway: which test notices which planted fault, all of them and not only the first.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const B = "src/business/", O = "src/orders/";
const PARTS = {
  book: ["book", "green-book", "usual-mix", "by-week", "kept", "bag", "costs", "green", "forecast"].map((f) => `${B}${f}.ts`),
  steps: ["find-steps", "outlook", "steps", "titles", "season-plan"].map((f) => `${B}${f}.ts`),
  files: ["sales-file", "roast-file", "bank", "connected", "names", "facts"].map((f) => `${B}${f}.ts`),
  "rest-of-business": [`${B}*.ts`, ...["book", "green-book", "usual-mix", "by-week", "kept", "bag", "costs", "green", "forecast", "find-steps", "outlook", "steps", "titles", "season-plan", "sales-file", "roast-file", "bank", "connected", "names", "facts"].map((f) => `!${B}${f}.ts`)],
  orders: [`${O}**/*.ts`, `!${O}order-now.ts`, `!${O}transitions.ts`],
  "orders-now": [`${O}order-now.ts`, `${O}transitions.ts`],
  money: ["pricing", "points", "books", "regular", "wholesale"].map((d) => `src/${d}/**/*.ts`),
  others: ["catalog", "directory", "problems", "quality", "shared", "shelf", "team"].map((d) => `src/${d}/**/*.ts`),
};
process.chdir("packages/core");
const config = JSON.parse(readFileSync("stryker.config.json", "utf8"));
writeFileSync("stryker.part.json", JSON.stringify({ ...config, mutate: [...PARTS[process.argv[2]], "!src/**/*.test.ts", "!src/**/index.ts"], disableBail: true, inPlace: true, disableTypeChecks: false, ignoreStatic: true, reporters: ["json", "progress-append-only"], thresholds: { high: 95, low: 90, break: null }, concurrency: 4 }));
execFileSync("npx", ["stryker", "run", "stryker.part.json"], { stdio: "inherit" });
const report = JSON.parse(readFileSync("/tmp/stryker.json", "utf8"));
const tests = {};
for (const [file, t] of Object.entries(report.testFiles ?? {})) for (const x of t.tests) tests[x.id] = `${file} | ${x.name}`;
const mutants = [];
for (const [file, f] of Object.entries(report.files)) for (const m of f.mutants) mutants.push([file, m.location.start.line, m.mutatorName, (m.replacement ?? "").slice(0, 60), m.status, m.killedBy ?? [], (m.coveredBy ?? []).length]);
const out = gzipSync(JSON.stringify({ tests, mutants })).toString("base64");
console.log("BEGIN-DATA");
for (let i = 0; i < out.length; i += 4000) console.log(out.slice(i, i + 4000));
console.log("END-DATA");
