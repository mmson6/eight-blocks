import { writeFile } from "node:fs/promises";
import path from "node:path";
import { wire } from "@hereabouts/backend";
import { fakeOutside } from "@hereabouts/backend/testing";
import { buildServer } from "./server";

// Writes apps/api/openapi.json from the endpoints. No connection is opened: the pool connects on the first
// query, and building the document runs none.
const { app, close } = wire(fakeOutside({ databaseUrl: "postgres://unused" }));
const server = await buildServer({ app, close });
await server.ready();

const target = path.resolve(import.meta.dirname, "../openapi.json");
await writeFile(target, `${JSON.stringify(server.swagger(), null, 2)}\n`);
await server.close();
console.log(`wrote ${target}`);
