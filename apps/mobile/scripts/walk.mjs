// node scripts/walk.mjs android <app.apk> <folder>         an Android phone that is running on this computer
// node scripts/walk.mjs iphone <Eight.app> <folder> <id>   a simulator that is running, by its number (xcrun simctl list devices)
//
// Puts the app onto a simulated phone, plays the flows (flows/README.md), then opens one page after the other, and keeps a picture of
// each in the folder. The pretend world stands at http://localhost:3000 (.github/workflows/native.yml). What went wrong is in result.txt.

import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const [what, app, folder, udid] = process.argv.slice(2);
if (!["android", "iphone"].includes(what) || !app || !folder)
  throw new Error("Say android or iphone, the app and a folder");
const isAndroid = what === "android";
const root = path.resolve(import.meta.dirname, "..");
const id = process.env.APP_ID ?? "market.eightblocks.app.test";
const scheme = process.env.APP_SCHEME ?? "eightblockstest";
const site = "http://localhost:3000";
const maestro = path.join(homedir(), ".maestro/bin/maestro");
mkdirSync(folder, { recursive: true });

const run = (name, args, more = {}) =>
  execFileSync(name, args, { encoding: "utf8", maxBuffer: 1 << 28, ...more });
const adb = (...args) => run("adb", args);
const simctl = (...args) => run("xcrun", ["simctl", ...args]);
const given = async (wish, body = {}) => {
  const answer = await fetch(`${site}/test/${wish}`, { method: "POST", body: JSON.stringify(body) });
  if (!answer.ok) throw new Error(`${wish}: ${answer.status} ${await answer.text()}`);
  return answer.json();
};
const said = [];
const say = (line) => {
  said.push(line);
  console.log(line);
  writeFileSync(path.join(folder, "result.txt"), `${said.join("\n")}\n`);
};

/** The phone finds the pretend world of this computer at its own port 3000. Asked before each flow, because some tools forget it. */
const reach = (when) => {
  if (!isAndroid) return;
  try {
    adb("reverse", "tcp:3000", "tcp:3000");
    const answer = adb(
      "shell",
      `(printf 'GET /v1/shop/status HTTP/1.0\\r\\nHost: localhost:3000\\r\\n\\r\\n'; sleep 2) | toybox nc -w 8 127.0.0.1 3000 | head -n 1`,
    );
    say(`${when}: the phone reads ${answer.trim() || "nothing"}. ${adb("reverse", "--list").trim()}`);
  } catch (error) {
    say(`${when}: the phone does not reach the pretend world: ${String(error).slice(0, 300)}`);
  }
};

if (isAndroid) {
  adb("install", "-r", "-t", app);
  reach("At first");
  // Nobody waits for a page to slide in.
  for (const scale of ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"])
    adb("shell", "settings", "put", "global", scale, "0");
} else simctl("install", udid, app);

const only = process.env.FLOWS?.split(",").filter(Boolean);
const flows = readdirSync(path.join(root, "flows"))
  .filter((name) => name.endsWith(".yaml") && (!only || only.includes(name.replace(".yaml", ""))))
  // The last one leaves somebody signed in, with a bag that is ready. The pages below are theirs.
  .sort((a, b) => Number(a === "pick-up.yaml") - Number(b === "pick-up.yaml") || a.localeCompare(b));
for (const flow of flows) {
  reach(flow);
  const from = Date.now();
  const { status, stdout, stderr } = spawnSync(
    maestro,
    [
      ...(udid ? ["--device", udid] : []),
      "test",
      "--debug-output",
      path.join(folder, "maestro", flow.replace(".yaml", "")),
      path.join(root, "flows", flow),
    ],
    {
      cwd: folder,
      encoding: "utf8",
      maxBuffer: 1 << 28,
      timeout: 8 * 60_000,
      env: { ...process.env, MAESTRO_CLI_NO_ANALYTICS: "1" },
    },
  );
  say(`${status === 0 ? "ok    " : "FAILED"} ${flow} (${Math.round((Date.now() - from) / 1000)} s)`);
  if (status !== 0) say(`${stdout}\n${stderr}`.split("\n").slice(-40).join("\n"));
}

const picture = async (name) => {
  const file = path.join(folder, `${name}.png`);
  if (isAndroid) writeFileSync(file, run("adb", ["exec-out", "screencap", "-p"], { encoding: "buffer" }));
  else simctl("io", udid, "screenshot", file);
};
const open = (page) =>
  isAndroid
    ? adb(
        "shell",
        "am",
        "start",
        "-W",
        "-a",
        "android.intent.action.VIEW",
        "-d",
        `'${scheme}://go${page}'`,
        id,
      )
    : simctl("openurl", udid, `${scheme}://go${page}`);

reach("The pages");
if (isAndroid)
  for (const may of ["CAMERA", "ACCESS_FINE_LOCATION", "ACCESS_COARSE_LOCATION", "POST_NOTIFICATIONS"])
    try {
      adb("shell", "pm", "grant", id, `android.permission.${may}`);
    } catch {}
const { number } = await given("given/order", {
  email: "dana@example.com",
  lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
});
await given("given/until", { number, status: "ready" });
const guji = "blue-door/ethiopia-guji-hambela";
const pages = {
  today: "/",
  shop: "/shop",
  coffees: "/coffees",
  coffee: `/coffee/${guji}`,
  options: "/options?shop=blue-door&coffee=ethiopia-guji-hambela",
  roasters: "/roasters",
  map: "/map",
  roaster: "/roaster/blue-door",
  about: "/about/blue-door",
  schedule: "/schedule/blue-door",
  orders: "/orders",
  order: `/order/${number}`,
  friend: `/friend?number=${number}`,
  counter: `/counter/${number}`,
  code: `/code/${number}`,
  problem: `/problem/${number}`,
  shelf: "/shelf",
  brew: "/brew",
  scan: "/scan",
  bag: "/bag",
  you: "/you",
  points: "/points",
  taste: "/my-taste",
  invite: "/invite",
  settings: "/settings",
  look: "/look",
  notices: "/notices",
  help: "/help",
  privacy: "/legal/privacy",
};
const wanted = process.env.PAGES?.split(",").filter(Boolean);
for (const [name, page] of Object.entries(pages)) {
  if (wanted && !wanted.includes(name)) continue;
  try {
    open(page);
    await wait(isAndroid ? 3500 : 2500);
    await picture(`page-${name}`);
  } catch (error) {
    say(`FAILED page ${name}: ${String(error).slice(0, 400)}`);
  }
}

// Whatever the app itself complained about.
const log = isAndroid
  ? adb(
      "logcat",
      "-d",
      "-v",
      "brief",
      "AndroidRuntime:E",
      "ReactNativeJS:W",
      "ReactNative:E",
      "libc:F",
      "DEBUG:F",
      "*:S",
    )
  : simctl(
      "spawn",
      udid,
      "log",
      "show",
      "--last",
      "25m",
      "--style",
      "compact",
      "--predicate",
      'process BEGINSWITH "EightBlocks" AND (messageType == error OR messageType == fault OR subsystem == "com.facebook.react.log")',
    );
writeFileSync(path.join(folder, "log.txt"), log.split("\n").slice(-1500).join("\n"));
if (isAndroid) writeFileSync(path.join(folder, "memory.txt"), adb("shell", "dumpsys", "meminfo", id));
say(`Lines in the log of the app: ${log.split("\n").length}`);
process.exitCode = said.some((line) => line.startsWith("FAILED")) ? 1 : 0;
