import {
  byAnother,
  expect,
  type Given,
  makeAccountant,
  shopTablet,
  TEAM,
  test,
  workAs,
} from "../src/roasters";
import { GUJI, RWANDA } from "../src/shop";

// What came in, and what is left of it, with the app for roasteries (docs/FLOWS.md, situations 81, 82, 85 and 130). Blue Door has told us
// everything since January 2026. It is Thursday, April 15, 2027.

/** Two orders of one week, handed over and paid out: on Wednesday, April 28, the money leaves. */
async function aPayout(given: Given) {
  const first = await given.order({ email: "dana@example.com", name: "Dana Kim", lines: [{ coffee: GUJI }] });
  const own = await given.ask<{ number: string }>("order", {
    email: "priya@example.com",
    name: "Priya Shah",
    own: true,
    lines: [{ coffee: RWANDA }],
  });
  await given.until(first.number, "handed_over");
  await given.until(own.number, "handed_over");
  await given.clock({ to: "2027-04-28T11:05:00Z" });
}

test("the week so far, the Monday review, and one thing to do about it", { tag: ["@s81", "@s130"] }, async ({
  phone,
  given,
}) => {
  await given.ask("business");
  await workAs(phone, "ana", "/numbers");
  await expect(phone.text("Sold since Monday")).toBeVisible();
  await phone.see("6.1");
  if (phone.isUpright) await phone.see("12.14");
  await phone.open("/week");
  await expect(phone.title(/^You kept/)).toBeVisible();
  await phone.see("6.2");
  await phone.press(/Order Guji by/);
  await expect(phone.page.getByRole("dialog", { name: "For this week" })).toBeVisible();
  await phone.see("6.3");
  await phone.open("/sales");
  await expect(phone.text("By coffee")).toBeVisible();
  await phone.see("6.4");
  await phone.pick("Month");
  await phone.pick("Year");
  await phone.open("/bags");
  await expect(phone.text(/a week pay for the shop\./)).toBeVisible();
  await phone.see("6.5");
});

test("a shop with many coffees sees what each of them leaves, also the one that leaves the least", {
  tag: ["@s130"],
}, async ({ phone, given }) => {
  await given.ask("business");
  // Eleven coffees, and each leaves a little less than the one before it.
  await phone.page.route(/\/numbers\/bags/, async (route) => {
    const answer = await route.fetch();
    const page = await answer.json();
    const [one] = page.coffees;
    await route.fulfill({
      response: answer,
      json: {
        ...page,
        coffees: Array.from({ length: 11 }, (_, i) => ({
          ...one,
          id: i === 0 ? one.id : `00000000-0000-4000-8000-0000000000${10 + i}`,
          word: `Coffee ${i + 1}`,
          ways: one.ways.map((way: object) => ({ ...way, left: 1100 - i * 100 })),
        })),
      },
    });
  });
  await workAs(phone, "ana", "/bags");
  await expect(phone.text(/a week pay for the shop\./)).toBeVisible();
  for (const name of ["Coffee 1", "Coffee 8", "Coffee 9", "Coffee 11"])
    await expect(phone.text(name)).toBeVisible();
  await expect(phone.text("$1.00")).toBeVisible();
  await phone.isSound();
});

test("whoever does the taxes sees every number, no customer, and no button that is not for them", {
  tag: ["@s90"],
}, async ({ phone, given }) => {
  await given.ask("business");
  await makeAccountant(given);
  await workAs(phone, "mia");
  await expect(phone.text("Sold since Monday")).toBeVisible();
  await expect(phone.page.getByRole("tab", { name: /^(Today|Orders|Roast|Coffees)/ })).toHaveCount(0);
  await expect(phone.page.getByText("Photo of a receipt")).toHaveCount(0);
  await phone.isSound();
  for (const at of ["/sales", "/bags", "/week", "/ahead", "/costs", "/payouts", "/shop"]) {
    await phone.look(at);
    await expect(phone.page.getByText("This is not here anymore.")).toHaveCount(0);
  }
  // What a coffee costs is for whoever leads the shop, so its line here is a number and no button.
  await phone.open("/sales");
  await expect(phone.text("By coffee")).toBeVisible();
  await expect(phone.button(/^Guji Hambela/)).toHaveCount(0);
  await phone.open("/week");
  await phone.press(/Order Guji by/);
  await expect(phone.sheet("For this week")).toBeVisible();
  await expect(phone.sheet("For this week").getByRole("button")).toHaveCount(1);
});

test("before the first week there are no numbers, and how to begin", { tag: ["@s130"] }, async ({
  phone,
  given,
}) => {
  const ben = { email: "ben@halstedcoffee.example", name: "Ben Halsted" };
  await given.ask("almostOpen", { listing: "halsted-street-coffee", ...ben });
  await phone.page.context().clearCookies();
  await phone.signIn(ben);
  await phone.open("/numbers");
  await expect(phone.title("What did you keep last week?")).toBeVisible();
  await phone.see("6.13");
});

test("one number is missing, and it is typed on the way", { tag: ["@s130"] }, async ({ phone, given }) => {
  await given.ask("business");
  await phone.clock({ to: "2027-04-26T14:05:00Z" });
  await workAs(phone, "ana", "/missing");
  await expect(phone.title(/^What did/)).toBeVisible();
  for (const key of ["1", "4", "6", "2"]) await phone.press(key);
  await expect(phone.text("$1,462")).toBeVisible();
  await phone.see("6.6");
  await phone.press("Save");
  await expect(phone.text(/^Thank you\.|Then press once more/)).toBeVisible();
});

test("the store of the shop does not let us in anymore: since when, and where to connect it again", {
  tag: ["@s112"],
}, async ({ phone, given, browser }) => {
  const by = <T>(what: Parameters<typeof byAnother>[4], data?: object) =>
    byAnother<T>(phone, browser, given, TEAM.ana, what, data);
  const numbers = "/roaster/blue-door/numbers";
  await given.ask("theirOrders", {
    orders: [{ id: "#1", on: "2027-04-06", lines: [["House Espresso - 12 oz", 2, 3600]] }],
  });
  await by(`POST ${numbers}/connections/shopify`, {
    store: "Blue-Door",
    id: "blue-app",
    secret: "shpss_blue",
    places: ["website"],
    people: false,
  });
  await given.clock({ minutes: 2 });
  const { connected } = await by<{ connected: { waits: { fileId: string }[] }[] }>(`GET ${numbers}/sources`);
  await by(`POST ${numbers}/files/${connected[0]?.waits[0]?.fileId}/bring`, { names: {}, people: false });
  await given.ask("theirOrders", { now: "out" });
  await phone.clock({ days: 1 });
  await workAs(phone, "ana", "/numbers");
  await expect(phone.text("Shopify does not let us in anymore.")).toBeVisible();
  await expect(phone.text(/^Counter and website as of Thu,\sApr\s15,\s/)).toBeVisible();
  // Its sales are missing, so nobody reads that this week is worse than the last one.
  await expect(phone.text(/than last \w+ at this time$/)).toHaveCount(0);
  await expect(phone.button("Connect it once more")).toBeVisible();
  await phone.isSound();
});

test("a receipt from the camera, and what the month cost", { tag: ["@s130"] }, async ({ phone, given }) => {
  await given.ask("business");
  await workAs(phone, "ana", "/receipt");
  await expect(phone.text("Put the whole receipt in the picture.")).toBeVisible();
  await phone.see("6.7");
  await phone.press("Take the picture");
  await expect(phone.title(/^Is that right\?|^We could not read it\./)).toBeVisible({ timeout: 20_000 });
  await phone.see("6.8");
  await phone.open("/costs");
  await expect(phone.title("Costs in April")).toBeVisible();
  await expect(phone.text(/^Usual by the 15th: /)).toBeVisible();
  await phone.see("6.9");
});

test("payouts, one of them to the cent, and whether the money will be enough", { tag: ["@s130"] }, async ({
  phone,
  given,
}) => {
  await given.ask("business");
  await workAs(phone, "ana", "/ahead");
  await expect(phone.title(/^Lowest on/)).toBeVisible();
  await phone.see("6.12");
  await aPayout(given);
  await phone.open("/payouts");
  await expect(phone.title("Payouts")).toBeVisible();
  await expect(phone.text("Tax form and the whole year")).toBeVisible();
  await phone.see("6.10");
  if (!phone.isTablet || phone.isUpright) await phone.press("Order by order");
  await expect(phone.text("To your bank")).toBeVisible();
  await expect(phone.text("Dana K.")).toBeVisible();
  await phone.see("6.11");
});

test("staff and the shop’s own tablet see no numbers", async ({ phone, given, browser }) => {
  await shopTablet(phone, browser, given, { place: "counter", path: "/" });
  await expect(phone.page.getByRole("tab", { name: "Numbers" })).toHaveCount(0);
  await workAs(phone, "jamie", "/numbers");
  await expect(phone.text("Sold since Monday")).toHaveCount(0);
  const { places } = await byAnother<{ places: unknown[] }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "GET /roaster/blue-door/numbers/so-far",
  );
  expect(places.length).toBeGreaterThan(0);
});

test("a barista reads the Monday review that the owner shows, and nothing behind it", async ({
  phone,
  given,
  browser,
}) => {
  await given.ask("business");
  await phone.clock({ to: "2027-04-19T11:00:00Z" });
  const shop = "/roaster/blue-door";
  const ana = <T>(what: Parameters<typeof byAnother>[4], data?: object) =>
    byAnother<T>(phone, browser, given, TEAM.ana, what, data);
  await ana(`PUT ${shop}/numbers/typed-week/2027-04-12`, {
    places: { counter: 150_000, website: 90_000, wholesale: 80_000 },
    sure: true,
  });
  const { people } = await ana<{ people: { id: string; name: string }[] }>(`GET ${shop}/team`);
  const jamie = people.find((p) => p.name === "Jamie Ruiz");
  await workAs(phone, "jamie", "/shop");
  await expect(phone.button("The Monday review")).toHaveCount(0);
  await ana(`PATCH ${shop}/team/${jamie?.id}`, { seesReview: true });
  // Seven o'clock in Chicago: the review is written.
  await phone.clock({ to: "2027-04-19T12:05:00Z" });
  await phone.open("/shop");
  await phone.press("The Monday review");
  await expect(phone.text(/^You kept \$/)).toBeVisible();
  await expect(phone.text("As it stood today.")).toBeVisible();
  await phone.isSound();
  await expect(phone.button(/^Order |^Ask |^Sales tax/)).toHaveCount(0);
  await expect(phone.page.getByRole("tab", { name: "Numbers" })).toHaveCount(0);
});
