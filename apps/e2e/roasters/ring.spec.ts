import type { Browser } from "@playwright/test";
import { only } from "../src/lists";
import {
  AT,
  byAnother,
  coffeeId,
  expect,
  type Given,
  type PhoneAtWork,
  shopTablet,
  sixOrders,
  TEAM,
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
  await phone.wait(11);
  const page = phone.page.getByRole("alertdialog", { name: "Dana K. is at the counter" });
  await expect(page).toBeVisible();
  expect(await rings(phone)).toBe(1);
  await phone.see("9.3");
  await phone.wait(16);
  expect(await rings(phone)).toBe(2);
  await phone.wait(60);
  expect(await rings(phone)).toBe(4);
  await phone.press("Hand over");
  await expect(page).toBeHidden();
  await expect(phone.text("Dana has the coffee.")).toBeVisible();

  // Nobody finds a bag: it rings once more, although somebody has tapped before.
  await arrives(phone, browser, given, OWEN, n.Owen);
  await phone.wait(11);
  await phone.press("One minute");
  await expect(phone.page.getByRole("alertdialog")).toBeHidden();
  await phone.open("/orders");
  await arrives(phone, browser, given, OWEN, n.Owen, "not_found");
  await phone.wait(11);
  await expect(phone.text("Still here, and nobody finds the bag")).toBeVisible();
  await phone.press("Look for it");
  await expect(phone.title(/^Owen is here, and nobody can find the bags/)).toBeVisible();
});

test("somebody has just bought a ready bag, and stands there already", {
  annotation: only("Nobody looks under D for a bag without a name."),
  tag: ["@s113", "@s119"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A phone rings with a notice.");
  await phone.clock({ to: "2027-04-15T15:09:00Z" });
  const { number } = await given.order({ ...DANA, lines: [{ coffee: "blue-door/honduras-marcala" }] });
  await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
  await arrives(phone, browser, given, DANA, number);
  await phone.wait(11);
  // Nobody has put a name on it yet, so nobody finds it under D.
  await expect(phone.text("Paid. Look with the bags that anybody can buy.")).toBeVisible();
  await phone.isSound();
  await phone.press("Hand over");
  await expect(phone.text("Dana has the coffee.")).toBeVisible();
});

test("three at once", { tag: ["@s113"] }, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A phone rings with a notice.");
  const n = await morning(phone, given);
  await shopTablet(phone, browser, given, { place: "counter", path: "/" });
  await arrives(phone, browser, given, DANA, n.Dana);
  await arrives(phone, browser, given, OWEN, n.Owen);
  await arrives(phone, browser, given, SAM, n.Sam);
  await phone.wait(11);
  await expect(phone.page.getByRole("alertdialog", { name: "3 people are at the counter" })).toBeVisible();
  await phone.see("12.5");
  await phone.press("Hand over");
  await expect(phone.page.getByRole("alertdialog", { name: "2 people are at the counter" })).toBeVisible();
  await phone.press("One minute");
  await expect(phone.page.getByRole("alertdialog")).toBeHidden();
});

test("one person with two bags: one tap for both, and both can be taken back", { tag: ["@s113"] }, async ({
  phone,
  given,
  browser,
}) => {
  test.skip(!phone.isTablet, "A phone rings with a notice.");
  const n = await morning(phone, given);
  const two = await given.order({ ...OWEN, lines: [{ coffee: "blue-door/rwanda-nyamasheke" }] });
  await given.until(two.number, "ready");
  await phone.clock({ to: AT.counter });
  const both = async () => {
    const at = (number = "") =>
      byAnother<{ state: { is: string } }>(
        phone,
        browser,
        given,
        TEAM.mia,
        `GET /roaster/blue-door/orders/${number}`,
      );
    return [(await at(n.Owen)).state.is, (await at(two.number)).state.is];
  };
  await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
  await arrives(phone, browser, given, OWEN, n.Owen);
  await phone.wait(11);
  await phone.press("Hand over");
  await expect(phone.text("Owen has the coffee.")).toBeVisible();
  expect(await both()).toEqual(["with_them", "with_them"]);
  // Nothing of it is on the shelf anymore, and still it is known who got what.
  await phone.wait(11);
  await expect(phone.text("Owen has the coffee.")).toBeVisible();
  await phone.press(/^Undo, \d/);
  await expect(phone.text("Owen’s bags are on the shelf again.")).toBeVisible();
  await expect(phone.title("Owen has two orders.")).toBeVisible();
  expect(await both()).toEqual(["ready", "ready"]);

  // The same beside somebody else: then no page follows, and the line below has the button.
  await phone.open("/orders");
  await arrives(phone, browser, given, OWEN, n.Owen);
  await arrives(phone, browser, given, DANA, n.Dana);
  await phone.wait(11);
  const page = phone.page.getByRole("alertdialog", { name: "2 people are at the counter" });
  await expect(page).toBeVisible();
  await expect(page.getByText("3 bags: Guji Hambela, 2 × Rwanda Nyamasheke")).toBeVisible();
  const button = phone.page.getByRole("button", { name: "Hand over" });
  await phone.press("Hand over", page.locator("div", { hasText: "Owen" }).filter({ has: button }).last());
  await expect(phone.text("Owen has the coffee.")).toBeVisible();
  expect(await both()).toEqual(["with_them", "with_them"]);
  await phone.press("Undo");
  await expect.poll(both).toEqual(["ready", "ready"]);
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
  await phone.wait(21);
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

test("a tablet stands at its place, and goes back there ten minutes after the last touch", {
  annotation: only("Ten minutes after the last touch a tablet is back at its place, and nothing is lost."),
  tag: ["@s125"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A phone goes nowhere by itself.");
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  // Beside the roaster it begins with the roast, and not with the first page.
  await shopTablet(phone, browser, given, { place: "roaster" });
  await expect(phone.text("batches done")).toBeVisible();
  const guji = await coffeeId(phone, browser, given, "Guji");
  await phone.press("It is weighed");
  await phone.open(`/weigh?on=2027-04-20&coffee=${guji}&batch=1`);
  for (const key of ["4", "Point", "1"]) await phone.press(key);
  await phone.wait(2);
  await phone.open("/coffees");
  await phone.wait(300);
  await phone.page.getByRole("dialog", { name: "The screen is dark" }).click();
  await expect(phone.page.getByRole("tab", { name: "Coffees" })).toHaveAttribute("aria-selected", "true");
  await phone.wait(640);
  await phone.page.getByRole("dialog", { name: "The screen is dark" }).click();
  await expect(phone.page.getByRole("tab", { name: "Roast" })).toHaveAttribute("aria-selected", "true");
  // Somebody looked under the bell and went away. Everything new would count as read for as long as that hangs there.
  await phone.press(/^What happened/);
  const list = phone.page.getByRole("dialog", { name: "What happened" });
  await expect(list).toBeVisible();
  await phone.wait(640);
  await phone.page.getByRole("dialog", { name: "The screen is dark" }).click();
  await expect(list).toBeHidden();
  // What was begun is not lost, and the first page leads back to it.
  await phone.page.getByRole("tab", { name: "Today" }).click();
  await phone.press(/^Go on where you were/);
  await expect(phone.text("4.1").first()).toBeVisible();
});

test("the counter shows by itself what is due: first the bags for the shelf, then the count", {
  annotation: only("The shelf and the count open by themselves."),
  tag: ["@s115", "@s122"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A phone goes nowhere by itself.");
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "roasted");
  await phone.clock({ to: AT.morning });
  await shopTablet(phone, browser, given, { place: "counter" });
  await expect(phone.title(/^Put the bags for \d people on the shelf\.$/)).toBeVisible();
  await phone.press("All of them are here");
  await phone.press(/^Tell \d people it is ready$/);
  await phone.wait(30);
  await phone.page.getByRole("tab", { name: "Orders" }).click();
  await expect(phone.text("On the shelf, A to Z")).toBeVisible();
  // Nine minutes before three.
  await phone.clock({ to: "2027-04-21T19:51:00Z" });
  await phone.open("/orders");
  await phone.wait(100);
  await expect(phone.title(/^\d bags for \d people\.$/)).toBeVisible();
});

test("a keyboard in front of the tablet presses the large keys", {
  annotation: only("A real keyboard types the code."),
  tag: ["@s125"],
}, async ({ phone, given }) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await phone.page.addInitScript(() => Object.assign(window, { howItIs: { hasKeyboard: true } }));
  await workAs(phone, "jamie", "/code");
  const says = (words: string) => phone.page.getByLabel(words);
  await expect(says("0 of 4 numbers typed")).toBeVisible();
  await phone.page.keyboard.type("40");
  await expect(says("2 of 4 numbers typed")).toBeVisible();
  await phone.page.keyboard.press("Backspace");
  await expect(says("1 of 4 numbers typed")).toBeVisible();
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
  await phone.wait(125);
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
  await phone.wait(125);
  await expect(dark).toContainText(/^10:1\d/);
  await phone.see("12.6");
});
