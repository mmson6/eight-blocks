import { AT, coffeeId, expect, sixOrders, test, workAs } from "../src/roasters";

// Five in the morning, and a roastery with its lights down: the same pages in their dark look (roasters 11). Every `see` measures there, too, whether
// the words are strong enough to read.

test("the pages of the night", { tag: ["@s65", "@s66"] }, async ({ phone, given, browser }) => {
  await phone.page.emulateMedia({ colorScheme: "dark" });
  await given.ask("business");
  const n = await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana");
  await expect(phone.text(/batches/).first()).toBeVisible();
  await phone.see("11.1");
  await phone.open("/roast");
  await expect(phone.text("batches done")).toBeVisible();
  await phone.see("11.3");
  const guji = await coffeeId(phone, browser, given, "Guji");
  await phone.open(`/weigh?on=2027-04-20&coffee=${guji}&batch=1`);
  await expect(phone.text("Weigh green")).toBeVisible();
  await phone.see("11.4");
  await phone.open("/numbers");
  await expect(phone.text("Sold since Monday")).toBeVisible();
  await phone.see("11.5");
  for (const number of [n.Dana, n.Owen]) await given.until(number ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await phone.open("/orders");
  await expect(phone.text("On the shelf, A to Z")).toBeVisible();
  await phone.see("11.2");
});
