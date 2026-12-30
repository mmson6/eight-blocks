import { AT, coffeeId, expect, shopTablet, sixOrders, test } from "../src/roasters";

// Beside the roaster and at the packing table with the app for roasteries (docs/FLOWS.md, situations 124, 128 and 130). It is Tuesday, April 20,
// 2027, and Blue Door roasts Guji and Rwanda for four people.

const ON = "2027-04-20";
const _NEXT = "2027-04-22";

test("batch after batch: green in, roasted out, and one that lost too much", { tag: ["@s130"] }, async ({
  phone,
  given,
  browser,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  const guji = await coffeeId(phone, browser, given, "Guji");
  const _rwanda = await coffeeId(phone, browser, given, "Rwanda");
  await shopTablet(phone, browser, given, { place: "roaster", path: "/roast" });
  await expect(phone.text("batches done")).toBeVisible();
  await phone.see("4.1");
  if (phone.isUpright) await phone.see("12.12");
  await phone.press(/^Ethiopia Guji Hambela/);
  await expect(phone.text("Who gets it")).toBeVisible();
  await phone.see("4.2");
  await phone.press("Weigh the green coffee");
  await expect(phone.text("Weigh green")).toBeVisible();
  await phone.press("It is weighed");
  await phone.open(`/weigh?on=${ON}&coffee=${guji}&batch=1`);
  try {
    await phone.press("4");
  } catch (e) {
    await phone.page.screenshot({ path: `/tmp/r/fail-${Date.now()}.png` });
    console.log(
      await phone.page.evaluate(() =>
        JSON.stringify(
          Object.keys(localStorage)
            .filter((k) => k.includes("taps"))
            .map((k) => localStorage.getItem(k)),
        ),
      ),
    );
    throw e;
  }
  for (const key of ["Point", "3", "8"]) await phone.press(key);
  await expect(phone.text("Lost 12.4%.")).toBeVisible();
  await phone.see("4.4");
});
