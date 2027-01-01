import AxeBuilder from "@axe-core/playwright";
import {
  type APIRequestContext,
  type BrowserContext,
  test as base,
  expect,
  type Locator,
  type Page,
  type Request,
} from "@playwright/test";
import type { PageId } from "../lists/pages";
import { note } from "./lists";
import { writePage, writeTheRest } from "./said";
import { openStand, type Stand } from "./stand";

export interface SentMail {
  readonly to: string;
  readonly subject: string;
  readonly template: string;
  readonly html: string;
  readonly text: string;
}
/** The customer of the designs. */
export const DANA = "dana@example.com";
type Body = Readonly<Record<string, unknown>>;

/** What a test can ask of the world before and between the pages (apps/stage/src/given.ts). */
export class Given {
  /** How often the world was changed, and not only asked. */
  changes = 0;
  constructor(
    private readonly api: string,
    /** Everything in an email has to be there. */
    private readonly look: (mail: SentMail) => Promise<void>,
    /** What a page has asked for is answered. */
    private readonly isQuiet: () => Promise<unknown>,
  ) {}

  async ask<T = Record<string, unknown>>(what: string, body: Body = {}): Promise<T> {
    if (!["clock", "mails", "signedIn"].includes(what)) this.changes++;
    const response = await fetch(`${this.api}/test/given/${what}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const answer = (await response.json()) as T & { error?: string };
    if (!response.ok) throw new Error(`given.${what}: ${answer.error}`);
    return answer;
  }
  /** The first day of a new installation: nobody is there, and no city is open. */
  async nothing(): Promise<void> {
    const reset = await fetch(`${this.api}/test/reset?empty=1`, { method: "POST" });
    if (!reset.ok) throw new Error(await reset.text());
  }
  /**
   * From now on the API behind the website says that it cannot answer, or does again. `gone`: nobody is there at all. `broken`: it says
   * that it made a mistake. `nonsense`: it answers, and the pages cannot use it.
   */
  async down(on: boolean, as: "gone" | "away" | "broken" | "nonsense" = "away"): Promise<void> {
    await fetch(`${this.api}/test/down`, { method: "POST", body: JSON.stringify({ on, as }) });
  }
  /** No hour goes by while somebody waits for an answer. Otherwise a tap that took a moment too long would count days later. */
  async clock(o: { to?: string; minutes?: number; days?: number }) {
    await this.isQuiet();
    return this.ask("clock", o);
  }
  /** Everything that went to this address, the newest first. */
  mails(to?: string): Promise<SentMail[]> {
    return this.ask<SentMail[]>("mails", to ? { to } : {});
  }
  /** Waits for one email of this kind. */
  async mail(to: string, template: string): Promise<SentMail> {
    let found: SentMail | undefined;
    await expect
      .poll(
        async () => {
          found = (await this.mails(to)).find((m) => m.template === template);
          return found !== undefined;
        },
        { message: `an email "${template}" to ${to}`, timeout: 8000 },
      )
      .toBe(true);
    const mail = found as SentMail;
    await this.look(mail);
    return mail;
  }
  /** An order that is placed and paid. A coffee is "blue-door/ethiopia-guji-hambela". */
  async order(o: {
    readonly email?: string;
    readonly name?: string;
    readonly lines: readonly {
      readonly coffee: string;
      readonly size?: string;
      readonly grind?: string;
      readonly quantity?: number;
      readonly from?: "shelf" | "roast";
    }[];
    readonly ship?: readonly string[];
    readonly card?: string;
    /** "Send it regularly", by somebody who has signed in once. */
    readonly everyWeeks?: 1 | 2 | 4;
    /** For somebody else. With `ask` they say where it goes, otherwise `address` is theirs. */
    readonly gift?: { readonly to: string; readonly note?: string; readonly ask?: string };
    readonly address?: {
      readonly street: string;
      readonly city?: string;
      readonly postalCode?: string;
      readonly overruled?: boolean;
    };
  }): Promise<{
    number: string;
    orders: { number: string; slug: string }[];
    checkoutId: string;
    regular: string | null;
  }> {
    return this.ask("order", { email: DANA, ...o });
  }
  /** It goes as far as it is said, at the hours of its shop. */
  until(
    number: string,
    status: "roasted" | "ready" | "handed_over" | "label" | "shipped" | "delivered" | "expired",
  ) {
    return this.ask("until", { number, status });
  }
  async signedIn(
    context: BrowserContext,
    url: string,
    who: { email?: string; name?: string; passkey?: boolean } = {},
  ) {
    const { person, cookies } = await this.ask<{
      person: { id: string; email: string; name: string };
      cookies: { name: string; value: string }[];
    }>("signedIn", who);
    await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url })));
    return person;
  }
}

const PARTS_OF_A_PAGE = new Set(["image", "font", "script", "stylesheet", "media"]);
/**
 * An answer that says no is often right, and what it means for the page is what each test looks at. And 441 is React's number
 * for a page that broke on the server, which stands among the problems behind the pages. Firefox only says "Error" for it.
 */
const SAYS_NOTHING_NEW = /^Failed to load resource|React error #441;|^Error$/;
/**
 * A page asks ahead for what its links lead to, and the page of the day asks every few seconds who is there. Whoever goes on stops such a
 * question, and Safari calls it a breach of the rules between two sites. There is one site here, so it cannot be one.
 */
const STOPPED_ASKING = / due to access control checks\.$/;

const pause = (ms: number) => new Promise<void>((over) => setTimeout(over, ms));

const WAITS = new WeakMap<Page, () => Promise<void>>();
/** Waits until nothing that the page has asked for has been on its way for a moment. Three seconds at most. */
export const quiet = async (page: Page): Promise<void> => WAITS.get(page)?.();
/** From now on `quiet` knows what this page waits for. */
export function listenTo(page: Page): void {
  const onItsWay = new Set<Request>();
  let last = 0;
  page.on("request", (r) => {
    // Another page: what the one before has asked for does not matter anymore.
    if (r.isNavigationRequest() && r.frame() === page.mainFrame()) onItsWay.clear();
    onItsWay.add(r);
  });
  const isOver = (r: Request) => {
    onItsWay.delete(r);
    last = Date.now();
  };
  page.on("requestfinished", isOver);
  page.on("requestfailed", isOver);
  WAITS.set(page, async () => {
    if (page.url() === "about:blank") return;
    last = Date.now();
    for (const end = last + 3000; Date.now() < end; await pause(20)) {
      if (onItsWay.size === 0 && Date.now() - last >= 100) return;
    }
  });
}
/**
 * A test types the next address in the same thousandth of a second in which the page has said "Saved". Nobody else can. The page is
 * still busy with the answer then, Safari cuts it off, and the page takes that for a broken line. So a test waits before it leaves by the
 * address.
 */
function leavesInPeace(page: Page): void {
  listenTo(page);
  const [goto, reload] = [page.goto.bind(page), page.reload.bind(page)];
  page.goto = async (...to) => {
    await quiet(page);
    await writePage(page, quiet);
    return goto(...to);
  };
  page.reload = async (...how) => {
    await quiet(page);
    await writePage(page, quiet);
    return reload(...how);
  };
}

interface World {
  readonly given: Given;
  /**
   * Says that this page of the designs is on the screen. It must fit the screen and have no barrier for somebody with a
   * screen reader or a keyboard (axe, WCAG 2.2 AA).
   */
  readonly see: (id: PageId, ...also: PageId[]) => Promise<void>;
  readonly small: boolean;
}

export const test = base.extend<World & { fresh: undefined }, { stand: Stand }>({
  stand: [
    // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the names of what a fixture needs
    async ({}, use, info) => {
      const stand = await openStand(info.parallelIndex);
      await use(stand);
      const { calls, mails } = (await fetch(`${stand.api}/test/used`).then((r) => r.json())) as Record<
        "calls" | "mails",
        { readonly all: string[]; readonly used: string[] }
      >;
      note("all calls", ...calls.all);
      note("calls", ...calls.used);
      note("all mails", ...mails.all);
      note("mails", ...mails.used);
      await stand.close();
    },
    { scope: "worker", timeout: 90_000 },
  ],
  baseURL: async ({ stand }, use) => use(stand.url),
  fresh: [
    async ({ stand, context }, use, info) => {
      const reset = await fetch(`${stand.api}/test/reset`, { method: "POST" });
      if (!reset.ok) throw new Error(`There is no fresh world: ${await reset.text()}`);
      note("screens", info.project.use.isMobile ? "phone" : "computer");
      // What a visitor would never tell us: a script that stopped, and something that our own headers did not let in.
      const inTheBrowser: string[] = [];
      // No machine here has a printer, and Firefox waits for one.
      await context.addInitScript(() => {
        window.print = () => undefined;
      });
      context.on("page", leavesInPeace);
      context.on("weberror", (e) => {
        if (!STOPPED_ASKING.test(e.error().message))
          inTheBrowser.push(`${e.page()?.url()}: ${e.error().message}`);
      });
      context.on("console", (m) => {
        if (m.type() === "error" && !SAYS_NOTHING_NEW.test(m.text())) inTheBrowser.push(m.text());
      });
      // A picture, a font or a script that is not there leaves a hole, and nothing else says so.
      context.on("response", (r) => {
        if (r.status() >= 400 && PARTS_OF_A_PAGE.has(r.request().resourceType()))
          inTheBrowser.push(`${r.status()} ${r.url()}`);
      });
      await use(undefined);
      await writeTheRest(context, stand.api, quiet);
      const problems = (await fetch(`${stand.api}/test/problems`).then((r) => r.json())) as string[];
      expect(problems, "nothing went wrong behind the pages").toEqual([]);
      expect(inTheBrowser, "nothing went wrong in the browser").toEqual([]);
      if (info.status === "passed") note("situations", ...info.tags.map((t) => t.slice(2)));
    },
    { auto: true },
  ],
  given: async ({ stand, playwright, context }, use) => {
    // Some mail programs look at every link before anybody has pressed one. It has our address and none of our cookies.
    const program = await playwright.request.newContext({ baseURL: stand.url });
    await use(
      new Given(
        stand.api,
        (mail) => leadsSomewhere(program, mail),
        () => Promise.all(context.pages().map(quiet)),
      ),
    );
    await program.dispose();
  },
  small: async ({ isMobile }, use) => use(Boolean(isMobile)),
  see: async ({ page, playwright, stand }, use, info) => {
    await use(async (...ids) => {
      for (const id of ids) note("pages", id);
      await page.waitForLoadState("load");
      // With E2E_SHOTS=folder every page of the designs leaves a picture, to put next to the design.
      if (process.env.E2E_SHOTS) {
        const to = `${process.env.E2E_SHOTS}/${ids[0]}-${info.project.name}.jpg`;
        await page.screenshot({ path: to, type: "jpeg", quality: 80, animations: "disabled" });
      }
      await isSound(page);
      // Somebody with the same rights, so that nothing of it comes back into this browser.
      const same = await playwright.request.newContext({
        baseURL: stand.url,
        storageState: await page.context().storageState(),
      });
      await linksLead(same, page, stand.url);
      await same.dispose();
    });
  },
});

/** The addresses that have led somewhere, so that each is asked for once. */
const LEADS = new Set<string>();

/** Every link on a page leads to a page. Nothing happens because somebody only looked. */
async function linksLead(same: APIRequestContext, page: Page, ours: string): Promise<void> {
  const all = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => a.href),
  );
  const whole = (address: string) => address.split("#")[0] ?? "";
  const wrong: string[] = [];
  for (const to of new Set(all.map(whole))) {
    if (!to.startsWith(`${ours}/`) || to === whole(page.url()) || LEADS.has(new URL(to).pathname)) continue;
    const answer = await same.get(to);
    if (answer.ok()) LEADS.add(new URL(to).pathname);
    else wrong.push(`${answer.status()} ${to}`);
  }
  expect(wrong, `every link on ${page.url()} leads somewhere`).toEqual([]);
}

/** Every picture of an email is there, and every link leads to a page. Nothing happens because somebody only looked. */
async function leadsSomewhere(program: APIRequestContext, mail: SentMail): Promise<void> {
  const wrong: string[] = [];
  for (const [, kind, address] of mail.html.matchAll(/\b(src|href)="([^"]+)"/g)) {
    const to = (address ?? "").replaceAll("&amp;", "&");
    if (!to.startsWith("http") || new URL(to).hostname !== "localhost") continue;
    const answer = await program.get(to);
    const type = answer.headers()["content-type"] ?? "";
    if (!answer.ok() || (kind === "src" && !type.startsWith("image/")))
      wrong.push(`${answer.status()} ${to}`);
  }
  expect(wrong, `everything in the email "${mail.subject}" is there`).toEqual([]);
}

/** It fits the screen, its sentences are whole, and nobody with a screen reader or a keyboard finds a barrier. */
export async function isSound(page: Page, without: readonly string[] = []): Promise<void> {
  await fits(page);
  await isWhole(page);
  await noBarrier(page, without);
}

/**
 * What no page says: a word that is missing, a sentence with a hole in it, two ends, "for on Sunday", "1 bags". The letters have the same check
 * (apps/stage/test/harness.ts).
 */
const NONSENSE =
  /undefined|\bNaN\b|Invalid Date|\[object|“”|, ,|\w [.,?!](?![\w.])|[\w!?]\.\.(?!\.)|[!?]\.(?=\s|$)|\b(for|since|until|from|by) on\b|\bon (today|tomorrow)\b|\b([Oo]ne|1) (bags|boxes|coffees|customers|days|hours|months|orders|points|weeks|roasters|cups|labels|stickers|batches|minutes)\b/;
async function isWhole(page: Page): Promise<void> {
  // There stands what a program has said, word for word.
  if (new URL(page.url()).pathname.startsWith("/admin/mistakes")) return;
  await writePage(page, quiet);
  const says = (await page.locator("body").innerText()).replaceAll("\u00a0", " ");
  const at = NONSENSE.exec(says)?.index;
  const there = at === undefined ? "" : says.slice(Math.max(0, at - 40), at + 40);
  expect.soft(there, `${page.url()} says whole sentences`).toBe("");
}

/** What somebody has who makes everything four times as large on a computer, or uses a very small phone (WCAG 2.2, 1.4.10). */
const NARROWEST = 320;

/** Nothing sticks out at the side: not on this screen, and not on the narrowest one. */
async function fits(page: Page): Promise<void> {
  expect.soft(await sticksOut(page), `${page.url()} fits the screen`).toEqual([]);
  const screen = page.viewportSize();
  // On a computer it is the page of a phone, which the two phones look at.
  if (!screen || screen.width > 500) return;
  await page.setViewportSize({ width: NARROWEST, height: screen.height });
  let narrow = await sticksOut(page);
  if (narrow.length > 0) {
    // What a script places comes a moment after the rest.
    await page.waitForTimeout(150);
    narrow = await sticksOut(page);
  }
  await page.setViewportSize(screen);
  expect.soft(narrow, `${page.url()} fits a screen of ${NARROWEST} px`).toEqual([]);
}

/** What makes the page wider than the screen: the innermost parts that reach over its edge, and are in no row that moves. */
const sticksOut = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const { scrollWidth, clientWidth } = document.documentElement;
    if (scrollWidth <= clientWidth) return [];
    const moves = (e: Element | null): boolean =>
      e !== null &&
      e !== document.body &&
      (getComputedStyle(e).overflowX !== "visible" || moves(e.parentElement));
    const over = [...document.body.querySelectorAll("*")].filter(
      (e) => e.getBoundingClientRect().right > clientWidth + 1 && !moves(e.parentElement),
    );
    const inner = over.filter((e) => !over.some((o) => o !== e && e.contains(o)));
    return [
      `${scrollWidth - clientWidth} px too wide`,
      ...inner
        .slice(0, 5)
        .map((e) => `${e.tagName.toLowerCase()}.${e.className}: ${e.textContent?.trim().slice(0, 40)}`),
    ];
  });

/** The check writes the two lines on a button as one word: "20" and "5 bags" become "205 bags". Read line by line they are in its name. */
const saysItsLines = (page: Page, at: string): Promise<boolean> =>
  page.locator(at).evaluate((e) => {
    const words = (text: string) =>
      ` ${text
        .toLowerCase()
        .replace(/[^\p{L}\p{N}$%]+/gu, " ")
        .trim()} `;
    // biome-ignore lint/performance/useDomNodeTextContent: its lines are what counts here
    return words(e.getAttribute("aria-label") ?? "").includes(words((e as HTMLElement).innerText));
  });

async function noBarrier(page: Page, without: readonly string[]): Promise<void> {
  // The title of a page can come a moment after its first lines.
  await expect.poll(() => page.title(), `${page.url()} has a title`).not.toBe("");
  let found = await barriers(page, without);
  if (found.length > 0) {
    // A message that comes or goes is half there for a moment, and too pale to read.
    await page.waitForTimeout(300);
    found = await barriers(page, without);
  }
  expect(found, `${page.url()} has no barrier`).toEqual([]);
}

async function barriers(page: Page, without: readonly string[]): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .disableRules([...without])
    .analyze();
  const real: { readonly id: string; readonly nodes: (typeof violations)[number]["nodes"] }[] = [];
  for (const { id, nodes } of violations) {
    const those = [];
    for (const n of nodes) {
      const at = n.target.join(" ");
      // Pins stand where the places are, also close together. The list beside the map says the same (WCAG 2.5.8, "Essential").
      if (id === "target-size" && at.includes(".pin")) continue;
      if (id === "label-content-name-mismatch" && (await saysItsLines(page, at))) continue;
      those.push(n);
    }
    if (those.length > 0) real.push({ id, nodes: those });
  }
  return real.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
}

export { type BrowserContext, expect, type Locator, type Page };
