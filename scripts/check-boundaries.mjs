// Enforces CLAUDE.md rules 1 and 7 mechanically:
//   apps → adapters → core. Core imports no framework, vendor SDK, or other workspace package,
//   and never reads the machine clock.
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

if (problems.length > 0) {
  console.error(`Boundary check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`Boundary check passed (${checked} files).`);
