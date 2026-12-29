import { AT, shopTablet, sixOrders, test, workAs } from "../src/roasters";

test("the first look", async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  await workAs(phone, "ana");
  await phone.see("2.1");
  await phone.clock({ to: AT.roast });
  await phone.open("/");
  await phone.see("2.1");
  for (const number of Object.values(n)) await given.until(number, "roasted");
  await phone.clock({ to: AT.morning });
  await phone.open("/");
  await phone.see("2.1");
  await phone.press("Put them on the shelf");
  await given.until(n.Elena ?? "", "ready");
  await given.until(n.Owen ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await phone.open("/");
  await phone.see("2.1");
  for (const name of ["Dana", "Dana Webb", "Priya", "Sam"]) await given.until(n[name] ?? "", "ready");
  await shopTablet(phone, browser, given, { place: "counter" });
  await phone.see("2.1");
  await phone.clock({ to: AT.monday });
  await phone.open("/");
  await phone.see("2.1");
});
