import { type BrowserContext, type Page, test } from "@playwright/test";
import { writeDown } from "../../stage/src/told";

// What every page, email and notice says in these tests, word for word, so that two versions of the code can be compared (scripts/said.mjs).

/** Waits until nothing that the page has asked for has been on its way for a moment. Three seconds at most. */
export type Quiet = (page: Page) => Promise<void>;

const here = (): string => {
  const { project, titlePath } = test.info();
  return [project.name, ...titlePath].join(" | ");
};
const looks = new Map<string, number>();

/** The words of a page once they stand still. Without a clock that runs: "9:58 left". */
async function wordsOf(page: Page, quiet: Quiet): Promise<string> {
  let before: string | null = null;
  for (let i = 0; i < 12; i++) {
    await quiet(page);
    const now = await page.locator("body").innerText();
    if (before !== null && now.replace(/\d+/g, "") === before.replace(/\d+/g, "")) return now;
    before = now;
    await page.waitForTimeout(250);
  }
  return before ?? "";
}
/** One look at a page: its words as they are drawn, and the names of what can be pressed. */
export async function writePage(page: Page, quiet: Quiet): Promise<void> {
  if (!process.env.SAID || page.isClosed() || page.url() === "about:blank") return;
  // A page of a shop asks again every 15 seconds, and when somebody comes back to it. Whether it has done so must not hang on the machine.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const says = await wordsOf(page, quiet);
  const key = here();
  const look = (looks.get(key) ?? 0) + 1;
  looks.set(key, look);
  const { pathname, search } = new URL(page.url());
  writeDown(key, look, {
    at: `${pathname}${search}`,
    title: await page.title(),
    says,
    names: await page.locator("body").ariaSnapshot(),
  });
}
/** What is open when the test is over, and everything that went out while it ran. */
export async function writeTheRest(context: BrowserContext, api: string, quiet: Quiet): Promise<void> {
  if (!process.env.SAID) return;
  for (const page of context.pages()) await writePage(page, quiet);
  writeDown(here(), "told", (await fetch(`${api}/test/told`).then((r) => r.json())) as object);
}
