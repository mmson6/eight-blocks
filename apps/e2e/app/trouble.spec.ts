import type { Phone } from "../src/app";
import { expect, STOPS, test } from "../src/app";
import { only } from "../src/lists";

// When something does not work (App 10.1 to 10.9).

const GUJI = "blue-door/ethiopia-guji-hambela";
/** The phone has no signal. The app itself is there. */
const noSignal = (phone: Phone, on: boolean) =>
  on ? phone.page.route("**/v1/**", (route) => route.abort()) : phone.page.unroute("**/v1/**");

test("at a counter in a basement the order still opens", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await phone.tellTime();
  await phone.open("/");
  await phone.open(`/order/${number}`);
  await expect(phone.text(/^Come by /)).toBeVisible();
  await phone.page.waitForTimeout(2500);

  await noSignal(phone, true);
  await phone.clock({ minutes: 20 });
  await phone.page.goto(`/order/${number}`);
  await expect(phone.text(/^No signal\. Showing what we saved/)).toBeVisible();
  await expect(phone.text(/^Come by /)).toBeVisible();
  await phone.see("10.1");
  // It cannot ring there. So the page says what always works, and the name is large enough to show it.
  await phone.press("I am here");
  await expect(phone.title("Say your name.")).toBeVisible();
  await expect(phone.text("Dana Kim")).toBeVisible();
});

test("the shop needs a signal, and comes back with it", async ({ phone }) => {
  await noSignal(phone, true);
  await phone.page.goto("/shop");
  await expect(phone.text("The shop needs a signal.")).toBeVisible({ timeout: 15_000 });
  await phone.see("10.2");
  await noSignal(phone, false);
  await phone.press("Try again");
  await expect(phone.text("Roasting tomorrow")).toBeVisible();
});

test("nothing is on the phone yet, and there is no signal: it says so, and goes on by itself", {
  annotation: only("the first start without a signal"),
}, async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await noSignal(phone, true);
  await phone.page.goto("/orders");
  await expect(phone.text("This needs a signal once.")).toBeVisible({ timeout: 15_000 });
  await phone.isSound();
  await noSignal(phone, false);
  await phone.wait(16);
  await expect(phone.text("This needs a signal once.")).toHaveCount(0);
  await expect(phone.text(/^Ready/)).toBeVisible();
});

test("the server is closed for a moment, or makes a mistake", async ({ phone, given }) => {
  await given.down(true);
  await phone.page.goto("/shop");
  await expect(phone.text("We are closed for a moment.")).toBeVisible({ timeout: 15_000 });
  await phone.see("10.3");
  await given.down(false);
  await phone.press("Try again");
  await expect(phone.text("Roasting tomorrow")).toBeVisible();

  await given.down(true, "broken");
  await phone.page.goto("/roasters");
  await expect(phone.text("This did not load.")).toBeVisible({ timeout: 15_000 });
  await phone.see("10.4");
  await given.down(false);
});

test("a page stops where it should not: all others go on, and it comes back", { annotation: STOPS }, async ({
  phone,
  given,
}) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  // An answer of ours that this version cannot read.
  const theirs = /\/orders\/EB-\d+$/;
  await phone.page.route(theirs, async (route) => {
    const answer = await route.fetch();
    await route.fulfill({ response: answer, json: { ...(await answer.json()), items: null } });
  });
  await phone.open(`/order/${number}`);
  await expect(phone.text("This did not load.")).toBeVisible();
  await phone.isSound();
  await phone.press("Go to the shop");
  await expect(phone.text("Roasting tomorrow")).toBeVisible();
  await phone.open(`/order/${number}`);
  await expect(phone.text("This did not load.")).toBeVisible();
  await phone.page.unroute(theirs);
  await phone.press("Try again");
  await expect(phone.text("Roasts Tuesday")).toBeVisible();
});

test("while it loads, quiet shapes stand where it will be", async ({ phone }) => {
  await phone.page.route("**/v1/shop/home**", async (route) => {
    await new Promise((done) => setTimeout(done, 3000));
    await route.continue();
  });
  await phone.page.goto("/shop");
  await expect(phone.page.getByLabel("Loading").first()).toBeVisible();
  await phone.see("10.6");
  await expect(phone.text("Roasting tomorrow")).toBeVisible();
});

test("this version is too old", async ({ phone }) => {
  await phone.page.goto("/update");
  await expect(phone.text("This version is too old to take orders.")).toBeVisible();
  await phone.see("10.5");
});

test("an address that is nowhere", { annotation: only("a link that leads to nothing in the app") }, async ({
  phone,
}) => {
  await phone.open("/something/else");
  await expect(phone.text("This is not here anymore.")).toBeVisible();
  await phone.open("/order/EB-9999");
  await expect(phone.text(/Sign in to see this|This is not here anymore/)).toBeVisible();
});

test("a sentence for everybody, and no new orders for a moment", {
  annotation: only("our sentence above every page of the app, and the switch that stops orders"),
}, async ({ phone, given }) => {
  const words = "USPS is two days late this week because of the snow.";
  const set = (key: string, to: object) => given.ask("change", { table: "switch", where: { key }, set: to });
  await set("banner", { enabled: true, value: words });
  await set("take_orders", { enabled: false });
  await phone.open("/shop");
  await expect(phone.text(words)).toBeVisible();
  await expect(phone.text(/^Closed for a moment: we take no new orders\./)).toBeVisible();
  await phone.open(`/coffee/${GUJI}`);
  await phone.press(/^Add, /);
  await phone.open("/checkout");
  await expect(phone.text("Closed for a moment.")).toBeVisible();
});
