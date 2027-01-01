// node scripts/walk.mjs android <app.apk> <folder>         an Android phone that is running on this computer
// node scripts/walk.mjs iphone <Eight.app> <folder> <id>   a simulator that is running, by its number (xcrun simctl list devices)
//
// Puts the app onto a simulated phone, plays the flows (flows/README.md), then opens one page after the other, and keeps a picture of
// each in the folder. The pretend world stands at http://localhost:3000 (.github/workflows/native.yml). What went wrong is in result.txt.

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { id, root, scheme } from "./which-app.mjs";

const [what, app, folder, udid] = process.argv.slice(2);
if (!["android", "iphone"].includes(what) || !app || !folder)
  throw new Error("Say android or iphone, the app and a folder");
const isAndroid = what === "android";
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

/** SHAPE=tablet: the same Android phone, as large as a tablet that lies on a counter. */
const isTablet = isAndroid && process.env.SHAPE === "tablet";
if (isTablet) {
  adb("shell", "wm", "size", "1280x800");
  adb("shell", "wm", "density", "160");
}
if (isAndroid) {
  adb("install", "-r", "-t", app);
  reach("At first");
  // Nobody waits for a page to slide in.
  for (const scale of ["window_animation_scale", "transition_animation_scale", "animator_duration_scale"])
    adb("shell", "settings", "put", "global", scale, "0");
} else simctl("install", udid, app);

const {
  last,
  before,
  pages,
  widgets = [],
  again = [],
  turned = [],
} = await import(pathToFileURL(path.join(root, "flows/pages.mjs")).href);
const only = process.env.FLOWS?.split(",").filter(Boolean);
const flows = readdirSync(path.join(root, "flows"))
  .filter((name) => name.endsWith(".yaml") && (!only || only.includes(name.replace(".yaml", ""))))
  // The last one leaves somebody signed in. The pages below are theirs.
  .sort((a, b) => Number(a === last) - Number(b === last) || a.localeCompare(b));
const play = (flow, isLast) => {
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
  const how = status === 0 ? "ok    " : isLast ? "FAILED" : "again ";
  say(`${how} ${flow} (${Math.round((Date.now() - from) / 1000)} s)`);
  if (status !== 0) say(`${stdout}\n${stderr}`.split("\n").slice(-40).join("\n"));
  return status === 0;
};
// A simulated phone that has just started sometimes swallows the first start of an app. What fails twice has a reason.
for (const flow of flows) play(flow, false) || play(flow, true);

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
const facts = await before(given);
const wanted = process.env.PAGES?.split(",").filter(Boolean);
const isIpad = path.basename(folder) === "ipad";
const turn = (to) => {
  const flow = path.join(root, `flows/outside/${to}.yaml`);
  if (isAndroid) adb("shell", "wm", "size", to === "lies" ? "1280x800" : "800x1280");
  else if (existsSync(flow))
    spawnSync(maestro, ["--device", udid, "test", flow], { cwd: folder, timeout: 2 * 60_000 });
};
// An iPad stands when it starts, and on a counter it lies.
if (isIpad) turn("lies");
const all = pages(facts);
const look = async (name, as, first = () => undefined) => {
  if (wanted && !wanted.includes(name)) return;
  try {
    open(all[name]);
    await wait(isAndroid ? 3500 : 2500);
    await first();
    await picture(`${as}-${name}`);
  } catch (error) {
    say(`FAILED ${as} ${name}: ${String(error).slice(0, 400)}`);
  }
};
for (const name of Object.keys(all)) await look(name, "page");

// Some of them once more: with large letters, at night, and on a tablet that somebody turns while the page is open. A browser does this right by
// itself, and a phone only if we have.
const letters = (large) =>
  isAndroid
    ? adb("shell", "settings", "put", "system", "font_scale", large ? "1.5" : "1.0")
    : simctl("ui", udid, "content_size", large ? "accessibility-large" : "large");
const night = (on) =>
  isAndroid
    ? adb("shell", "cmd", "uimode", "night", on ? "yes" : "no")
    : simctl("ui", udid, "appearance", on ? "dark" : "light");
if (again.length > 0 && !wanted) {
  letters(true);
  await wait(4000);
  for (const name of again) await look(name, "large");
  letters(false);
  night(true);
  await wait(4000);
  for (const name of again) await look(name, "night");
  night(false);
  await wait(3000);
}
if ((isTablet || isIpad) && !wanted)
  for (const name of turned) {
    await look(name, "stands", async () => {
      turn("stands");
      await wait(2500);
    });
    turn("lies");
    await wait(2500);
    await picture(`turned-${name}`);
  }

// What the phone shows of the app while it is closed: the order of today, the menu behind the icon, the widgets. Phones change how all this is
// pressed from year to year. So a step that finds nothing is told, and does not fail the run.
if (!wanted && !isTablet) {
  const quietly = async (name, steps) => {
    try {
      await steps();
    } catch (error) {
      say(`Not seen: ${name}. ${String(error).split("\n")[0].slice(0, 300)}`);
    }
  };
  await quietly("outside", () => (isAndroid ? outsideOfAndroid(quietly) : outsideOfAnIphone(quietly)));
}

/** Where these words stand on the screen of an Android phone. */
function placeOf(words) {
  adb("shell", "uiautomator", "dump", "/sdcard/look.xml");
  const nodes = adb("shell", "cat", "/sdcard/look.xml").match(/<node [^>]*>/g) ?? [];
  const says = (node, what) => new RegExp(` ${what}="([^"]*)"`).exec(node)?.[1] ?? "";
  const node = nodes.find((n) => words.test(says(n, "text")) || words.test(says(n, "content-desc")));
  const [x1, y1, x2, y2] = (/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(node ?? "") ?? [])
    .slice(1)
    .map(Number);
  if (y2 === undefined) throw new Error(`Nothing says ${words}`);
  return [String(Math.round((x1 + x2) / 2)), String(Math.round((y1 + y2) / 2))];
}
async function press(words, ms = 60) {
  const at = placeOf(words);
  adb("shell", "input", "swipe", ...at, ...at, String(ms));
  await wait(1800);
}

async function outsideOfAndroid(quietly) {
  const hasLockScreen = existsSync(path.join(root, "flows/outside/lock.yaml"));
  const ours = JSON.parse(readFileSync(path.join(root, "../../name.json"), "utf8"));
  // What stands under the icon. For roasteries these are only our letters.
  const name = new RegExp(`^(${ours.name}|${ours.letters} Roasters)`);
  await quietly("the order in the notices", async () => {
    adb("shell", "input", "keyevent", "KEYCODE_HOME");
    adb("shell", "cmd", "statusbar", "expand-notifications");
    await wait(2000);
    await picture("outside-notices");
    adb("shell", "cmd", "statusbar", "collapse");
  });
  if (hasLockScreen)
    await quietly("the order on the lock screen", async () => {
      // Without a code the phone has no lock screen that stays.
      adb("shell", "locksettings", "set-pin", "1111");
      try {
        adb("shell", "input", "keyevent", "KEYCODE_SLEEP");
        await wait(1500);
        adb("shell", "input", "keyevent", "KEYCODE_WAKEUP");
        await wait(2500);
        await picture("outside-lock");
        adb("shell", "input", "keyevent", "KEYCODE_MENU");
        await wait(1000);
        adb("shell", "input", "text", "1111");
        adb("shell", "input", "keyevent", "KEYCODE_ENTER");
        await wait(1500);
      } finally {
        adb("shell", "locksettings", "clear", "--old", "1111");
      }
      adb("shell", "wm", "dismiss-keyguard");
      await wait(1500);
    });
  await quietly("what the widgets know", async () => {
    adb("root");
    await wait(3000);
    const kept = adb("shell", `cat /data/data/${id}/shared_prefs/expo.modules.widgets.xml`);
    const names = [...kept.matchAll(/name="([^"]+)"/g)].map((m) => m[1]);
    writeFileSync(path.join(folder, "widgets.txt"), `${names.join("\n")}\n\n${kept.slice(-6000)}`);
    say(`The widgets have: ${names.filter((n) => n?.endsWith("_props")).join(", ") || "nothing"}`);
  });
  const allApps = async () => {
    adb("shell", "input", "keyevent", "KEYCODE_HOME");
    await wait(1200);
    // The first one is lost when the phone has just been unlocked, and a widget on the first page takes a swipe for itself.
    for (let i = 0; i < 4; i++) {
      if (i === 0) adb("shell", "input", "keyevent", "KEYCODE_ALL_APPS");
      else
        adb(
          "shell",
          "input",
          "swipe",
          i === 3 ? "1000" : "360",
          "1300",
          i === 3 ? "1000" : "360",
          "300",
          "200",
        );
      await wait(1500);
      try {
        placeOf(name);
        return;
      } catch {}
    }
  };
  await quietly("the menu behind the icon", async () => {
    const known = adb("shell", "dumpsys", "shortcut", "--user", "0").split(id).slice(1).join(id);
    const names = [...known.matchAll(/shortLabel=([^,]+), resId/g)].map((m) => m[1]);
    say(`The menu behind the icon has: ${[...new Set(names)].join(", ") || "nothing"}`);
    await allApps();
    await press(name, 1200);
    await picture("outside-icon");
  });
  for (const widget of widgets)
    await quietly(`the widget ${widget}`, async () => {
      await allApps();
      await press(name, 1200);
      await press(/^Widgets$/);
      await picture("outside-widgets");
      await press(new RegExp(widget));
      await press(/^Add$/);
      adb("shell", "input", "keyevent", "KEYCODE_HOME");
      await wait(2500);
      await picture(`outside-home-${widget.toLowerCase().replaceAll(" ", "-")}`);
    });
}

async function outsideOfAnIphone(quietly) {
  // What stands on the screen, in words. With it somebody finds the next button to press.
  const words = (name) => {
    const { stdout } = spawnSync(maestro, ["--device", udid, "hierarchy"], {
      encoding: "utf8",
      maxBuffer: 1 << 28,
      timeout: 90_000,
    });
    writeFileSync(path.join(folder, `${name}.json.txt`), stdout ?? "");
  };
  for (const [step, file] of [
    ["the order on the lock screen", "lock"],
    ["the menu behind the icon", "icon"],
  ].filter(([, file]) => existsSync(path.join(root, "flows/outside", `${file}.yaml`))))
    await quietly(step, async () => {
      const { status, stdout } = spawnSync(
        maestro,
        ["--device", udid, "test", path.join(root, "flows/outside", `${file}.yaml`)],
        { cwd: folder, encoding: "utf8", maxBuffer: 1 << 28, timeout: 4 * 60_000 },
      );
      await wait(1500);
      await picture(`outside-${file}`);
      words(`outside-${file}`);
      if (status !== 0) throw new Error((stdout ?? "").split("\n").slice(-12).join(" "));
    });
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
