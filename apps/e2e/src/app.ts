import { test as base, expect, type Locator, type Page } from "@playwright/test";
import type { RoasterScreenId } from "../lists/roaster-screens";
import type { ScreenId } from "../lists/screens";
import { ONLY_ON_A_PHONE } from "./at-random";
import { note } from "./lists";
import { picture } from "./picture";
import { hasWords, isReadable } from "./readable";
import { writeTheRest } from "./said";
import { openStand, type Stand } from "./stand";
import { DANA, Given, isSound, listenTo, quiet, type SentMail } from "./test";

// Our app in a browser that looks like a phone. The pages, the calls and the server are the real ones. What belongs to the phone has a
// stand-in: the camera, the notices, the card sheet, the question whether it is really them (packages/phone/platform/*.web.ts).

export type Os = "ios" | "android";
/** What our app keeps on a phone of somebody who has been here before. */
export const BEEN_HERE = {
  welcomed: true,
  area: { market: "chicago", slug: "logan-square", name: "Logan Square", zip: "60647" },
};

const TWICE_MS = 450;
/** Pins stand where the places are, also close together. The list beside the map says the same (WCAG 2.5.8, "Essential"). */
const MAPS: readonly ScreenId[] = ["1.5", "1.21", "3.8", "3.9"];

/** What a browser needs before our app runs in it as on a phone. `kept`: what lies on the device already. */
export async function likeAPhone(
  page: Page,
  given: Given,
  o: { readonly os: Os; readonly look?: string; readonly text?: string },
  kept: Readonly<Record<string, unknown>>,
): Promise<void> {
  await page.context().addInitScript(
    ([phone, kept]) => {
      if (location.protocol === "about:") return;
      for (const [key, value] of Object.entries(phone)) sessionStorage.setItem(key, value);
      for (const [key, value] of Object.entries(kept))
        if (localStorage.getItem(key) === null) localStorage.setItem(key, JSON.stringify(value));
      // A button that pushes a tab like a page leaves all the others below it, and nobody sees that. The tabs count themselves here.
      let isTwice = false;
      new MutationObserver(() => {
        if (isTwice || document.querySelectorAll("[role=tablist]").length < 2) return;
        isTwice = true;
        console.error("The tabs are there twice, one set over the other.");
      }).observe(document, { childList: true, subtree: true });
    },
    [{ look: "light", text: "1", ...o, phone: "1" }, kept] as const,
  );
  const { now } = await given.ask<{ now: string }>("clock");
  await page.clock.install({ time: new Date(now) });
}

/** One phone or tablet, and somebody who holds it. `Id`: the screens of its design. */
export class Phone<Id extends string = ScreenId> {
  private last = { name: "", at: 0 };
  /** What was opened last, for the name of a picture. */
  private address = "/";
  private heardOf = 0;
  private ahead = 0;
  constructor(
    readonly page: Page,
    readonly given: Given,
    readonly url: string,
    readonly os: Os,
    private readonly list: "app screens" | "roaster screens" = "app screens",
  ) {
    listenTo(page);
  }
  /** The words that differ between the two. */
  by<T>(iphone: T, android: T): T {
    return this.os === "ios" ? iphone : android;
  }

  /** So much time goes by. What the app asks for in five seconds is answered before the next five begin, on a slow machine as well. */
  async wait(seconds: number): Promise<void> {
    for (let left = seconds; left > 0; left -= 5) {
      await this.page.clock.runFor(Math.min(left, 5) * 1000);
      await quiet(this.page);
    }
  }

  /** What the app takes for a tablet, by the room that there is (apps/roasters/src/kit/shape.ts). */
  get isTablet(): boolean {
    const { width = 0, height = 0 } = this.page.viewportSize() ?? {};
    return width >= 700 && height >= 480;
  }
  get isUpright(): boolean {
    const { width = 0, height = 0 } = this.page.viewportSize() ?? {};
    return this.isTablet && height > width;
  }

  /** Its clock says what the clock of the shop says. */
  async tellTime(): Promise<void> {
    const { now } = await this.given.ask<{ now: string }>("clock");
    await this.page.clock.setSystemTime(new Date(Date.parse(now) + this.ahead));
  }
  async clock(o: { to?: string; minutes?: number; days?: number }): Promise<void> {
    await this.given.clock(o);
    await this.tellTime();
  }
  /**
   * Opens a page as a link does. What has changed at the shop since the last time, the phone hears after half a minute: so long it does
   * not ask again. So a minute goes by. A whole one, or how fast this machine is would decide which minute a page shows.
   */
  async open(address: string): Promise<void> {
    this.address = address;
    if (this.given.changes !== this.heardOf) {
      this.heardOf = this.given.changes;
      this.ahead += 60_000;
      await this.tellTime();
    }
    // A press can close what is open, and closing goes through the history of the browser. That would win over a page that opens in the same moment.
    const closes = this.last.at + 400 - Date.now();
    if (closes > 0) await this.page.waitForTimeout(closes);
    await this.page.goto(address).catch((error: unknown) => {
      // The app was just on its way to another page by itself.
      if (!/ERR_ABORTED/.test(String(error))) throw error;
      return this.page.goto(address);
    });
    await this.page.getByRole("button").or(this.page.getByRole("link")).first().waitFor();
    await expect(this.page.getByLabel("Loading")).toHaveCount(0);
    // What the phone has kept stands there at once, and the answer of today a moment later.
    await quiet(this.page);
  }
  async signIn(who: { email?: string; name?: string } = { email: DANA, name: "Dana Kim" }): Promise<void> {
    await this.given.signedIn(this.page.context(), this.url, who);
  }
  /** Opens a page and looks at it as `see` does. For what is not a screen of its own in the design. */
  async look(address: string): Promise<void> {
    await this.open(address);
    const words = this.page.getByRole("heading").or(this.page.getByRole("searchbox"));
    await words.filter({ visible: true }).first().waitFor();
    await this.isSound();
  }
  /** Our server has the keys of Apple and Google. Their windows are not in a browser, so this shows only the buttons (`?ways=yes`). */
  async hasAppleAndGoogle(): Promise<void> {
    await this.page.route(/\/v1\/shop\/status/, async (r) => {
      const said = await r.fetch();
      await r.fulfill({
        response: said,
        json: { ...((await said.json()) as object), signInWith: ["apple", "google"] },
      });
    });
  }
  /** Signs in with a code, from the page "Sign in or join". */
  async signInWithCode(email: string, name?: string): Promise<void> {
    await this.press("Continue with email");
    await this.type("Email", email);
    await this.press("Email me a code");
    await expect(this.title("Enter the code")).toBeVisible();
    await this.page.getByLabel("Code").fill(codeIn(await this.given.mail(email, "sign_in_code")));
    if (name === undefined) return;
    await expect(this.title("What should the roaster call out?")).toBeVisible();
    await this.type("Name", name);
    await this.press("Done");
  }

  /** The one on top: a sheet lies over a page, and the page is still there. */
  title(name: string | RegExp): Locator {
    return this.page.getByRole("heading", { level: 1, name }).filter({ visible: true }).last();
  }
  text(says: string | RegExp): Locator {
    return this.page.getByText(says).filter({ visible: true }).last();
  }
  sheet(name: string | RegExp): Locator {
    return this.page.getByRole("dialog", { name }).last();
  }
  /** Something to press, by what a screen reader says. */
  button(name: string | RegExp, within: Page | Locator = this.page): Locator {
    const how = typeof name === "string" ? { name, exact: true } : { name };
    const found = within.getByRole("button", how).or(within.getByRole("link", how));
    return found.filter({ visible: true }).last();
  }
  async press(name: string | RegExp, within?: Page | Locator): Promise<void> {
    // The app takes a second tap in the same moment for a slip of the finger. People are not as fast as this test.
    const soon = this.last.name === `${name}` ? this.last.at + TWICE_MS - Date.now() : 0;
    if (soon > 0) await this.page.waitForTimeout(soon);
    await this.tap(this.button(name, within));
    this.last = { name: `${name}`, at: Date.now() };
  }
  /**
   * After its page has changed by itself, the app takes no tap at all for half a second (packages/phone/kit/still.ts). If that is the very
   * moment of this one, it taps again, as people do.
   */
  private async tap(what: Locator): Promise<void> {
    const mayTap = () =>
      this.page.waitForFunction(() => !(window as { isStill?: () => boolean }).isStill?.());
    const missed = () =>
      this.page
        .evaluate(() => (window as { missedTaps?: () => number }).missedTaps?.() ?? 0)
        // The tap has led to another page.
        .catch(() => 0);
    await what.waitFor();
    await mayTap();
    const before = await missed();
    await what.click();
    if ((await missed()) <= before) return;
    await mayTap();
    await what.click();
  }
  /** What its camera sees: a code on the phone of somebody else. */
  async scan(text: string): Promise<void> {
    await this.page.evaluate((says) => window.dispatchEvent(new CustomEvent("code", { detail: says })), text);
  }
  /** Keeps the finger on it, until the menu is there. */
  async hold(name: string | RegExp): Promise<void> {
    await this.button(name).click({ delay: 700 });
  }
  /** One of the ways in a menu. */
  async choose(name: string | RegExp): Promise<void> {
    const how = typeof name === "string" ? { name, exact: true } : { name };
    await this.page.getByRole("menuitem", how).or(this.page.getByRole("menuitemradio", how)).click();
  }
  async pick(name: string | RegExp): Promise<void> {
    await this.page
      .getByRole("radio", typeof name === "string" ? { name, exact: true } : { name })
      .last()
      .click();
  }
  /** A card or a line with a tick at its end. */
  async tick(name: string | RegExp): Promise<void> {
    const how = typeof name === "string" ? { name, exact: true } : { name };
    const box = this.page.getByRole("checkbox", how).filter({ visible: true }).last();
    await this.tap(box);
  }
  async type(field: string | RegExp, words: string): Promise<void> {
    // Letter by letter, as people do: a page may ask about half of an address.
    const box = this.page.getByLabel(field, { exact: true }).filter({ visible: true }).last();
    await box.fill("");
    // A field that marks its text when somebody taps it does so a moment later in a browser. The mark would take the first letter with it.
    await this.page.waitForTimeout(30);
    await box.pressSequentially(words);
  }
  async tab(
    name: "Today" | "Shop" | "Orders" | "Shelf" | "Search" | "Roast" | "Coffees" | "Numbers",
  ): Promise<void> {
    await this.page.getByRole("tab", { name, exact: true }).click();
  }
  /** Chooses a card in the sheet that stands in for the one of Stripe. */
  async card(number?: string): Promise<void> {
    const sheet = this.page.getByLabel("Pay with", { exact: true }).last();
    if (!number) return this.press(this.by("Apple Pay", "Google Pay"), sheet);
    await this.press("Add a card", sheet);
    await this.type("Number", number);
    await this.press("Save card");
  }

  /**
   * Says that this screen of the design is there. It fits the smallest phone, and nobody with a screen reader finds a barrier (axe, WCAG
   * 2.2 AA). That a page moves with the keys of a keyboard is the work of a phone, not of this browser. And what is hidden from a screen
   * reader on a phone cannot be reached there at all, while the Tab key of a browser still finds it.
   */
  async see(...ids: readonly Id[]): Promise<void> {
    for (const id of ids) note(this.list, id);
    await this.isSound(ids);
  }
  /** Somebody turns the tablet so that it stands, looks at it, and lays it down again. */
  async seeUpright(id: Id): Promise<void> {
    const { width = 0, height = 0 } = this.page.viewportSize() ?? {};
    if (!this.isTablet) return;
    if (!this.isUpright) await this.page.setViewportSize({ width: height, height: width });
    await this.see(id);
    await this.page.setViewportSize({ width, height });
  }
  async isSound(ids: readonly Id[] = []): Promise<void> {
    await hasWords(this.page);
    if (process.env.E2E_SHOTS)
      await picture(
        this.page,
        `${process.env.E2E_SHOTS}/${ids[0] ?? this.address.replace(/[^\w-]+/g, "_").slice(0, 60)}-${this.os}`,
      );
    const isMap =
      ids.some((id) => (MAPS as readonly string[]).includes(id)) ||
      new URL(this.page.url()).pathname === "/map";
    await isReadable(this.page);
    await isSound(this.page, [
      "scrollable-region-focusable",
      "aria-hidden-focus",
      // Under a line that rings, the buttons of the page are still there, and partly covered.
      ...(isMap || (await this.page.getByRole("alert").count()) > 0 ? ["target-size"] : []),
    ]);
  }
}
export const codeIn = (mail: SentMail): string => mail.subject.replace(/\D/g, "");

interface World<Id extends string> {
  readonly given: Given;
  readonly phone: Phone<Id>;
  readonly fresh: undefined;
  /** Somebody opens the app for the first time. */
  readonly isNew: boolean;
  /** What the phone is set to. */
  readonly look: "light" | "dark";
  readonly text: number;
}
/** `kept`: what lies on the device of somebody who has been here before. */
const testOf = <Id extends string>(
  what: "app" | "roasters",
  list: "app screens" | "roaster screens",
  kept: Readonly<Record<string, unknown>>,
) =>
  base.extend<World<Id>, { stand: Stand; os: Os }>({
    os: ["ios", { option: true, scope: "worker" }],
    isNew: [false, { option: true }],
    look: [process.env.E2E_LOOK === "dark" ? "dark" : "light", { option: true }],
    text: [Number(process.env.E2E_TEXT ?? 1), { option: true }],
    stand: [
      // biome-ignore lint/correctness/noEmptyPattern: Playwright reads the names of what a fixture needs
      async ({}, use, info) => {
        const stand = await openStand(info.parallelIndex, what);
        await use(stand);
        const { calls } = (await fetch(`${stand.api}/test/used`).then((r) => r.json())) as {
          calls: { readonly all: string[]; readonly used: string[] };
        };
        note("all calls", ...calls.all);
        note("calls", ...calls.used);
        await stand.close();
      },
      { scope: "worker", timeout: 90_000 },
    ],
    baseURL: async ({ stand }, use) => use(stand.url),
    given: async ({ stand, page }, use) =>
      use(
        new Given(
          stand.api,
          async () => undefined,
          () => quiet(page),
        ),
      ),
    phone: async ({ page, given, stand, os }, use) => use(new Phone<Id>(page, given, stand.url, os, list)),
    fresh: [
      async ({ stand, context, page, given, os, isNew, look, text }, use, info) => {
        const reset = await fetch(`${stand.api}/test/reset`, { method: "POST" });
        if (!reset.ok) throw new Error(`There is no fresh world: ${await reset.text()}`);
        const inTheApp: string[] = [];
        context.on("weberror", (e) => {
          if (!ONLY_ON_A_PHONE.test(e.error().message))
            inTheApp.push(`${e.page()?.url()}: ${e.error().message}`);
        });
        context.on("console", (m) => {
          if (m.type() === "error" && !/^Failed to load resource/.test(m.text())) inTheApp.push(m.text());
        });
        // A page asked for what its reader may not see, or for something that our server cannot read. Nobody reads that on the screen.
        const answers: Promise<unknown>[] = [];
        context.on("response", (r) => {
          if (r.status() < 400 || !r.url().includes("/v1/")) return;
          answers.push(
            r
              .text()
              .catch(() => "")
              .then((says) => {
                if (/"(not_yours|invalid_request)"/.test(says) && !says.includes('"why"'))
                  inTheApp.push(
                    `${r.request().method()} ${new URL(r.url()).pathname}: ${says.slice(0, 160)}`,
                  );
              }),
          );
        });
        await likeAPhone(page, given, { os, look, text: `${text}` }, isNew ? {} : kept);
        await use(undefined);
        // What reaches a customer leaves ten seconds after the tap (`itLeaves`).
        if (process.env.SAID) await page.clock.runFor(11_000).catch(() => undefined);
        await writeTheRest(context, stand.api, quiet);
        const problems = (await fetch(`${stand.api}/test/problems`).then((r) => r.json())) as string[];
        await Promise.all(answers);
        expect(problems, "nothing went wrong behind the pages").toEqual([]);
        if (info.annotations.some((a) => a.type === STOPS.type)) expect(inTheApp).not.toEqual([]);
        else expect(inTheApp, "nothing went wrong in the app").toEqual([]);
        if (info.status === "passed") note("situations", ...info.tags.map((t) => t.slice(2)));
      },
      { auto: true },
    ],
  });
/** Of a test in which a page of the app stops where it should not. */
export const STOPS = { type: "a page stops" };
export const test = testOf<ScreenId>("app", "app screens", BEEN_HERE);
/** The app for roasteries (apps/roasters). */
export const roastersTest = testOf<RoasterScreenId>("roasters", "roaster screens", {});
export { expect };
