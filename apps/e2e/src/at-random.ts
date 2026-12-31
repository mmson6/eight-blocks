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
}
const PRESSABLE =
  "button, a[href], input, textarea, [role=button], [role=link], [role=tab], [role=checkbox], [role=radio], [role=switch], [role=menuitem], [role=menuitemradio], [role=option]";

/** Everything on this page that somebody could press, also what is below its edge. */
const targets = (page: Page): Promise<(Target | null)[]> =>
  page.evaluate(
    (all) =>
      [...document.querySelectorAll<HTMLElement>(all)].map((e) => {
        const box = e.getBoundingClientRect();
        if (
          !e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
          e.getAttribute("aria-disabled") === "true" ||
          (e as HTMLButtonElement).disabled ||
          box.width < 4 ||
          box.height < 4
        )
          return null;
        const kind = e.tagName === "A" ? "link" : e.tagName === "BUTTON" ? "button" : "textbox";
        // biome-ignore lint/performance/useDomNodeTextContent: only what can be seen
        const name = e.getAttribute("aria-label") ?? e.innerText ?? e.getAttribute("placeholder") ?? "";
        return {
          role: e.getAttribute("role") ?? kind,
          name: name.replace(/\s+/g, " ").trim().slice(0, 80),
        };
      }),
    PRESSABLE,
  );
/** Moves the page until it is in sight. null: something lies over it, or it has gone. */
async function placeOf(page: Page, nth: number): Promise<{ readonly x: number; readonly y: number } | null> {
  const at = (moves: boolean) =>
    page.evaluate(
      ([all, nth, moves]) => {
        const e = document.querySelectorAll<HTMLElement>(all)[nth];
        if (!e) return null;
        if (moves) e.scrollIntoView({ block: "center", inline: "center" });
        const box = e.getBoundingClientRect();
        const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
        const top = document.elementFromPoint(x, y);
        return top && e.contains(top) ? { x, y } : null;
      },
      [PRESSABLE, nth, moves] as const,
    );
  const there = await at(false);
  if (there) return there;
  await at(true);
  // A row that moves to the side comes to rest first.
  await page.waitForTimeout(250);
  return at(false);
}

/** The settings of the phone. A browser has none, and only whoever presses at random gets there. */
export const ONLY_ON_A_PHONE = /openSettings is not a function/;
const EVERYWHERE = /^(Back|Close|You|What happened|Scan a code|Blue Door\b)/;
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
  // What opens outside of the app: a map, a telephone, a shop's own website. It is only counted.
  const staysHere = () => {
    const w = window as unknown as { left: number };
    w.left = 0;
    window.open = () => {
      w.left++;
      return null;
    };
  };
  await page.addInitScript(staysHere);
  await page.evaluate(staysHere);
  /** What somebody sees, in one word. If it is the same after a press, the button does nothing. */
  const looks = () =>
    page
      .evaluate(() => {
        const says = ["checked", "selected", "expanded", "pressed", "current"].map((a) => `aria-${a}`);
        const states = [...document.querySelectorAll(says.map((a) => `[${a}]`).join())].map((e) =>
          says.map((a) => e.getAttribute(a)?.[0] ?? "").join(""),
        );
        // biome-ignore lint/performance/useDomNodeTextContent: only what can be seen
        return `${location.href} ${document.body.innerText} ${states.join("")} ${document.querySelectorAll("*").length} ${(window as unknown as { left: number }).left}`;
      })
      .catch(() => "");
  page.on("dialog", (d) => void d.dismiss().catch(() => undefined));
  page.on("pageerror", (e) => {
    if (!ONLY_ON_A_PHONE.test(e.message)) isWrong(`pageerror ${e.message}`);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !/^Failed to load resource/.test(m.text()))
      isWrong(`console ${m.text().slice(0, 300)}`);
  });
  page.on("response", async (r) => {
    if (r.status() < 400 || !r.url().includes("/v1/")) return;
    const says = await r.text().catch(() => "");
    const what = `${r.status()} ${r.request().method()} ${new URL(r.url()).pathname} ${says.slice(0, 200)} ← ${(r.request().postData() ?? "").slice(0, 300)}`;
    appendFileSync(log, `    ${what}\n`);
    // "why" and these fields are for a page that has words of its own for it. Anything else that our server cannot read, the page should not have sent.
    // And nobody should see a button for what they may not do.
    if (
      r.status() >= 500 ||
      (/invalid_request|not_yours/.test(says) && !/"why"|"(bestFrom|bestUntil)"/.test(says))
    )
      isWrong(what);
  });
  const isStill = () =>
    page
      .waitForFunction(() => !(window as { isStill?: () => boolean }).isStill?.(), undefined, {
        timeout: 3000,
      })
      .catch(() => undefined);
  /** A phone has every page of the app with it, and a browser loads them one by one. So only our server is out of reach. */
  let isAway = false;
  await page.route(/\/v1\//, (r) => (isAway ? r.abort("internetdisconnected") : r.fallback()));
  const signal = async (is: boolean) => {
    if (isAway !== is) return;
    isAway = !is;
    await page
      .evaluate((on) => {
        Object.defineProperty(navigator, "onLine", { get: () => on, configurable: true });
        window.dispatchEvent(new Event(on ? "online" : "offline"));
      }, is)
      .catch(() => undefined);
  };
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
      await signal(false);
    } else if (luck < 0.1) {
      did("(signal)");
      await signal(true);
    } else if (luck < 0.13 && o.meanwhile?.length) {
      did("(meanwhile)");
      await signal(true);
      await one(o.meanwhile)().catch((e: unknown) => did(`  meanwhile said no: ${String(e).slice(0, 160)}`));
    } else if (luck < 0.16) {
      did("(eleven seconds)");
      await page.clock.runFor(11_000).catch(() => undefined);
    } else if (luck < 0.17 && o.clock) {
      did("(later)");
      await o.clock();
    } else {
      const all = (await targets(page).catch(() => [])).flatMap((t, nth) =>
        // A browser without a telephone stands still after such a number.
        t && !/\d{3}.\d{4}/.test(t.name) ? [{ ...t, nth }] : [],
      );
      if (all.length === 0) {
        nothing++;
        await page.waitForTimeout(400);
        if (nothing < 6) continue;
        await signal(true);
        await page.waitForTimeout(2500);
        if (!(await targets(page).catch(() => [])).some(Boolean)) isWrong(`nothing to press on ${here}`);
        nothing = 0;
        await o.startAgain();
        continue;
      }
      nothing = 0;
      // What stands on every page leads away from the thing at hand. It goes there less often than its number would say.
      const weight = (t: Target) =>
        (t.role === "tab" || EVERYWHERE.test(t.name) ? 0.25 : 1) /
        (1 + (pressed.get(`${here} ${t.role} ${t.name}`) ?? 0)) ** 2;
      let rest = next() * all.reduce((n, t) => n + weight(t), 0);
      const t = all.find((x) => {
        rest -= weight(x);
        return rest <= 0;
      });
      if (!t) continue;
      pressed.set(`${here} ${t.role} ${t.name}`, (pressed.get(`${here} ${t.role} ${t.name}`) ?? 0) + 1);
      await isStill();
      const at = await placeOf(page, t.nth).catch(() => null);
      if (!at) {
        appendFileSync(log, `    (covered: ${t.role} “${t.name}” on ${here})\n`);
        continue;
      }
      if (t.role === "textbox" || t.role === "searchbox") {
        const words = one(WORDS);
        did(`${here}: types “${words.slice(0, 20)}” into “${t.name}”`);
        await page.mouse.click(at.x, at.y);
        await page.keyboard.press("Control+A");
        await page.keyboard.insertText(words);
      } else {
        did(`${here}: ${t.role} “${t.name}”`);
        const before = await looks();
        await page.mouse.click(at.x, at.y);
        await page.waitForTimeout(300);
        if (t.role !== "radio" && t.role !== "tab" && before === (await looks())) {
          await page.waitForTimeout(1200);
          if (before === (await looks()))
            appendFileSync(
              log,
              `??? nothing happens on ${new URL(page.url()).pathname}: ${t.role} “${t.name}”${isAway ? " (no signal)" : ""}\n`,
            );
        }
      }
    }
    await page.waitForTimeout(420);
    const now = new URL(page.url());
    inside = o.stuck(now.pathname) ? inside + 1 : 0;
    if (inside > 20 || !now.href.startsWith("http://localhost")) {
      did("(begins again)");
      await signal(true);
      await o.startAgain();
      inside = 0;
      continue;
    }
    // biome-ignore lint/performance/useDomNodeTextContent: only what can be seen
    const says = await page.evaluate(() => document.body.innerText.slice(0, 4000)).catch(() => "");
    if (/That is our mistake/.test(says)) isWrong(`“That is our mistake” on ${now.pathname}`);
    if (now.pathname !== "/licenses" && /\b(undefined|NaN|\[object Object\]|Invalid Date|null)\b/.test(says))
      isWrong(
        `odd words on ${now.pathname}: ${/.{0,40}\b(undefined|NaN|\[object Object\]|Invalid Date|null)\b.{0,40}/.exec(says)?.[0]}`,
      );
    if (step % 10 === 9) await hasWords(page).catch(() => isWrong(`an empty page: ${now.pathname}`));
  }
  await signal(true);
  appendFileSync(log, `\n${o.steps} steps, ${wrong.length} wrong\n`);
  expect([...new Set(wrong)], `what somebody finds who presses at random (${log})`).toEqual([]);
}
