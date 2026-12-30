import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { results } from "./folder";
import { hasWords } from "./readable";

// Somebody who presses whatever is there, types whatever comes to mind and loses the signal in between. The other tests go where people go. This one
// goes where nobody has thought of. The same number (`seed`) presses the same things, as long as the pages are the same.

/** Numbers that look like chance, and are the same ones each time. */
function chance(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

interface Target {
  readonly role: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
}
/** Everything on this page that a finger can reach. The page moves until one of them is in sight. */
const targets = (page: Page): Promise<Target[]> =>
  page.evaluate(() => {
    const all = document.querySelectorAll<HTMLElement>(
      "button, a[href], input, textarea, [role=button], [role=link], [role=tab], [role=checkbox], [role=radio], [role=switch], [role=menuitem], [role=menuitemradio], [role=option]",
    );
    const found: { role: string; name: string; x: number; y: number }[] = [];
    for (const e of all) {
      if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (e.getAttribute("aria-disabled") === "true" || (e as HTMLButtonElement).disabled) continue;
      const box = e.getBoundingClientRect();
      if (box.width < 4 || box.height < 4) continue;
      // Below the edge of the page: somebody moves it up first.
      const isOut = box.top < 0 || box.bottom > innerHeight || box.left < 0 || box.right > innerWidth;
      if (isOut) e.scrollIntoView({ block: "center", inline: "center" });
      const now = e.getBoundingClientRect();
      const [x, y] = [now.left + now.width / 2, now.top + now.height / 2];
      const top = document.elementFromPoint(x, y);
      if (!top || !(e.contains(top) || top.contains(e))) continue;
      found.push({
        role:
          e.getAttribute("role") ??
          (e.tagName === "A" ? "link" : e.tagName === "BUTTON" ? "button" : "textbox"),
        // biome-ignore lint/performance/useDomNodeTextContent: only what can be seen
        name: (e.getAttribute("aria-label") ?? e.innerText ?? e.getAttribute("placeholder") ?? "")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 80),
        x,
        y,
      });
    }
    return found;
  });

const WORDS = [
  "Dana",
  "dana@example.com",
  "0",
  "12",
  "4.5",
  "-3",
  "99999999",
  "1.234.5",
  "60647",
  " ",
  "Zoë O’Brien & Sons ☕️",
  "https://example.com/?a=1&b=<script>",
  "The quick brown fox jumps over the lazy dog, and then it does that once more because nobody was looking the first time. ".repeat(
    4,
  ),
] as const;

export interface AtRandom {
  readonly seed: number;
  readonly steps: number;
  /** Something that others do meanwhile: a customer comes, somebody else hands a bag over. */
  readonly meanwhile?: readonly (() => Promise<unknown>)[];
  /** Nobody can go on here, so it begins again: it was signed out, or the app was locked. */
  readonly startAgain: () => Promise<void>;
  /** A part of the app out of which nobody finds by chance, like the pages before the sign-in. After a while it begins again. */
  readonly stuck: (path: string) => boolean;
  readonly clock?: () => Promise<void>;
}

export async function pressAtRandom(page: Page, o: AtRandom): Promise<void> {
  const next = chance(o.seed);
  const one = <T>(of: readonly T[]): T => of[Math.floor(next() * of.length)] as T;
  const folder = path.join(results, "at-random");
  mkdirSync(folder, { recursive: true });
  const log = path.join(folder, `${o.seed}.txt`);
  writeFileSync(log, "");
  const last: string[] = [];
  const did = (what: string) => {
    last.push(what);
    if (last.length > 25) last.shift();
    appendFileSync(log, `${what}\n`);
  };
  /** How often each thing was pressed, so that it goes on to new ones. */
  const pressed = new Map<string, number>();
  const wrong: string[] = [];
  const isWrong = (what: string) => {
    wrong.push(`${what}\n    after: ${last.slice(-6).join(" → ")}`);
    appendFileSync(log, `!!! ${what}\n`);
  };
  page.context().on("page", (other) => void other.close().catch(() => undefined));
  page.on("dialog", (d) => void d.dismiss().catch(() => undefined));
  page.on("pageerror", (e) => isWrong(`pageerror ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/^Failed to load resource/.test(m.text()))
      isWrong(`console ${m.text().slice(0, 300)}`);
  });
  page.on("response", async (r) => {
    if (r.status() < 400 || !r.url().includes("/v1/")) return;
    const says = await r.text().catch(() => "");
    const what = `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname} ${says.slice(0, 200)} ← ${(r.request().postData() ?? "").slice(0, 300)}`;
    appendFileSync(log, `    ${what}\n`);
    if (r.status() >= 500 || /invalid_request/.test(says)) isWrong(what);
  });
  const isStill = () =>
    page
      .waitForFunction(() => !(window as { isStill?: () => boolean }).isStill?.(), undefined, {
        timeout: 3000,
      })
      .catch(() => undefined);
  let nothing = 0;
  let inside = 0;
  for (let step = 0; step < o.steps; step++) {
    const here = new URL(page.url()).pathname;
    const luck = next();
    if (luck < 0.03) {
      did("(back)");
      await page.goBack({ timeout: 3000 }).catch(() => undefined);
    } else if (luck < 0.045) {
      did("(starts again)");
      await page.reload().catch(() => undefined);
    } else if (luck < 0.06) {
      did("(no signal)");
      await page.context().setOffline(true);
    } else if (luck < 0.1) {
      did("(signal)");
      await page.context().setOffline(false);
    } else if (luck < 0.13 && o.meanwhile?.length) {
      did("(meanwhile)");
      await page.context().setOffline(false);
      await one(o.meanwhile)().catch((e: unknown) => did(`  meanwhile said no: ${String(e).slice(0, 160)}`));
    } else if (luck < 0.16) {
      did("(eleven seconds)");
      await page.clock.runFor(11_000).catch(() => undefined);
    } else if (luck < 0.17 && o.clock) {
      did("(later)");
      await o.clock();
    } else {
      const all = await targets(page).catch(() => [] as Target[]);
      if (all.length === 0) {
        nothing++;
        await page.waitForTimeout(400);
        if (nothing < 6) continue;
        await page.context().setOffline(false);
        await page.waitForTimeout(2500);
        if ((await targets(page).catch(() => [])).length === 0) isWrong(`nothing to press on ${here}`);
        nothing = 0;
        await o.startAgain();
        continue;
      }
      nothing = 0;
      const weight = (t: Target) => 1 / (1 + (pressed.get(`${here} ${t.role} ${t.name}`) ?? 0)) ** 2;
      let left = next() * all.reduce((n, t) => n + weight(t), 0);
      const t = all.find((x) => {
        left -= weight(x);
        return left <= 0;
      }) as Target;
      if (!t) continue;
      pressed.set(`${here} ${t.role} ${t.name}`, (pressed.get(`${here} ${t.role} ${t.name}`) ?? 0) + 1);
      await isStill();
      if (t.role === "textbox" || t.role === "searchbox") {
        const words = one(WORDS);
        did(`${here}: types “${words.slice(0, 20)}” into “${t.name}”`);
        await page.mouse.click(t.x, t.y);
        await page.keyboard.press("Control+A");
        await page.keyboard.insertText(words);
      } else {
        did(`${here}: ${t.role} “${t.name}”`);
        await page.mouse.click(t.x, t.y);
      }
    }
    await page.waitForTimeout(420);
    const now = new URL(page.url());
    inside = o.stuck(now.pathname) ? inside + 1 : 0;
    if (inside > 20 || !now.href.startsWith("http://localhost")) {
      did("(begins again)");
      await page.context().setOffline(false);
      await o.startAgain();
      inside = 0;
      continue;
    }
    // biome-ignore lint/performance/useDomNodeTextContent: only what can be seen
    const says = await page.evaluate(() => document.body.innerText.slice(0, 4000)).catch(() => "");
    if (/That is our mistake/.test(says)) isWrong(`“That is our mistake” on ${now.pathname}`);
    if (/\b(undefined|NaN|\[object Object\]|Invalid Date|null)\b/.test(says))
      isWrong(
        `odd words on ${now.pathname}: ${/.{0,40}\b(undefined|NaN|\[object Object\]|Invalid Date|null)\b.{0,40}/.exec(says)?.[0]}`,
      );
    if (step % 10 === 9) await hasWords(page).catch(() => isWrong(`an empty page: ${now.pathname}`));
  }
  await page.context().setOffline(false);
  appendFileSync(log, `\n${o.steps} steps, ${wrong.length} wrong\n`);
  expect([...new Set(wrong)], `what somebody finds who presses at random (${log})`).toEqual([]);
}
