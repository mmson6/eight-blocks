import { readdirSync } from "node:fs";
import path from "node:path";
import { test } from "../src/app";
import { only } from "../src/lists";
import { FLOWS, Maestro } from "../src/maestro";

// The flows for a simulator, played in the browser. What only a phone shows is not in it, but every word that they tap is.

test.use({ isNew: true });
for (const file of readdirSync(FLOWS).filter((name) => name.endsWith(".yaml")))
  test(`the flow ${file}`, {
    annotation: only("the flow that a simulated phone plays says and presses what is there"),
  }, async ({ phone }) => {
    test.slow();
    await new Maestro(phone).play(path.join(FLOWS, file));
  });
