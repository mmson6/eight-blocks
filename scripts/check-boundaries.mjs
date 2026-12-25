// Enforces CLAUDE.md rules 1, 7 and 18 mechanically:
//   apps → adapters → core. Core imports no framework, vendor SDK, or other workspace package,
//   and never reads the machine clock. No code names a city: what belongs to a place hangs off `market`.
// Run with `pnpm lint`. Exits 1 and lists every violation.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

/** package folder → import specifiers it must not use (prefix match). */
const FORBIDDEN_IMPORTS = {
  "packages/core": [
    "@hereabouts/",
    "fastify",
    "@fastify/",
    "awilix",
    "kysely",
    "pg",
    "pg-boss",
    "stripe",
    "next",
    "react",
    "resend",
    "twilio",
    "better-auth",
    "@easypost/",
  ],
  "packages/contracts": ["@hereabouts/core", "@hereabouts/adapters", "fastify", "kysely", "pg", "next"],
  "packages/adapters": [
    "@hereabouts/api",
    "@hereabouts/web",
    "@hereabouts/worker",
    "fastify",
    "next",
    "react",
  ],
  "packages/ui": ["@hereabouts/core", "@hereabouts/adapters", "fastify", "kysely", "pg"],
  "apps/web": ["@hereabouts/core", "@hereabouts/adapters", "kysely", "pg", "stripe"],
};

/** What may be used all the same: sums without a server, for a page that answers while somebody types. */
const ALLOWED_IMPORTS = { "apps/web": ["@hereabouts/core/live"] };

/** package folder → source patterns that must not appear outside tests. */
const FORBIDDEN_CODE = {
  "packages/core": [
    { pattern: /\bnew Date\(\s*\)/, why: "reads the clock; take a Clock instead (rule 7)" },
    { pattern: /\bDate\.now\(/, why: "reads the clock; take a Clock instead (rule 7)" },
    { pattern: /\bprocess\.env\b/, why: "core does not read the environment" },
  ],
};

/** A name of our first city or state in code. Comments may name one, so they are taken out first. */
const CITY = /\b(Chicago(?:land)?|Illinois)\b/;
const CITY_IN = ["packages", "apps/api/src", "apps/worker/src", "apps/web/src", "apps/web/app"];
const CITY_ALLOWED = [
  "packages/core/src/shared/us.ts", // where we sit
  "packages/words/src/base.ts", // the names of all states
  "packages/backend/src/config.ts", // the address of the company in development
  "packages/adapters/src/postgres/schema.ts", // generated
];

const IMPORT =
  /(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s+['"]([^'"]+)['"]/gm;

function sourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...sourceFiles(full));
    else if (/\.(ts|tsx|mts)$/.test(entry.name)) out.push(full);
  }
  return out;
}

function hits(spec, banned) {
  return banned.endsWith("/") ? spec.startsWith(banned) : spec === banned || spec.startsWith(`${banned}/`);
}

const problems = [];
let checked = 0;

for (const pkg of new Set([...Object.keys(FORBIDDEN_IMPORTS), ...Object.keys(FORBIDDEN_CODE)])) {
  for (const file of sourceFiles(path.join(root, pkg))) {
    checked += 1;
    const text = readFileSync(file, "utf8");
    const rel = path.relative(root, file);

    for (const match of text.matchAll(IMPORT)) {
      const spec = match[1] ?? match[2] ?? match[3];
      if ((ALLOWED_IMPORTS[pkg] ?? []).includes(spec)) continue;
      const banned = (FORBIDDEN_IMPORTS[pkg] ?? []).find((b) => hits(spec, b));
      if (banned) problems.push(`${rel}: imports "${spec}", which ${pkg} may not depend on`);
    }

    const isTestCode = /\.test\.tsx?$/.test(file) || rel.includes(`${path.sep}testing${path.sep}`);
    if (!isTestCode) {
      for (const { pattern, why } of FORBIDDEN_CODE[pkg] ?? []) {
        if (pattern.test(text)) problems.push(`${rel}: ${pattern.source} ${why}`);
      }
    }
  }
}

const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
for (const folder of CITY_IN) {
  for (const file of sourceFiles(path.join(root, folder))) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const isTestCode = /\.test\.tsx?$/.test(rel) || /\/(testing|test|demo)\//.test(rel);
    if (isTestCode || CITY_ALLOWED.includes(rel)) continue;
    const found = CITY.exec(withoutComments(readFileSync(file, "utf8")));
    if (found) problems.push(`${rel}: names "${found[0]}"; take it from the market (rule 18)`);
  }
}

if (problems.length > 0) {
  console.error(`Boundary check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`Boundary check passed (${checked} files).`);
