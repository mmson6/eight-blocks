// Enforces CLAUDE.md rules 1, 7 and 22 mechanically:
//   apps → adapters → core. Core imports no framework, vendor SDK, or other workspace package,
//   and never reads the machine clock. No code names a city: what belongs to a place hangs off `market`.
//   Inside core every folder is a module with a wall: it knows only itself and `shared`. What joins modules is a use case.
// Run with `pnpm lint`. Exits 1 and lists every violation.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

/** What runs on a phone knows nothing of a server from the inside. */
const NO_SERVER = [
  "@eightblocks/web",
  "@eightblocks/ui",
  "@eightblocks/api",
  "@eightblocks/core",
  "@eightblocks/adapters",
  "@eightblocks/backend",
  "better-auth",
  "kysely",
  "next",
  "pg",
  "stripe",
];

/** package folder → import specifiers it must not use (prefix match). */
const FORBIDDEN_IMPORTS = {
  "packages/core": [
    "@eightblocks/",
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
  "packages/contracts": ["@eightblocks/core", "@eightblocks/adapters", "fastify", "kysely", "pg", "next"],
  "packages/adapters": [
    "@eightblocks/api",
    "@eightblocks/web",
    "@eightblocks/worker",
    "fastify",
    "next",
    "react",
  ],
  "packages/ui": ["@eightblocks/core", "@eightblocks/adapters", "fastify", "kysely", "pg"],
  "apps/web": ["@eightblocks/core", "@eightblocks/adapters", "kysely", "pg", "stripe"],
  // An app and the website share what a call is and the words, and nothing else (decisions/0032).
  "apps/mobile": [...NO_SERVER, "@eightblocks/roasters"],
  "apps/roasters": [...NO_SERVER, "@eightblocks/mobile"],
  // What both apps are built on. It knows neither of them (decisions/0037).
  "packages/phone": [...NO_SERVER, "@eightblocks/mobile", "@eightblocks/roasters"],
};

/** Folders of core that are no modules. A use case joins modules, and a port says what it needs from outside. */
const NO_MODULE = ["shared", "ports", "use-cases", "testing"];

/** One file joins things together. Everybody else takes what they need as an argument. */
const ONLY_IN = { awilix: "packages/backend/src/container.ts" };

/** What may be used all the same: the rules that need no server, and what is true about a thing (`orderNow`), with its types. */
const ALLOWED_IMPORTS = {
  "packages/contracts": ["@eightblocks/core/live"],
  "apps/web": ["@eightblocks/core/live"],
  "apps/mobile": ["@eightblocks/core/live"],
  "apps/roasters": ["@eightblocks/core/live"],
  "packages/phone": ["@eightblocks/core/live"],
};

/**
 * A transaction is one line to the database: what is asked at once waits in it all the same. And `asSystem` speaks for everything
 * that waits, so a question of a customer could be answered as if one of us had asked.
 */
const ONE_AFTER_THE_OTHER = {
  pattern: /\bPromise\.all\(/,
  why: "asks several things at once in one transaction; ask once for all rows, or one after the other",
};

/** 32 bits end at $21,474,836. A sum is read as a number without `::int`, too. */
const SUM_IS_CUT = {
  pattern: /\bsum\((?:[^()]|\([^()]*\))*\)(?:\s*filter \((?:[^()]|\([^()]*\))*\))?(?:,\s*0\))?::int\b/,
  why: "forces a sum into 32 bits; leave `::int` away",
};

const ASKS_FOR_A_ROLE = {
  pattern: /\bwork\.role\s*[!=]==|\{[^{}]*\brole\b[^{}]*\}\s*=\s*(?:useShop\(\)\.)?work\b/,
  why: "asks for a role; ask `work.can` for the door of the call behind the button",
};

/** package folder → source patterns that must not appear outside tests. */
const FORBIDDEN_CODE = {
  "apps/web": [ASKS_FOR_A_ROLE],
  "apps/roasters": [ASKS_FOR_A_ROLE],
  "packages/core": [
    { pattern: /\bnew Date\(\s*\)/, why: "reads the clock; take a Clock instead (rule 7)" },
    { pattern: /\bDate\.now\(/, why: "reads the clock; take a Clock instead (rule 7)" },
    { pattern: /\bprocess\.env\b/, why: "core does not read the environment" },
  ],
  "packages/core/src/use-cases": [ONE_AFTER_THE_OTHER],
  "packages/contracts": [
    {
      // What a press on "Pay" came to, and the health of a server, keep theirs.
      pattern: /\bstatus: (?!z\.literal\(|z\.enum\(\["ok")(?=z\.|[A-Z])/,
      why: "sends what is written down; send where it stands right now (`state`, from its function in core)",
    },
  ],
  "packages/adapters/src/postgres": [ONE_AFTER_THE_OTHER, SUM_IS_CUT],
  "packages/backend/src": [SUM_IS_CUT],
};

/** A loop with a transaction in each of its turns. It stops at the first mistake, and everybody behind it waits. */
function loopsThatStop(text) {
  const lines = text.split("\n");
  return lines.flatMap((line, i) => {
    const loop = /^(\s*)for \(/.exec(line);
    if (!loop) return [];
    const isInside = (l) => l.trim() === "" || l.search(/\S/) > loop[1].length;
    const rest = lines.slice(i + 1);
    const end = rest.findIndex((l) => !isInside(l));
    const body = [line, ...rest.slice(0, end === -1 ? rest.length : end)].join("\n");
    return /\bunit\.(run|look)\(/.test(body) ? [i + 1] : [];
  });
}

/** A name of our first city or state in code. Comments may name one, so they are taken out first. */
const CITY = /\b(Chicago(?:land)?|Illinois)\b/;
const CITY_IN = [
  "packages",
  "apps/api/src",
  "apps/worker/src",
  "apps/web/src",
  "apps/web/app",
  "apps/mobile/src",
  "apps/mobile/app",
  "apps/roasters/src",
  "apps/roasters/app",
];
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
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) continue;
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

const core = path.join(root, "packages/core/src");
const modules = readdirSync(core, { withFileTypes: true })
  .filter((e) => e.isDirectory() && !NO_MODULE.includes(e.name))
  .map((e) => e.name);
for (const module of modules) {
  for (const file of sourceFiles(path.join(core, module))) {
    const isTestCode = /\.test\.ts$/.test(file);
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const spec = match[1] ?? match[2] ?? match[3];
      if (!spec.startsWith(".")) continue;
      const [folder] = path.relative(core, path.resolve(path.dirname(file), spec)).split(path.sep);
      if (folder === module || folder === "shared" || (isTestCode && folder === "testing")) continue;
      problems.push(
        `${path.relative(root, file)}: imports "${spec}". "${module}" is a module with a wall: it knows only itself and "shared"`,
      );
    }
  }
}

for (const folder of ["packages", "apps"]) {
  for (const file of sourceFiles(path.join(root, folder))) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT)) {
      const only = ONLY_IN[match[1] ?? match[2] ?? match[3]];
      if (only && only !== rel)
        problems.push(`${rel}: only ${only} joins things together; take what you need`);
    }
  }
}

for (const file of sourceFiles(path.join(core, "use-cases"))) {
  if (/\.test\.ts$/.test(file)) continue;
  for (const line of loopsThatStop(readFileSync(file, "utf8")))
    problems.push(
      `${path.relative(root, file)}:${line}: this loop stops at the first mistake; go through the list with oneByOne`,
    );
}

const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
for (const folder of CITY_IN) {
  for (const file of sourceFiles(path.join(root, folder))) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    const isTestCode = /\.test\.tsx?$/.test(rel) || /\/(testing|test|demo)\//.test(rel);
    if (isTestCode || CITY_ALLOWED.includes(rel)) continue;
    const found = CITY.exec(withoutComments(readFileSync(file, "utf8")));
    if (found) problems.push(`${rel}: names "${found[0]}"; take it from the market (rule 22)`);
  }
}

if (problems.length > 0) {
  console.error(`Boundary check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`Boundary check passed (${checked} files, ${modules.length} modules).`);
