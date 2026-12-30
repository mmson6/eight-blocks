// pnpm --filter @eightblocks/mobile pictures
//
// Makes the pictures that a phone wants as files, from the logo in assets/brand and from the signs of the app: its icon, the first
// picture, the sign of a notice and the signs of the tabs. Run it again when one of them changes.

import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const here = path.resolve(import.meta.dirname, "..");
const root = path.resolve(here, "../..");
// `sharp` belongs to the adapters: the app itself never loads it.
const sharp = createRequire(path.join(root, "packages/adapters/package.json"))("sharp");
const out = (name) => path.join(here, "assets", name);
mkdirSync(out("tabs"), { recursive: true });

/** The cup of the logo, on 96 × 96. */
const markOnly = (color) =>
  `<g transform="translate(-3 0)">
    <path d="M74 38h6a10 10 0 0 1 0 20h-6" fill="none" stroke="${color}" stroke-width="8"/>
    <rect x="12" y="18" width="60" height="60" rx="12" fill="none" stroke="${color}" stroke-width="8"/>
    <circle cx="42" cy="48" r="16" fill="${color}"/></g>`;
const mark = (color, size, part) => {
  // In the middle of a square.
  const k = (size * part) / 96;
  const at = (size - 96 * k) / 2;
  return `<g transform="translate(${at} ${at}) scale(${k})">${markOnly(color)}</g>`;
};
const square = (size, inside, ground = "") =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${
      ground ? `<rect width="${size}" height="${size}" fill="${ground}"/>` : ""
    }${inside}</svg>`,
  );
const png = (svg, name, solid = false) => {
  const picture = sharp(svg);
  // The App Store refuses an icon that lets something shine through.
  return (solid ? picture.flatten({ background: "#2F6FB5" }).removeAlpha() : picture)
    .png({ compressionLevel: 9 })
    .toFile(out(name));
};

const WHITE = "#FFFFFF";
await png(square(1024, mark(WHITE, 1024, 0.73), "#2F6FB5"), "icon.png", true);
await png(square(1024, mark("#8BBAEE", 1024, 0.73)), "icon-dark.png");
await png(square(1024, mark(WHITE, 1024, 0.73), "#000000"), "icon-tinted.png");
// Android cuts a circle or a square with round corners out of the middle two thirds.
await png(square(1024, mark(WHITE, 1024, 0.5)), "icon-front.png");
await png(square(1024, mark(WHITE, 1024, 0.5)), "icon-one-color.png");
await png(square(96, mark(WHITE, 96, 1)), "notice.png");

const logo = readFileSync(path.join(root, "assets/brand/eightblocks-logo-horizontal-white.svg"));
await sharp(logo, { density: 400 })
  .resize({ width: 856 })
  .png({ compressionLevel: 9 })
  .toFile(out("splash.png"));

// The card in Google Wallet takes our mark from the website, and cuts a circle out of it. So the cup stands well inside (Google asks for
// 660 × 660 with a border of 15%).
await sharp(square(660, mark(WHITE, 660, 0.56), "#2F6FB5"))
  .flatten({ background: "#2F6FB5" })
  .png({ compressionLevel: 9 })
  .toFile(path.join(root, "apps/web/public/pictures/wallet-mark.png"));

// The signs of the tabs, as packages/phone/kit/icon.tsx draws them. A phone colors them itself.
const icons = readFileSync(path.join(root, "packages/phone/kit/icon.tsx"), "utf8");
for (const name of ["today", "shop", "orders", "shelf", "search"]) {
  const line = new RegExp(`\\n  ${name}: \\[([\\s\\S]*?)\\],\\n`).exec(icons)?.[1] ?? "";
  const paths = [...line.matchAll(/"([^"]+)"/g)].map((m) => `<path d="${m[1]}"/>`);
  const circles = [...line.matchAll(/circle: \[([\d.]+), ([\d.]+), ([\d.]+)\]/g)].map(
    (m) => `<circle cx="${m[1]}" cy="${m[2]}" r="${m[3]}"/>`,
  );
  for (const [end, times] of [
    ["", 1],
    ["@2x", 2],
    ["@3x", 3],
  ]) {
    const size = 26 * times;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="#000000" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${[...paths, ...circles].join("")}</svg>`;
    await sharp(Buffer.from(svg))
      .png({ compressionLevel: 9 })
      .toFile(out(`tabs/${name}${end}.png`));
  }
}

// The pins of the map. A map takes no drawing of ours, only a picture for each. The letters are Inter, which has to be on this computer.
mkdirSync(out("map"), { recursive: true });
const pin = (width, height, inside, name) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width * 3}" height="${height * 3}" viewBox="0 0 ${width} ${height}">${inside}</svg>`,
    ),
  )
    .png({ compressionLevel: 9 })
    .toFile(out(`map/${name}@3x.png`));
const pill = (width, inside) =>
  `<rect x="4" y="5" width="${width - 8}" height="36" rx="18" fill="#14181C" fill-opacity="0.16"/><rect x="${width / 2 - 1}" y="38" width="2" height="10" fill="#2F6FB5"/><rect x="4" y="2" width="${width - 8}" height="37" rx="18.5" fill="#2F6FB5"/>${inside}`;
for (const name of ["Today", "Tomorrow", "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]) {
  const width = name === "Tomorrow" ? 104 : name === "Today" ? 76 : 62;
  const text = `<text x="${width / 2}" y="25.5" text-anchor="middle" font-family="Inter" font-size="14" font-weight="600" fill="#FFFFFF">${name}</text>`;
  await pin(width, 48, pill(width, text), name.toLowerCase());
}
await pin(
  48,
  48,
  pill(48, `<g transform="translate(13 9.5) scale(0.23)">${markOnly("#FFFFFF")}</g>`),
  "later",
);
await pin(
  20,
  20,
  `<circle cx="10" cy="10" r="5.5" fill="#FFFFFF" stroke="#60656B" stroke-width="3"/>`,
  "other",
);
await pin(
  40,
  40,
  `<circle cx="20" cy="20" r="18" fill="#2F6FB5" fill-opacity="0.18"/><circle cx="20" cy="20" r="9" fill="#2F6FB5" stroke="#FFFFFF" stroke-width="4"/>`,
  "here",
);
console.log("The pictures of the app are new.");
