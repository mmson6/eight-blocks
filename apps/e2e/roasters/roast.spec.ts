import { only } from "../src/lists";
import {
  AT,
  byAnother,
  coffeeId,
  expect,
  itLeaves,
  shopTablet,
  sixOrders,
  TEAM,
  test,
  workAs,
} from "../src/roasters";

// Beside the roaster and at the packing table with the app for roasteries (docs/FLOWS.md, situations 18, 64, 65, 69, 75, 85, 124, 128 and 131). It is Tuesday, April 20,
// 2027, and Blue Door roasts Guji and Rwanda for four people.

const ON = "2027-04-20";
const NEXT = "2027-04-22";

test("batch after batch: green in, roasted out, and one that lost too much", {
  tag: ["@s85", "@s131"],
}, async ({ phone, given, browser }) => {
  // A whole morning at the roaster, one batch after the other.
  test.slow();
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  const guji = await coffeeId(phone, browser, given, "Guji");
  const rwanda = await coffeeId(phone, browser, given, "Rwanda");
  await shopTablet(phone, browser, given, { place: "roaster", path: "/roast" });
  await expect(phone.text("batches done")).toBeVisible();
  await phone.see("4.1");
  await phone.seeUpright("12.12");
  // Rwanda comes first today, and after all it does not.
  await phone.press(/^Move .*Rwanda/);
  await phone.choose("Roast it next");
  await phone.press(/^Move .*Rwanda/);
  await expect(phone.page.getByRole("menuitem")).toHaveText(["One down"]);
  await phone.choose("One down");
  await phone.press(/^Ethiopia Guji Hambela/);
  await expect(phone.text("Who gets it")).toBeVisible();
  await phone.see("4.2");
  await phone.press("Weigh the green coffee");
  await expect(phone.text("Weigh green")).toBeVisible();
  await phone.press("It is weighed");
  await expect(phone.text(/is in the roaster/)).toBeVisible();
  await phone.open(`/weigh?on=${ON}&coffee=${guji}&batch=1`);
  for (const key of ["4", "Point", "3", "8"]) await phone.press(key);
  await expect(phone.text("Lost 12.4%.")).toBeVisible();
  await phone.see("4.4");
  await phone.press("Save it");
  await phone.open(`/roast-coffee/${ON}/${guji}`);
  await expect(phone.text("5.00 lb in, 4.38 lb out")).toBeVisible();

  // The other one: what is usual is known only after six batches, so the sheet comes for whoever opens it.
  await phone.open(`/lost?on=${ON}&coffee=${rwanda}&batch=1&green=5&out=3.9`);
  await expect(phone.title("Rwanda Nyamasheke lost 22.0%.")).toBeVisible();
  await phone.see("4.5");
  await phone.press(/^It got away from us/);
  await expect(phone.text(/is 12 oz short\./)).toBeVisible();
  await phone.see("4.18");
  await phone.press("Roast one more batch");
  await expect(phone.text("Weigh green")).toBeVisible();

  await workAs(phone, "mia", "/roast-log");
  await expect(phone.text(/Guji Hambela/)).toBeVisible();
  await phone.see("4.14");
  const { batches } = await byAnother<{ batches: { id: string; coffee: string }[] }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "GET /roaster/blue-door/numbers/batches",
  );
  await phone.open(`/batch/${batches[0]?.id}`);
  await expect(phone.text("lost.")).toBeVisible();
  await phone.see("4.20");
  // Nobody has a bag of it yet, so it leaves without a message to anybody (rule 17).
  const own = batches.find((b) => b.coffee.includes("Guji"));
  await phone.open(`/batch/${own?.id}`);
  await phone.press("Nobody gets this batch");
  await expect(phone.text(/^Guji Hambela is .* short\.$/)).toBeVisible();
  await phone.open(`/batch/${own?.id}`);
  await expect(phone.button("What is missing without it")).toBeVisible();
  await expect(phone.button("Take it off sale")).toHaveCount(0);
});

test("more for their own shelf, and a blend", { tag: ["@s65"] }, async ({ phone, given, browser }) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  const guji = await coffeeId(phone, browser, given, "Guji");
  const espresso = await coffeeId(phone, browser, given, "House Espresso");
  await workAs(phone, "ana", `/amounts?on=${ON}&coffee=${guji}`);
  await expect(phone.text("Ordered here")).toBeVisible();
  await phone.press("More for your shelf");
  await phone.press("More for your shelf");
  await expect(phone.text("4.5 lb roasted")).toBeVisible();
  await phone.type("Pounds for your website", "2.25");
  await phone.page.getByLabel("Pounds for your website").blur();
  await expect(phone.text("6.75 lb roasted")).toBeVisible();
  await phone.type("Pounds for your website", "0");
  await phone.page.getByLabel("Pounds for your website").blur();
  await expect(phone.text("4.5 lb roasted")).toBeVisible();
  await phone.see("4.3");
  await phone.press("Save");
  await phone.open(`/roast-coffee/${ON}/${guji}`);
  await expect(phone.text("Your shelf")).toBeVisible();
  // The plan hangs beside the roaster, and then an amount changes once more.
  await phone.open("/roast");
  await phone.press("Print the plan");
  await expect
    .poll(() => phone.page.evaluate(() => window.localStorage.getItem("printed")), {
      message: "It is kept that this device has printed the plan",
    })
    .not.toBeNull();
  await expect(phone.text(/^The plan has changed/)).toHaveCount(0);
  await phone.open(`/amounts?on=${ON}&coffee=${guji}`);
  await phone.press("More for your shelf");
  await phone.press("Save");
  await phone.open("/roast");
  await expect(phone.text(/^The plan has changed/)).toBeVisible();
  await phone.press("Print it again");
  await expect(phone.text(/^The plan has changed/)).toHaveCount(0);

  await byAnother(
    phone,
    browser,
    given,
    TEAM.ana,
    `PUT /roaster/blue-door/numbers/coffees/${espresso}/made-of`,
    {
      parts: [
        { lotId: null, name: "Brazil Cerrado", percent: 60 },
        { lotId: null, name: "Ethiopia Guji", percent: 40 },
      ],
    },
  );
  await phone.open(`/amounts?on=${ON}`);
  await phone.press("House Espresso");
  await phone.press("More for your website");
  await phone.press("Save");
  await phone.open(`/weigh?on=${ON}&coffee=${espresso}&batch=1`);
  await expect(phone.text(/Mixed before the roast/)).toBeVisible();
  await phone.see("4.17");
});

test("a blend that only one café gets is gray, and somebody roasts it all the same", {
  tag: ["@s65"],
}, async ({ phone, given, browser }) => {
  await given.ask("wholesale");
  const account = await given.ask<string>("accountOf", { company: "corner-table-cafe" });
  const rowId = await given.ask<string>("row", { coffee: "Corner Table Blend" });
  const typed = await byAnother<{ numbers: string[] }>(
    phone,
    browser,
    given,
    TEAM.ana,
    `POST /roaster/blue-door/wholesale/accounts/${account}/orders`,
    { lines: [{ rowId, bags: 2 }] },
  );
  await phone.clock({ to: AT.roast });
  await workAs(phone, "jamie", `/roast?on=${ON}`);
  await phone.press(/^Corner Table Blend/);
  await expect(phone.title("Corner Table Blend")).toBeVisible();
  await expect(phone.button("Change")).toHaveCount(0);
  await expect(phone.button("We cannot roast it")).toHaveCount(0);
  await expect(phone.button(/^Corner Table Cafe/)).toBeVisible();
  await phone.press(/^Weigh (batch 1|the green coffee)$/);
  await phone.press("It is weighed");
  await phone.open(`/roast?on=${ON}`);
  await phone.press(/^Corner Table Blend/);
  await expect(phone.text(/It is in the roaster/).first()).toBeVisible();
  expect(typed.numbers).toHaveLength(1);
});

test("after the last batch the question comes by itself, and the button waits for it", {
  annotation: only("The question comes once, and the button stays."),
  tag: ["@s65"],
}, async ({ phone, given }) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "jamie", "/roast");
  await expect(phone.text("batches done")).toBeVisible();
  for (const coffee of [/^Ethiopia Guji Hambela/, /^Rwanda Nyamasheke/]) {
    await expect(phone.title("What came out of the roaster?")).toHaveCount(0);
    if (!phone.isTablet) await phone.press(coffee);
    await phone.press(/^Just check it off/);
    if (!phone.isTablet && (await phone.title("Roast").count()) === 0) await phone.press("Back");
    await phone.page.waitForTimeout(700);
  }
  await expect(phone.title("What came out of the roaster?")).toBeVisible();
  await phone.press("Close");
  await expect(phone.title("What came out of the roaster?")).toHaveCount(0);
  await phone.press("Everything is roasted");
  await phone.press("Yes, all of it");
  await expect(phone.title(/^Roasted at/)).toBeVisible();
});

test("everything is roasted, and then the bags", { tag: ["@s65", "@s128"] }, async ({
  phone,
  given,
  browser,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "jamie", `/all-roasted?on=${ON}`);
  await expect(phone.title("What came out of the roaster?")).toBeVisible();
  await phone.see("4.6");
  await phone.press("Only some of it");
  await phone.tick(/^Rwanda/);
  await phone.press(/^Only Rwanda/);
  await expect(phone.text("And Guji Hambela?")).toBeVisible();
  await phone.see("4.19");

  await phone.open(`/all-roasted?on=${ON}`);
  // Elena has a bag in this roast, and one in that of Thursday. She hears of it once, on Thursday.
  await expect(phone.text(/^3 people hear about it in ten minutes/)).toBeVisible();
  await phone.press("Yes, all of it");
  await phone.open(`/roast?on=${ON}`);
  await expect(phone.title(/^Roasted at/)).toBeVisible();
  await phone.see("4.7");
  await phone.open(`/pack/${ON}`);
  await expect(phone.text("The rest is roasted on Thursday")).toBeVisible();
  await phone.tick(/^Elena R\./);
  await expect(phone.text("of 5 bags")).toBeVisible();
  await phone.see("4.8");
  await phone.seeUpright("12.13");
  // Mia stands beside, with another device. The tap is on its way for a moment.
  await expect
    .poll(async () => {
      const plan = await byAnother<{ bagsToPack: { name: string; packed: object | null }[] }>(
        phone,
        browser,
        given,
        TEAM.mia,
        `GET /roaster/blue-door/roasts/${ON}`,
      );
      return plan.bagsToPack.filter((b) => b.packed).map((b) => b.name);
    })
    .toEqual(["Elena R."]);
  // A tap on the name of a coffee ticks all its bags, and a second one takes back only what the first one has ticked.
  await phone.tick(/^Guji Hambela, all 4 bags are packed$/);
  await phone.tick(/^Rwanda Nyamasheke, the bag is packed$/);
  await expect(phone.text("Everything is packed.")).toBeVisible();
  await phone.isSound();
  await phone.tick(/^Guji Hambela, all 4 bags are packed$/);
  await expect(phone.text("1 of 4")).toBeVisible();
  await phone.tick(/^Rwanda Nyamasheke, the bag is packed$/);

  await phone.open(`/stickers?on=${ON}`);
  await expect(phone.title(/stickers/)).toBeVisible();
  await phone.see("4.9");
  await phone.tick(/^A sheet of labels/);
  await phone.press("Print 5 stickers");
  const printed = await phone.page.evaluate(
    () => (window as unknown as { printed?: { html: string }[] }).printed ?? [],
  );
  expect(printed.at(-1)?.html).toContain("Dana K.");
});

test("only some of it is roasted, and it was the wrong one", {
  annotation: only("A mistake is taken back before anybody hears of it."),
  tag: ["@s65"],
}, async ({ phone, given, browser }) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "jamie", `/all-roasted?on=${ON}`);
  await phone.press("Only some of it");
  await phone.tick(/^Rwanda/);
  await phone.press(/^Only Rwanda/);
  await phone.press("Rwanda Nyamasheke is roasted");
  // Owen has a bag of it, and one of the Guji. So nobody hears anything yet, and it can be taken back all the same.
  await expect(phone.text("Rwanda Nyamasheke is roasted.")).toBeVisible();
  await expect(phone.text("Nobody hears of it before the rest of their order is roasted.")).toBeVisible();
  await phone.isSound();
  await phone.press("Undo");
  await expect(phone.text("It is not roasted yet. Nobody has heard of it.")).toBeVisible();
  await expect(phone.text("Rwanda Nyamasheke is roasted.")).toBeHidden();
  const plan = await byAnother<{ coffees: { roasted: boolean }[] }>(
    phone,
    browser,
    given,
    TEAM.mia,
    `GET /roaster/blue-door/roasts/${ON}`,
  );
  expect(plan.coffees.some((c) => c.roasted)).toBe(false);
});

test("the next roast: earlier, on another day, or not at all", { tag: ["@s18", "@s64"] }, async ({
  phone,
  given,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana", `/roast?on=${NEXT}`);
  await expect(phone.text("bags so far")).toBeVisible();
  await phone.see("4.11");
  await phone.open("/roast-days");
  await expect(phone.text("Every Tuesday and Thursday")).toBeVisible();
  await phone.see("4.12");
  // Elena waits for Thursday's roast anyway, so Wednesday is nothing new for her. Friday is.
  await phone.open(`/move-roast?on=${ON}`);
  await phone.pick("The roaster broke down");
  await phone.tick("Move it to Wednesday, April 21");
  await expect(phone.button("Move it, and tell 3 people")).toBeVisible();
  await phone.tick("Move it to Friday, April 23");
  await expect(phone.button("Move it, and tell 4 people")).toBeVisible();

  await phone.open(`/move-roast?on=${NEXT}`);
  await phone.tick("Move it to Friday, April 23");
  await phone.pick("The roaster broke down");
  await expect(phone.text(/^Ready Sat/)).toBeVisible();
  await phone.see("4.13");
  await phone.press("Move it, and tell 3 people");
  await itLeaves(phone, /^We write to 3 people in/);
  // The page follows the roast to its new day.
  if (phone.isTablet) await expect(phone.text("Friday, April 23")).toBeVisible();
  else await expect(phone.page.getByRole("radio", { name: /^Fri 23/ }).last()).toBeChecked();
});

test("one coffee does not work out, and the others do", { tag: ["@s69", "@s124"] }, async ({
  phone,
  given,
  browser,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  const rwanda = await coffeeId(phone, browser, given, "Rwanda");
  await workAs(phone, "ana", `/roast-coffee/${ON}/${rwanda}`);
  await phone.press("We cannot roast it");
  await phone.pick("The green coffee is late");
  await phone.press("Ask 1 person");
  await itLeaves(phone, /^We ask 1 person in/);
  const plan = await byAnother<{ coffees: { name: string; bags: number }[] }>(
    phone,
    browser,
    given,
    TEAM.ana,
    `GET /roaster/blue-door/roasts/${ON}`,
  );
  expect(plan.coffees.find((c) => c.name.includes("Guji"))?.bags).toBeGreaterThan(0);
});

test("a roast is taken off sale", { tag: ["@s75"] }, async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "ready");
  const guji = await coffeeId(phone, browser, given, "Guji");
  await workAs(phone, "ana", `/stop-batch?coffee=${guji}&on=${ON}`);
  await expect(phone.title(/^Take the April 20 Guji Hambela off sale/)).toBeVisible();
  await phone.see("4.15");
  await phone.press("Stop it, and tell 4 people");
  await expect(phone.title("Guji Hambela from Apr 20")).toBeVisible();
  // Whoever comes to the counter now reads it on the first page, until somebody has done it.
  await phone.open("/");
  await expect(phone.text("Take the April 20 Guji Hambela off the shelf.")).toBeVisible();
  await phone.press("It is off the shelf");
  await expect(phone.title("Guji Hambela from Apr 20")).toBeVisible();
  await phone.see("4.16");
  await phone.open("/");
  await expect(phone.text(/off the shelf/)).toHaveCount(0);
});
