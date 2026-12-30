// What others have written and the app contains, with the words of each license (App 8.29, "Open-source parts").
// It packs the app for both phones and looks whose files are in it, so nothing of our tools stands in the list.
//   pnpm --filter @eightblocks/mobile run licenses      → assets/licenses.json. Run it after a dependency has changed, and for the app for
//   roasteries as well (@eightblocks/roasters).
import { execFileSync } from "node:child_process";
import {
  existsSync,
  globSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { root } from "./which-app.mjs";

// The page that shows the list reads this file, so the app cannot be packed before there is one.
const list = path.join(root, "assets/licenses.json");
if (!existsSync(list)) writeFileSync(list, `${JSON.stringify({ parts: [], texts: [] })}\n`);

const out = path.join(root, "dist/licenses");
rmSync(out, { recursive: true, force: true });
execFileSync(
  "npx",
  ["expo", "export", "--platform", "ios", "--platform", "android", "--source-maps", "--output-dir", out],
  { cwd: root, stdio: "inherit" },
);

/** "…/node_modules/.pnpm/zod@4/node_modules/zod/lib/index.js" lies in "…/node_modules/zod". */
const homeOf = (file) => {
  const at = file.lastIndexOf("node_modules/");
  if (at < 0) return null;
  const [first, second] = file.slice(at + "node_modules/".length).split("/");
  return `${file.slice(0, at)}node_modules/${first.startsWith("@") ? `${first}/${second}` : first}`;
};
const homes = new Set();
for (const map of globSync(`${out}/**/*.map`))
  for (const source of JSON.parse(readFileSync(map, "utf8")).sources) {
    // Metro writes "/node_modules/…", counted from the folder of the repository.
    const home = homeOf(source);
    const full = home && path.join(root, "../..", home.replace(/^.*?(?=node_modules\/)/, ""));
    if (full && existsSync(path.join(full, "package.json"))) homes.add(realpathSync(full));
  }
// Code for the phones themselves is in no bundle.
const { dependencies } = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
for (const name of Object.keys(dependencies)) {
  const home = path.join(root, "node_modules", name);
  if (["ios", "android"].some((os) => existsSync(path.join(home, os)))) homes.add(realpathSync(home));
}

const texts = [];
const textOf = (home) => {
  const file = readdirSync(home).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  if (!file) return null;
  const text = readFileSync(path.join(home, file), "utf8").replaceAll("\r\n", "\n").trim();
  if (!texts.includes(text)) texts.push(text);
  return texts.indexOf(text);
};
const parts = new Map();
for (const home of homes) {
  const p = JSON.parse(readFileSync(path.join(home, "package.json"), "utf8"));
  // Ours have no version for the world.
  if (p.name.startsWith("@eightblocks/") || parts.has(p.name)) continue;
  const license =
    typeof p.license === "string" ? p.license : (p.license?.type ?? p.licenses?.[0]?.type ?? "");
  const by = typeof p.author === "string" ? p.author : (p.author?.name ?? "");
  parts.set(p.name, { name: p.name, license, by: by.replace(/\s*[<(].*$/, ""), text: textOf(home) });
}
texts.push(readFileSync(path.join(root, "../../packages/phone/assets/fonts/OFL.txt"), "utf8").trim());
parts.set("Instrument Sans", {
  name: "Instrument Sans",
  license: "OFL-1.1",
  by: "The Instrument Sans Project Authors",
  text: texts.length - 1,
});
// Some packages of one house name the license, and only its first package has the words.
for (const [start, house] of [
  ["@react-native/", "react-native"],
  ["expo-", "expo"],
  ["@expo/", "expo"],
])
  for (const p of parts.values())
    if (p.text === null && p.name.startsWith(start) && p.license === parts.get(house)?.license)
      p.text = parts.get(house).text;
const all = [...parts.values()].sort((a, b) =>
  a.name.replace("@", "").localeCompare(b.name.replace("@", ""), "en"),
);
writeFileSync(list, `${JSON.stringify({ parts: all, texts })}\n`);
// As everything else here is written.
execFileSync("pnpm", ["exec", "biome", "format", "--write", list], { stdio: "ignore" });
rmSync(out, { recursive: true, force: true });
if (all.length < 60) throw new Error(`Only ${all.length} parts. Did Metro change how it writes its maps?`);
const silent = all.filter((p) => p.text === null).map((p) => p.name);
console.log(
  `${all.length} parts, ${texts.length} different texts. Without a text of their own: ${silent.join(", ") || "none"}`,
);
