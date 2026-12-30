import type { Browser } from "@playwright/test";
import {
  AT,
  byAnother,
  coffeeId,
  expect,
  type Given,
  type PhoneAtWork,
  shopTablet,
  sixOrders,
  test,
  workAs,
} from "../src/roasters";

// What a tablet does by itself (docs/FLOWS.md, situations 113, 114 and 125): it rings when somebody stands at the counter, and it turns dark when
// nobody needs it. It is Wednesday, April 21, 2027, 10:14 in the morning.

const DANA = { email: "dana@example.com", name: "Dana Kim" };
const OWEN = { email: "owen@example.com", name: "Owen Lund" };
const SAM = { email: "sam@example.com", name: "Sam Ortiz" };

const rings = (phone: PhoneAtWork) =>
  phone.page.evaluate(() => ((window as unknown as { rings?: string[] }).rings ?? []).length);
/** Time goes by in the shop. The tablet asks every ten seconds. */
const wait = (phone: PhoneAtWork, seconds: number) => phone.page.clock.runFor(seconds * 1000);

async function morning(phone: PhoneAtWork, given: Given) {
  const n = await sixOrders(given);
  for (const name of ["Dana", "Owen", "Sam"]) await given.until(n[name] ?? "", "ready");
  await phone.clock({ to: AT.counter });
  return n;
}
/** Somebody stands at the counter and presses it on their own phone. */
const arrives = (
  phone: PhoneAtWork,
  browser: Browser,
  given: Given,
  who: typeof DANA,
  number: string | undefined,
  what: "counter" | "not_found" = "counter",
) => byAnother(phone, browser, given, who, `POST /shop/orders/${number}/here`, { what });

test("somebody is at the counter: the whole screen, four sounds, and one tap", {
  tag: ["@s113", "@s114"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A phone rings with a notice.");
  const n = await morning(phone, given);
  await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
  await expect(phone.text("On the shelf, A to Z")).toBeVisible();
  await arrives(phone, browser, given, DANA, n.Dana);
  await wait(phone, 11);
  const page = phone.page.getByRole("alertdialog", { name: "Dana K. is at the counter" });
  await expect(page).toBeVisible();
  expect(await rings(phone)).toBe(1);
  await phone.see("9.3");
  await wait(phone, 16);
  expect(await rings(phone)).toBe(2);
  await wait(phone, 60);
  expect(await rings(phone)).toBe(4);
  await phone.press("Hand over");
  await expect(page).toBeHidden();
  await expect(phone.text("Dana has the coffee.")).toBeVisible();

  // Nobody finds a bag: it rings once more, although somebody has tapped before.
  await arrives(phone, browser, given, OWEN, n.Owen);
  await wait(phone, 11);
  await phone.press("One minute");
  await expect(phone.page.getByRole("alertdialog")).toBeHidden();
  await phone.open("/orders");
  await arrives(phone, browser, given, OWEN, n.Owen, "not_found");
  await wait(phone, 11);
  await expect(phone.text("Still here, and nobody finds the bag")).toBeVisible();
  await phone.press("Look for it");
  await expect(phone.title(/^Owen is here, and nobody can find the bags/)).toBeVisible();
});

test("three at once", { tag: ["@s113"] }, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A phone rings with a notice.");
  const n = await morning(phone, given);
  await shopTablet(phone, browser, given, { place: "counter", path: "/" });
  await arrives(phone, browser, given, DANA, n.Dana);
  await arrives(phone, browser, given, OWEN, n.Owen);
  await arrives(phone, browser, given, SAM, n.Sam);
  await wait(phone, 11);
  await expect(phone.page.getByRole("alertdialog", { name: "3 people are at the counter" })).toBeVisible();
  await phone.see("12.5");
  await phone.press("Hand over");
  await expect(phone.page.getByRole("alertdialog", { name: "2 people are at the counter" })).toBeVisible();
  await phone.press("One minute");
  await expect(phone.page.getByRole("alertdialog")).toBeHidden();
});

test("whoever weighs goes on, and one line says who waits", { tag: ["@s113"] }, async ({
  phone,
  given,
  browser,
}) => {
  const n = await morning(phone, given);
  if (phone.isTablet) await shopTablet(phone, browser, given, { place: "roaster", path: "/roast-log" });
  else await workAs(phone, "jamie", "/roast-log");
  await expect(phone.title("Roast log")).toBeVisible();
  await arrives(phone, browser, given, DANA, n.Dana);
  await wait(phone, 21);
  await expect(phone.page.getByRole("alert")).toContainText("Dana K. is at the counter");
  await phone.see("12.16");
  await phone.press("One minute");
  await expect(phone.page.getByRole("alert")).toBeHidden();
  await expect(phone.title("Roast log")).toBeVisible();
  const { here } = await byAnother<{ here: { seen: boolean } | null }>(
    phone,
    browser,
    given,
    DANA,
    `GET /shop/orders/${n.Dana}/here`,
  );
  expect(here).not.toBeNull();
});

test("nobody touches it, so it turns dark, and still says what is next", { tag: ["@s125"] }, async ({
  phone,
  given,
  browser,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  const guji = await coffeeId(phone, browser, given, "Guji");
  if (phone.isTablet) await shopTablet(phone, browser, given, { place: "roaster", path: "/roast" });
  else await workAs(phone, "jamie", "/roast");
  await expect(phone.text("batches done")).toBeVisible();
  await phone.open(`/weigh?on=2027-04-20&coffee=${guji}&batch=1`);
  await phone.press("It is weighed");
  await expect(phone.isTablet ? phone.text(/is in the roaster/) : phone.title("Roast")).toBeVisible();
  await phone.open("/roast");
  await expect(phone.text("batches done")).toBeVisible();
  await wait(phone, 125);
  const dark = phone.page.getByRole("dialog", { name: "The screen is dark" });
  await expect(dark).toContainText("Rwanda Nyamasheke");
  await expect(dark).toContainText("weigh it next");
  await phone.see("12.18");
  // The first touch only wakes it up.
  await dark.click();
  await expect(dark).toBeHidden();
  await expect(phone.text("batches done")).toBeVisible();

  if (!phone.isTablet) return;
  await phone.clock({ to: AT.counter });
  await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
  await wait(phone, 125);
  await expect(dark).toContainText(/^10:1\d/);
  await phone.see("12.6");
});
