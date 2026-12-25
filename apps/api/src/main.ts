import { loadConfig, wire } from "@hereabouts/backend";
import { productionOutside } from "@hereabouts/backend/production";
import { run } from "./run";

// The API as it runs on the internet. Tests and the end-to-end server start the same code with fakes outside
// (apps/e2e/server.ts), and no fake is ever part of this file.
const config = loadConfig();
await run(wire(productionOutside(config)), config);
