// The newest iPhone and the newest iPad of 11 inches that this Mac can play, started: "iphone <id>" and "ipad <id>".
// `ONLY=iphone` or `ONLY=ipad` for one of them. Our own addresses open the app without a question.

import { execFileSync } from "node:child_process";

const scheme = process.env.APP_SCHEME ?? "eightblockstest";
const id = process.env.APP_ID ?? "market.eightblocks.app.test";
const simctl = (...args) => execFileSync("xcrun", ["simctl", ...args], { encoding: "utf8" });
const { devices } = JSON.parse(simctl("list", "devices", "available", "-j"));
const all = Object.entries(devices)
  .filter(([runtime]) => runtime.includes("iOS"))
  .sort(([a], [b]) => b.localeCompare(a, "en", { numeric: true }))
  .flatMap(([runtime, some]) => some.map((d) => ({ ...d, runtime })));
const wanted = {
  iphone: all.find((d) => /^iPhone \d+$/.test(d.name)) ?? all.find((d) => d.name.startsWith("iPhone")),
  ipad:
    all.find((d) => /^iPad (Air|Pro) 11|^iPad \(/.test(d.name)) ?? all.find((d) => d.name.startsWith("iPad")),
};
for (const [what, device] of Object.entries(wanted)) {
  if (!device || (process.env.ONLY && process.env.ONLY !== what)) continue;
  console.error(`${what}: ${device.name}, ${device.runtime}`);
  if (device.state !== "Booted") simctl("boot", device.udid);
  execFileSync("xcrun", ["simctl", "bootstatus", device.udid], { stdio: "ignore" });
  simctl(
    "spawn",
    device.udid,
    "defaults",
    "write",
    "com.apple.launchservices.schemeapproval",
    `com.apple.CoreSimulator.CoreSimulatorBridge-->${scheme}`,
    id,
  );
  console.log(`${what} ${device.udid}`);
}
