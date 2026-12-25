import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { apiChanges } from "./api-changes.mjs";

// `openapi-released.json` is the API as the oldest app that still works knows it. When an app goes out, or an old one stops
// being let in (the switch on Web 10.22), copy `openapi.json` over it. Until the first app there is nothing to break.
const folder = path.resolve(import.meta.dirname, "../apps/api");
const released = path.join(folder, "openapi-released.json");
if (!existsSync(released)) {
  console.log("No app is out yet, so no change can break one.");
  process.exit(0);
}
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const { breaks, look } = apiChanges(read(released), read(path.join(folder, "openapi.json")));
for (const line of look) console.log(`Look: ${line}`);
for (const line of breaks) console.error(`Breaks: ${line}`);
if (breaks.length > 0) {
  console.error(`\n${breaks.length} changes break an app that people have. Add beside, do not change.`);
  process.exit(1);
}
console.log("Every app that is out still works.");
