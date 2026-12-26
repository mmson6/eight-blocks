import { loadConfig, wire } from "@hereabouts/backend";
import { productionOutside } from "@hereabouts/backend/production";
import { run } from "./run";

// The API as it runs on the internet. Every test starts the same code with fakes outside (apps/stage), and no fake is ever
// part of this file.
const config = loadConfig();
await run(wire(productionOutside(config, "page")), config);
