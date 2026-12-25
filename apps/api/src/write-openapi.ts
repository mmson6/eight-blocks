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

interface Document {
  paths: Record<string, Record<string, { responses: Record<string, unknown> }>>;
  components?: Record<string, unknown>;
}
const { paths, components, ...head } = server.swagger() as unknown as Document;
await server.close();

// Every call says no in the same words, so they stand here once.
const refused = "4XX";
const no = Object.values(paths)
  .flatMap((methods) => Object.values(methods))
  .find((call) => call.responses[refused])?.responses[refused];
for (const call of Object.values(paths).flatMap((methods) => Object.values(methods))) {
  for (const code of [refused, "5XX"]) {
    if (call.responses[code]) call.responses[code] = { $ref: "#/components/responses/No" };
  }
}

// One line for each call: a change of one call is a change of one line.
const calls = Object.entries(paths).map(
  ([address, methods]) =>
    `    ${JSON.stringify(address)}: {\n${Object.entries(methods)
      .map(([method, call]) => `      ${JSON.stringify(method)}: ${JSON.stringify(call)}`)
      .join(",\n")}\n    }`,
);
const top = JSON.stringify({ ...head, components: { ...components, responses: { No: no } } }, null, 2);
const target = path.resolve(import.meta.dirname, "../openapi.json");
await writeFile(target, `${top.slice(0, -2)},\n  "paths": {\n${calls.join(",\n")}\n  }\n}\n`);
console.log(`wrote ${target}: ${calls.length} addresses`);
