import { only } from "../src/lists";
import { AT, byAnother, coffeeId, expect, shopTablet, sixOrders, TEAM, test, workAs } from "../src/roasters";

// What is for sale, and what is on the shelf behind it, with the app for roasteries (docs/FLOWS.md, situations 10, 60, 69, 81, 82 and 129). It is
// Tuesday, April 20, 2027, five past eight.

interface Sheet {
  readonly state: { readonly is: string };
  readonly color: string | null;
  readonly notes: readonly string[];
  readonly sizes: readonly {
    readonly label: string;
    readonly cents: number;
    readonly ready: { readonly bags: number } | null;
  }[];
}

test("a coffee is sold out, for one roast and for longer", { tag: ["@s10", "@s69"] }, async ({
  phone,
  given,
  browser,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  const rwanda = await coffeeId(phone, browser, given, "Rwanda");
  const sheet = () =>
    byAnother<Sheet>(phone, browser, given, TEAM.ana, `GET /roaster/blue-door/coffees/${rwanda}`);
  await workAs(phone, "ana", "/coffees");
  await expect(phone.text("Green on the shelf")).toBeVisible();
  await phone.see("5.1");
  await phone.press("Rwanda Nyamasheke: On sale. Change it");
  await expect(phone.title("No more Rwanda Nyamasheke?")).toBeVisible();
  await phone.see("5.3");
  await phone.press("Mark it sold out");
  await expect(phone.text("Rwanda Nyamasheke is sold out for this roast.")).toBeVisible();
  expect(await sheet()).toMatchObject({ state: { is: "out_once", on: "2027-04-27" } });

  await phone.open(`/coffee/${rwanda}`);
  await expect(phone.text("Sold out for Tue, Apr 27. Back for Tue, May 4.")).toBeVisible();
  await phone.see("5.2");
  await phone.press(/^Sell it again/);
  await phone.press("There is some");
  await expect(phone.text("Rwanda Nyamasheke is on sale again.")).toBeVisible();
  expect((await sheet()).state.is).toBe("on_sale");
});

test("from the menu of the icon, or from Siri: which coffee, and is it roasted", {
  annotation: only("The two pages that the icon and Siri open."),
  tag: ["@s10", "@s65"],
}, async ({ phone, given }) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "jamie", "/sold-out");
  await expect(phone.text("Which one is sold out?")).toBeVisible();
  await phone.press(/^Guji Hambela|^Ethiopia Guji/);
  await expect(phone.text(/^Until I turn it on again/)).toBeVisible();
  await phone.open("/all-roasted");
  await expect(phone.text("What came out of the roaster?")).toBeVisible();
  await phone.press("Yes, all of it");
  await expect(phone.text("What came out of the roaster?")).toBeHidden();
  // The next day there is nothing to roast, and the page says when there is.
  await phone.clock({ to: AT.morning });
  await phone.open("/all-roasted");
  await expect(phone.text(/^The next roast is tomorrow\.$/)).toBeVisible();
  await phone.press("See the roast");
  await expect(phone.text("bags so far")).toBeVisible();
});

test("staff says what is sold out, and what is ready", { tag: ["@s10"] }, async ({
  phone,
  given,
  browser,
}) => {
  await sixOrders(given);
  await phone.clock({ to: AT.counter });
  const guji = await coffeeId(phone, browser, given, "Guji");
  await shopTablet(phone, browser, given, { place: "counter", path: `/coffee/${guji}` });
  await expect(phone.text(/^Only the owner and the manager change prices/)).toBeVisible();
  await phone.press(/^Ready bags/);
  await expect(phone.title("Roasted extra? Sell it today.")).toBeVisible();
  await phone.press("One bag more");
  await phone.press("One bag more");
  await phone.see("5.4");
  await phone.press("Put 2 bags on your page");
  await expect(phone.text("2 bags of Guji Hambela are on your page.")).toBeVisible();
  const sheet = await byAnother<Sheet>(
    phone,
    browser,
    given,
    TEAM.ana,
    `GET /roaster/blue-door/coffees/${guji}`,
  );
  expect(sheet.sizes[0]?.ready).toMatchObject({ bags: 2 });
});

test("another price, another color, and other words", { tag: ["@s60", "@s81"] }, async ({
  phone,
  given,
  browser,
}) => {
  await given.ask("costs");
  await phone.clock({ to: AT.roast });
  const guji = await coffeeId(phone, browser, given, "Guji");
  const sheet = () =>
    byAnother<Sheet>(phone, browser, given, TEAM.ana, `GET /roaster/blue-door/coffees/${guji}`);
  await workAs(phone, "ana", `/price/${guji}`);
  await expect(phone.text("It leaves you")).toBeVisible();
  await phone.press("50 cents more");
  await phone.press("50 cents more");
  await expect(phone.text(/^If fewer than 1 in \d+ people stay away/)).toBeVisible();
  await phone.see("5.7");
  await phone.press("Save $23.00");
  await expect(phone.text("Guji Hambela costs $23.00 now.")).toBeVisible();
  expect((await sheet()).sizes[0]?.cents).toBe(2300);

  await phone.open(`/photo/${guji}`);
  await phone.pick(/^Mango/);
  await expect(phone.text(/^Mango, because you chose it\./)).toBeVisible();
  await phone.see("5.8");
  await phone.press("Save");
  await expect(phone.text("Saved.")).toBeVisible();
  expect((await sheet()).color).toBe("mango");

  await phone.open(`/details/${guji}`);
  await expect(phone.text("Farm, words, recipe, sets")).toBeVisible();
  await phone.see("5.9");
  await phone.type("Notes", "Jasmine, peach, honey");
  await phone.press("Save");
  await expect(phone.text("Saved.")).toBeVisible();
  expect((await sheet()).notes).toEqual(["Jasmine", "peach", "honey"]);

  // A tap on a size opens the price of this one, and not of the first.
  const large = (await sheet()).sizes[1];
  await phone.open(`/details/${guji}`);
  await phone.press(new RegExp(`^${large?.label}`));
  await expect(phone.page.getByLabel("Price in dollars")).toHaveValue(
    `$${((large?.cents ?? 0) / 100).toFixed(2).replace(/\.00$/, "")}`,
  );
});

test("a new coffee, typed by hand", { tag: ["@s60"] }, async ({ phone }) => {
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana", "/new-coffee");
  await expect(phone.text("Take a picture of the label.")).toBeVisible();
  await phone.see("5.5");
  await phone.press("Type it");
  await expect(phone.text("A new coffee.")).toBeVisible();
  await phone.type("Name", "Honduras Las Flores");
  await phone.type("Notes", "Honey, almond, plum");
  await phone.press(/^How does it taste\?/);
  await phone.pick("Chocolate and nutty");
  await phone.type("Price", "20");
  await phone.see("5.6");
  await phone.press("Put it on sale");
  await expect(phone.text("Honduras Las Flores is on sale.")).toBeVisible();
});

test("green coffee: how long it lasts, a count, and a new bag", { tag: ["@s82", "@s129"] }, async ({
  phone,
  given,
  browser,
}) => {
  await given.ask("business");
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana", "/green");
  await expect(phone.title("Green coffee")).toBeVisible();
  await expect(phone.text(/in the shop\./)).toBeVisible();
  await phone.see("5.10");
  await phone.open("/count");
  await expect(phone.text(/^The books say/)).toBeVisible();
  for (const key of ["6", "0"]) await phone.press(key);
  await expect(phone.text(/than the books\./)).toBeVisible();
  await phone.see("5.11");
  await phone.press("Save 1 coffee");
  await expect(phone.text("Thank you. Every plan is right again.")).toBeVisible();

  await phone.open("/arrived");
  await expect(phone.title("Green arrived")).toBeVisible();
  await phone.pick(/^One that is not in the list/);
  await phone.type("What it is called", "Kenya Nyeri");
  await phone.type("How much is it?", "132");
  await phone.type("You paid for the coffee", "693");
  await phone.type("You paid for the delivery", "64");
  await expect(phone.text(/^Each pound costs you \$5\.73, delivery included\./)).toBeVisible();
  await phone.see("5.12");
  await phone.press("It is on the shelf");
  await expect(phone.text("132 lb of Kenya Nyeri are on the shelf.")).toBeVisible();

  // Whoever unloads it says what it is, and no price.
  await shopTablet(phone, browser, given, { place: "roaster", path: "/arrived" });
  await phone.pick(/^Something else/);
  await phone.type("What stands on the bag?", "Kenya Kii");
  await phone.type("How much is it?", "60 kg");
  await phone.press("It is on the shelf");
  await expect(phone.text("Thank you. 132 lb of Kenya Kii are here.")).toBeVisible();
});
