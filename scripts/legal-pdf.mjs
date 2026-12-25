// Makes the PDF of a text in docs/legal: `node scripts/legal-pdf.mjs docs/legal/roastery-agreement.md out.pdf`.
// Needs Playwright's Chromium, which is there wherever the end-to-end tests run.
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";

const [from, to] = process.argv.slice(2);
if (!from || !to) throw new Error("Give the text and the name of the PDF");
const { chromium } = createRequire(new URL("../apps/e2e/package.json", import.meta.url))("@playwright/test");

const safe = (text) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const parts = (await readFile(from, "utf8")).trim().split(/\n{2,}/);
const html = parts
  .map((part) => {
    if (part.startsWith("# ")) return `<h1>${safe(part.slice(2))}</h1>`;
    if (part.startsWith("## ")) return `<h2>${safe(part.slice(3))}</h2>`;
    if (part.startsWith("- "))
      return `<ul>${part
        .split("\n")
        .map((line) => `<li>${safe(line.slice(2))}</li>`)
        .join("")}</ul>`;
    return `<p>${safe(part)}</p>`;
  })
  .join("\n");

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<!doctype html><html lang="en"><title>${safe(parts[0].slice(2))}</title><style>
  body { font: 10.5pt/1.5 Helvetica, Arial, sans-serif; color: #1e2226; }
  h1 { font-size: 22pt; font-weight: 500; letter-spacing: -0.02em; margin: 0 0 10pt; }
  h2 { font-size: 12pt; margin: 14pt 0 4pt; break-after: avoid; }
  p, ul { margin: 0 0 6pt; } li { margin: 0 0 3pt; }
</style>${html}</html>`);
const pdf = await page.pdf({
  format: "Letter",
  margin: { top: "0.8in", bottom: "0.8in", left: "0.9in", right: "0.9in" },
  tagged: true,
});
await browser.close();
await writeFile(to, pdf);
console.log(`${to}: ${Math.round(pdf.length / 1024)} KB`);
