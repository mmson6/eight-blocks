import { readdirSync } from "node:fs";
import path from "node:path";
import { Maestro, ROASTER_FLOWS } from "../src/maestro";
import { test } from "../src/roasters";

// The flows for a simulator (apps/roasters/flows), played in the browser. What only a phone shows is not in it, but every word that they tap is.

test.use({ isNew: true });
for (const file of readdirSync(ROASTER_FLOWS).filter((name) => name.endsWith(".yaml")))
  test(`the flow ${file}`, async ({ phone }) => {
    test.slow();
    await new Maestro(phone).play(path.join(ROASTER_FLOWS, file));
  });
