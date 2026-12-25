import { writeFile } from "node:fs/promises";
import path from "node:path";
import { buildApp } from "./app";
import { loadConfig } from "./config";
import { buildContainer, productionAdapters } from "./container";

// Writes apps/api/openapi.json from the route schemas. No database connection is opened:
// the pool only connects on first query, and building the document runs none.
const config = loadConfig({ ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? "postgres://unused" });
const adapters = productionAdapters(config);
const app = await buildApp({ container: buildContainer(config, adapters), adapters });
await app.ready();

const target = path.resolve(import.meta.dirname, "../openapi.json");
await writeFile(target, `${JSON.stringify(app.swagger(), null, 2)}\n`);
await app.close();

console.log(`wrote ${target}`);
