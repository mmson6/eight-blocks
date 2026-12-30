import { customerBeside } from "../src/beside";
import { AT, expect, type PhoneAtWork, shopTablet, test } from "../src/roasters";

// Both apps in one world: whatever the shop taps, the customer reads, and the other way round (docs/FLOWS.md, situations 65 and 113). Each
// page asks our server by itself, as it does on two real devices.

/** Both ask every few seconds. */
const SOON = { timeout: 20_000 };
/** Time goes by in the shop, and its app looks again. */
const wait = (shop: PhoneAtWork, seconds: number) => shop.page.clock.runFor(seconds * 1000);

test(
  "one bag from the order to the counter, on the phone of the customer and in the shop",
  {
    tag: ["@s65", "@s113"],
  },
  async ({ phone: shop, given, browser }, info) => {
    test.slow();
    const beside = await customerBeside(shop, browser, given, info.parallelIndex);
    const dana = beside.phone;
    const clock = async (o: { to?: string; minutes?: number }) => {
      await shop.clock(o);
      await dana.tellTime();
    };
    try {
      await shopTablet(shop, browser, given, { place: "all", path: "/orders?show=roast" });
      await expect(shop.button(/^Dana K\./)).toHaveCount(0);

      // She buys a bag. It is in the list of the shop, and nobody there has touched anything.
      await dana.signIn();
      await dana.open("/coffee/blue-door/ethiopia-guji-hambela");
      await dana.press(/^Add, /);
      await expect(dana.text("Added to your bag")).toBeVisible();
      await dana.open("/bag");
      await dana.press(dana.by("Pay with Apple Pay", "Pay with Google Pay"));
      await expect(dana.title("You are in the next roast.")).toBeVisible(SOON);
      const answer = await dana.page.request.get(`${dana.url}/v1/shop/orders`);
      const number = JSON.stringify(await answer.json()).match(/EB-\d+/)?.[0] ?? "";
      await wait(shop, 60);
      await expect(shop.button(/^Dana K\./)).toBeVisible(SOON);

      // The roast. Her page says it at once. The message waits for ten minutes, because until then the shop can take it back.
      await clock({ to: AT.roast });
      await shop.open("/all-roasted?on=2027-04-20");
      await shop.press("Yes, all of it");
      await dana.open(`/order/${number}`);
      await expect(dana.text(/^Roasted at /)).toBeVisible();
      await expect(dana.text("Ready tomorrow")).toBeVisible();
      await clock({ minutes: 11 });
      await given.mail("dana@example.com", "just_roasted");

      // The next morning. The bag goes on the shelf, and at seven she reads that it is ready.
      await clock({ to: AT.morning });
      await shop.open("/shelf-ready");
      await shop.press("All of them are here");
      await shop.press(/^Tell (1 person|Dana)/);
      await clock({ to: AT.counter });
      await dana.open(`/order/${number}`);
      await expect(dana.text("Come by until 3:00 pm.")).toBeVisible();

      // She stands at the counter.
      await shop.open("/orders");
      await wait(shop, 11);
      await dana.press("I am here");
      await expect(dana.title("We told Blue Door.")).toBeVisible();
      await wait(shop, 11);
      await shop.press("One minute");
      await expect(dana.title("They saw it.")).toBeVisible(SOON);
      await shop.open(`/order/${number}`);
      await shop.press("Hand over");
      await expect(shop.text("Dana has the coffee.")).toBeVisible();
      await expect(dana.text("Enjoy it, Dana.")).toBeVisible(SOON);

      // It was the wrong name, and both take it back.
      await shop.press(/^Undo, \d+:\d\d left/);
      await expect(shop.text("Paid. Nothing to collect.")).toBeVisible();
      await dana.open("/shelf");
      await dana.open(`/order/${number}`);
      await expect(dana.text("Come by until 3:00 pm.")).toBeVisible();

      // Nobody has a hand free, so she says it herself.
      await dana.press("I am here");
      await dana.press("I have my coffee");
      await expect(dana.text("Enjoy it, Dana.")).toBeVisible(SOON);
      await shop.open("/orders?show=done");
      await expect(shop.button(/^Dana K\./)).toBeVisible(SOON);
      await expect(shop.text(/they said so/)).toBeVisible();
    } finally {
      await beside.close();
    }
  },
);
