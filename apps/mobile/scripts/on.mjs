// pnpm --filter @eightblocks/mobile on simulator      an iPhone on the screen of this Mac. Wants Xcode
// pnpm --filter @eightblocks/mobile on iphone         your own iPhone or iPad on a cable. A free Apple account is enough
// pnpm --filter @eightblocks/mobile on android        a phone on a cable, or one on the screen. Wants Android Studio
//
// The same with @eightblocks/roasters is the app for roasteries.
//
// Builds the app for one phone and starts it there. It talks to the pretend world on this computer, so `pnpm demo` has to run in another
// window. Cards are played there. For Stripe's own card sheet, with an API that has its test keys (`pnpm dev`): STRIPE=yes in front.

import { spawnSync } from "node:child_process";
import { networkInterfaces } from "node:os";
import { root } from "./which-app.mjs";

const here = Object.values(networkInterfaces())
  .flatMap((all) => all ?? [])
  .find((one) => one.family === "IPv4" && !one.internal)?.address;
const WAYS = {
  simulator: { kind: "test", host: "localhost", args: ["run:ios", "--configuration", "Release"] },
  iphone: { kind: "home", host: here, args: ["run:ios", "--device", "--configuration", "Release"] },
  android: { kind: "test", host: here, args: ["run:android", "--variant", "release"] },
};
const way = WAYS[process.argv[2] === "ipad" ? "iphone" : (process.argv[2] ?? "")];
if (!way) {
  console.error("Say where: simulator, iphone, ipad or android");
  process.exit(1);
}
const site = `http://${way.host ?? "localhost"}:3000`;
const isThere = await fetch(`${site}/v1/shop/status`).then(
  (answer) => answer.ok,
  () => false,
);
if (!isThere) {
  console.error(
    `Nobody answers at ${site}. Start "pnpm demo" in another window, and wait for its first lines.`,
  );
  process.exit(1);
}
// The folder of the last kind has another name inside. So it is made anew each time.
const env = {
  ...process.env,
  APP_KIND: way.kind,
  SITE_URL: site,
  EXPO_NO_TELEMETRY: "1",
  ...(process.env.STRIPE === "yes" ? {} : { EXPO_PUBLIC_PRETEND: "yes" }),
};
const run = (...args) => {
  const { status } = spawnSync("npx", ["expo", ...args], { cwd: root, stdio: "inherit", env });
  if (status !== 0) process.exit(status ?? 1);
};
run("prebuild", "--clean", "--no-install", "--platform", way.args[0] === "run:ios" ? "ios" : "android");
run(...way.args);
