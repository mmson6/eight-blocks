// pnpm --filter @eightblocks/mobile send test "The bag shows the right day again"        (or @eightblocks/roasters)
//
// Sends what changed in our own code over the air, to everybody who has the same app from the store. They have it from their second start
// on. `eas update` alone does not read `env` in eas.json, and then a test version would talk to the real shop. This one does.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { root } from "./which-app.mjs";

const { build } = JSON.parse(readFileSync(path.join(root, "eas.json"), "utf8"));
const [kind, ...words] = process.argv.slice(2);
const says = words.join(" ").trim();
if (!["test", "production"].includes(kind) || !says) {
  console.error('Say to whom, and what is different: send test "The bag shows the right day again"');
  process.exit(1);
}
const { channel, environment, env } = build[kind];
const sent = spawnSync(
  "npx",
  ["eas-cli@latest", "update", "--channel", channel, "--environment", environment, "--message", says],
  { cwd: root, stdio: "inherit", env: { ...process.env, ...build.base.env, ...env } },
);
process.exit(sent.status ?? 1);
