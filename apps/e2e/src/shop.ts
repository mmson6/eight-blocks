import { expect, type Given, type Page } from "./test";

/** The people of the shops in the designs. */
export const TEAM = {
  ana: { email: "ana@bluedoorroasters.example", name: "Ana Reyes" },
  mia: { email: "mia@bluedoorroasters.example", name: "Mia Okafor" },
  jamie: { email: "jamie@bluedoorroasters.example", name: "Jamie Ruiz" },
  theo: { email: "theo@cedarandsons.example", name: "Theo Cedar" },
} as const;

export const DOOR = "/roaster/blue-door";
export const CEDAR = "/roaster/cedar-and-sons";
export const GUJI = "blue-door/ethiopia-guji-hambela";
export const RWANDA = "blue-door/rwanda-nyamasheke";
export const PINK = "cedar-and-sons/colombia-pink-bourbon";

export const title = (page: Page) => page.getByRole("heading", { level: 1 });
/** The address of a page of ours in an email. */
export const linkIn = (html: string, page: string): string =>
  new RegExp(`https?://[^"]*?(/${page}/[^"]+)"`).exec(html)?.[1]?.replaceAll("&amp;", "&") ??
  `no link to ${page}`;
export const press = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, ...(typeof name === "string" ? { exact: true } : {}) }).click();
export const open = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name, ...(typeof name === "string" ? { exact: true } : {}) }).click();

/** This page of the shop, as this person of its team. */
export async function workAs(
  page: Page,
  given: Given,
  url: string,
  who: keyof typeof TEAM,
  path = "",
): Promise<void> {
  await page.context().clearCookies();
  await given.signedIn(page.context(), url, TEAM[who]);
  await page.goto(`${who === "theo" ? CEDAR : DOOR}${path}`);
  await expect(title(page)).toBeVisible();
}

/** The printer is not part of a browser under test. This says how often it was asked. */
export async function countPrints(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const w = window as unknown as { prints: number };
    w.prints = 0;
    window.print = () => {
      w.prints += 1;
    };
  });
  return () => page.evaluate(() => (window as unknown as { prints: number }).prints);
}
