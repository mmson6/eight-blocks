import {
  AT,
  byAnother,
  COFFEE,
  coffeeId,
  expect,
  itLeaves,
  shopTablet,
  sixOrders,
  TEAM,
  test,
  workAs,
} from "../src/roasters";

// Behind the counter with the app for roasteries (docs/FLOWS.md, situations 113 to 123 and 132). Six people ordered from Blue Door for the roast
// on Tuesday, April 20, 2027, and pick it up on Wednesday from ten o'clock on.

const DANA = { email: "dana@example.com", name: "Dana Kim" };

test("in the morning the bags go on the shelf, and one name after the other leaves it", {
  tag: ["@s113", "@s120"],
}, async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "roasted");
  await phone.clock({ to: AT.morning });
  await workAs(phone, "jamie", "/shelf-ready");
  await expect(
    phone.title(phone.isTablet ? "Put the bags for 3 people on the shelf." : "Put on the shelf"),
  ).toBeVisible();
  await phone.see("4.10");
  await phone.press("All of them are here");
  await phone.press("Tell 3 people it is ready");
  await phone.open("/orders");
  await expect(phone.text("On the shelf, A to Z")).toBeVisible();
  await expect(phone.button(/^Priya N\./)).toBeVisible();
  await phone.see("3.1");

  await given.until(n.Sam ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
  if (phone.isTablet) await expect(phone.text("Who is it?")).toBeVisible();
  if (phone.isUpright) await phone.see("12.11");
  await phone.press(/^Priya N\./);
  await expect(phone.text("Did they say this name?")).toBeVisible();
  await expect(phone.text("Paid. Nothing to collect.")).toBeVisible();
  await phone.see("3.4", "3.21");
  await phone.press("Hand over");
  await expect(phone.text("Priya has the coffee.")).toBeVisible();
  await phone.see("3.5");
  await phone.press(/^Undo, \d+:\d\d left/);
  await expect(phone.text("Did they say this name?")).toBeVisible();
});

test("beside the cash register half a tablet is a phone, and the page stays when the window grows", {
  tag: ["@s125"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A phone has one window.");
  const n = await sixOrders(given);
  for (const number of [n.Dana, n["Dana Webb"], n.Owen]) await given.until(number ?? "", "ready");
  await phone.clock({ to: AT.counter });
  const whole = phone.page.viewportSize() ?? { width: 1180, height: 820 };
  await phone.page.setViewportSize({ width: 375, height: whole.height });
  await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
  await expect(phone.text("On the shelf, A to Z")).toBeVisible();
  await phone.see("12.9");
  await phone.press(/^Dana K\./);
  await expect(phone.title("Which Dana?")).toBeVisible();
  await phone.press(/^Dana Kim/);
  await expect(phone.text("Did they say this name?")).toBeVisible();
  await phone.page.setViewportSize(whole);
  await expect(phone.text("Did they say this name?")).toBeVisible();
  await expect(phone.button(/^Dana W\./)).toBeVisible();
  await expect(phone.page.locator('[role="tablist"]')).toHaveCount(1);
  await phone.page.setViewportSize({ width: 375, height: whole.height });
  await expect(phone.text("Did they say this name?")).toBeVisible();
});

test("whoever wants to type a name can do it at once, and a tablet that is turned does not ask again", {
  tag: ["@s125"],
}, async ({ phone, given }) => {
  test.skip(!phone.isTablet, "On a phone it is a page of its own.");
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "ready");
  await workAs(phone, "ana", "/find");
  const box = phone.page.getByRole("searchbox", { name: "Find a name" });
  await expect(box).toBeFocused();
  await phone.press(/^Dana K\./);
  await expect(phone.title("Dana Kim")).toBeVisible();
  const as = phone.page.viewportSize() ?? { width: 1180, height: 820 };
  const turned = { width: as.height, height: as.width };
  // Upright the order has the whole screen, and the list with its box comes again when the tablet lies.
  for (const size of [turned, as, turned]) {
    await phone.page.setViewportSize(size);
    await expect(phone.title("Dana Kim")).toBeVisible();
    await expect(box.and(phone.page.locator(":focus"))).toHaveCount(0);
  }
});

test("what is chosen beside a list stays as well when the window gets small", { tag: ["@s125"] }, async ({
  phone,
}) => {
  test.skip(!phone.isTablet, "A phone has one window.");
  await workAs(phone, "ana", "/shop");
  const whole = phone.page.viewportSize() ?? { width: 1180, height: 820 };
  await phone.press(/^Team/);
  await expect(phone.title("Team")).toBeVisible();
  await phone.page.setViewportSize({ width: 375, height: whole.height });
  await expect(phone.title("Team")).toBeVisible();
  await expect(phone.button("Back")).toBeVisible();
  await phone.press("Back");
  await expect(phone.button(/^Roast days/)).toBeVisible();
});

test("a phone is unfolded in the middle of a message, and folded again", { tag: ["@s72"] }, async ({
  phone,
  given,
}) => {
  const n = await sixOrders(given);
  const before = phone.page.viewportSize() ?? { width: 393, height: 852 };
  const other = phone.isTablet ? { width: 390, height: 820 } : { width: 884, height: 1000 };
  const written = phone.page.getByLabel("Your message").last();
  // On a tablet the tabs stand beside every page, on a phone this page lies over them.
  const tabs = phone.page.getByRole("tablist");
  await workAs(phone, "ana", `/write/${n.Dana}`);
  await phone.type("Your message", "Your Guji is ready");
  const isTablet = phone.isTablet;
  for (const [size, tablet] of [
    [other, !isTablet],
    [before, isTablet],
  ] as const) {
    await phone.page.setViewportSize(size);
    await expect(tabs).toHaveCount(tablet ? 1 : 0);
    await expect(written).toHaveValue("Your Guji is ready");
  }
  // Somebody pulls the border of a window back and forth, faster than any page can follow.
  for (const size of [other, before, other, before]) await phone.page.setViewportSize(size);
  await expect(tabs).toHaveCount(isTablet ? 1 : 0);
  await expect(written).toHaveValue("Your Guji is ready");
  await phone.press("Send it");
  await itLeaves(phone, /^This goes to Dana in/);
  await expect(phone.page.getByLabel("Your message").last()).toHaveValue("");
});

test("two people named Dana, one with two orders, and a name that nobody has", { tag: ["@s113"] }, async ({
  phone,
  given,
  browser,
}) => {
  const n = await sixOrders(given);
  const two = await given.order({
    email: "owen@example.com",
    name: "Owen Lund",
    lines: [{ coffee: "blue-door/rwanda-nyamasheke" }],
  });
  for (const number of [n.Dana, n["Dana Webb"], n.Owen, two.number]) await given.until(number ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await shopTablet(phone, browser, given, { place: "counter", path: "/which-one/Dana" });
  await expect(phone.title("Which Dana?")).toBeVisible();
  await phone.see("3.6");
  await phone.open(`/both/${n.Owen}+${two.number}`);
  await expect(phone.title("Owen has two orders.")).toBeVisible();
  await phone.see("3.18");
  await phone.press("Hand over both");
  await expect(phone.text("Owen has the coffee.")).toBeVisible();

  await phone.open(phone.isTablet ? "/orders" : "/find");
  const box = phone.isTablet ? "Find a name" : "A name, or a number";
  await phone.type(box, "dan");
  await expect(phone.button(/^Dana W\./)).toBeVisible();
  await phone.see("3.2");
  await phone.type(box, "Zoe");
  await expect(phone.text(/^Nobody/)).toBeVisible();
});

test("a code from their phone, one that is typed, and one for another shelf", {
  tag: ["@s113", "@s115"],
}, async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "ready");
  await phone.clock({ to: AT.counter });
  const order = await byAnother<{ pickup: { code: string } }>(
    phone,
    browser,
    given,
    DANA,
    `GET /shop/orders/${n.Dana}`,
  );
  await shopTablet(phone, browser, given, { place: "counter", path: "/scan" });
  await phone.see("3.3");
  // Anybody can hold out the code of a tablet of their own. From here it lets nobody in.
  await phone.scan("https://eightblocks.market/tablet/K7M2QX");
  await expect(phone.text("That is the code of a new tablet. The owner lets it in.")).toBeVisible();
  await phone.scan(`https://eightblocks.market/orders/${n.Dana}?code=${order.pickup.code}`);
  await expect(phone.text("Their code is right for")).toBeVisible();
  await phone.press("Hand over");
  await expect(phone.text("Dana has the coffee.")).toBeVisible();

  await phone.open("/code");
  await phone.see("3.7");
  for (const digit of order.pickup.code) await phone.press(digit);
  await expect(phone.title("It was picked up already.")).toBeVisible();
  await phone.see("3.8");
  await phone.open("/code");
  for (const digit of "0000") await phone.press(digit);
  await expect(phone.title("Nobody has this code.")).toBeVisible();
});

test("a shop wants the code each time: one is enough for two bags, and two people may have the same one", {
  tag: ["@s113", "@s115"],
}, async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  const two = await given.order({
    email: "owen@example.com",
    name: "Owen Lund",
    lines: [{ coffee: COFFEE.brazil }],
  });
  for (const number of [n.Owen, two.number, n.Priya, n.Sam]) await given.until(number ?? "", "ready");
  await given.ask("change", {
    table: "roastery",
    where: { slug: "blue-door" },
    set: { pickup_proof: "code" },
  });
  const has = (number = "", code = "") =>
    given.ask("change", { table: "orders", where: { number }, set: { pickup_code: code } });
  await has(two.number, "4071");
  await has(n.Priya, "5520");
  await has(n.Sam, "5520");
  await phone.clock({ to: AT.counter });
  await shopTablet(phone, browser, given, { place: "counter", path: "/find" });
  await phone.type(phone.isTablet ? "Find a name" : "A name, or a number", "owe");
  await phone.press(/^Owen L/);
  await expect(phone.title("Owen has two orders.")).toBeVisible();
  await expect(phone.text("You want a code each time. The code of one order is enough.")).toBeVisible();
  await phone.isSound();
  await phone.press("Ask for the code");
  for (const digit of "4071") await phone.press(digit);
  await expect(phone.text("Their code is right.")).toBeVisible();
  await phone.press("Hand over both");
  await expect(phone.text("Owen has the coffee.")).toBeVisible();

  await phone.open("/code");
  for (const digit of "5520") await phone.press(digit);
  await expect(phone.title("Whose bag is it?")).toBeVisible();
  await phone.isSound();
  // On a tablet the same names stand in the list beside it.
  const asks = phone.page
    .locator("div")
    .filter({
      has: phone.page.getByRole("heading", { name: "Whose bag is it?" }),
      hasNotText: "On the shelf, A to Z",
    })
    .first();
  await phone.press(/^Sam O/, asks);
  await expect(phone.text("Their code is right for")).toBeVisible();
  await expect(phone.page.getByText("Ask for the code.", { exact: true })).toHaveCount(0);
  await phone.press("Hand over");
  await expect(phone.text("Sam has the coffee.")).toBeVisible();
});

test("the camera is off for this app, so the numbers come at once", { tag: ["@s115"] }, async ({
  phone,
  given,
}) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await phone.page.context().clearPermissions();
  await workAs(phone, "jamie", "/scan");
  await expect(phone.text("The camera is off for this app.")).toBeVisible();
  if (phone.isTablet) await expect(phone.button("Open the settings")).toBeVisible();
  else await expect(phone.page.getByLabel("0 of 4 numbers typed")).toBeVisible();
});

test("a bag is torn, one is nowhere, and one must not leave the shop", { tag: ["@s123"] }, async ({
  phone,
  given,
  browser,
}) => {
  const n = await sixOrders(given);
  for (const who of ["Dana", "Sam", "Priya"]) await given.until(n[who] ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await workAs(phone, "jamie", `/order/${n.Dana}`);
  await phone.press("Something is wrong");
  await expect(phone.text("What is wrong with Dana’s bag?")).toBeVisible();
  await phone.see("3.20");
  await phone.pick("It is open or torn");
  await phone.press("I gave Dana another bag");
  await expect(phone.text("Now hand it over to Dana.")).toBeVisible();

  // Sam stands at the counter, and says that nobody can find it.
  const sam = { email: "sam@example.com", name: "Sam Ortiz" };
  await byAnother(phone, browser, given, sam, `POST /shop/orders/${n.Sam}/here`, { what: "counter" });
  await byAnother(phone, browser, given, sam, `POST /shop/orders/${n.Sam}/here`, { what: "not_found" });
  await phone.open(`/order/${n.Sam}`);
  await expect(phone.text(/nobody can find the bag/)).toBeVisible();
  await phone.see("3.22");
  await phone.press("It is not here");
  await expect(phone.text("There is no bag for Sam?")).toBeVisible();
  await phone.press("Yes. Ask Sam");
  await itLeaves(phone, /^We ask Sam in \d+ seconds\.$/);
  await phone.open(`/order/${n.Sam}`);
  await expect(phone.text("We asked Sam what to do")).toBeVisible();

  // The Guji of Tuesday is stopped, and Priya comes for hers.
  const product = await coffeeId(phone, browser, given, "Guji");
  await byAnother(phone, browser, given, TEAM.ana, "POST /roaster/blue-door/batch-stops", {
    product,
    roastedOn: "2027-04-20",
    kind: "quality",
    message: "It tastes of smoke. We are sorry.",
  });
  await phone.open(`/order/${n.Priya}`);
  await expect(phone.text("Do not hand this one over.")).toBeVisible();
  await phone.see("3.19");
});

test("one order: what was paid, what happened, a message, and a roast that is not to be", {
  tag: ["@s123"],
}, async ({ phone, given }) => {
  const n = await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana", "/orders?show=roast");
  await expect(phone.button(/^Sam O\./)).toBeVisible();
  await phone.see("3.26");
  await phone.press(/^Owen L\./);
  await expect(phone.text(/^Roasts today/)).toBeVisible();
  await phone.see("3.27", "3.9");
  await phone.press(/^Write to Owen/);
  await phone.type(
    "Your message",
    "Hi Owen, one of your two bags has a dent. The coffee is fine. Is that all right?",
  );
  await phone.press("Send it");
  await expect(phone.text(/^Hi Owen, one of your/)).toBeVisible();
  await itLeaves(phone, /^This goes to Owen in/);
  await expect(phone.text(/^Hi Owen, one of your/)).toBeVisible();
  await phone.see("3.15");
  await phone.open(`/order/${n.Owen}`);
  await phone.press(/^We cannot make it/);
  await expect(phone.text("Why? Owen will read this.")).toBeVisible();
  await phone.pick("The roaster broke down");
  await phone.see("3.14");
  await phone.press("Ask Owen");
  await itLeaves(phone, /^We ask Owen in/);
  await expect(phone.text("We asked Owen what to do")).toBeVisible();
});

test("what is done, and a bag that they forgot", { tag: ["@s123"] }, async ({ phone, given }) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "handed_over");
  await workAs(phone, "jamie", "/orders?show=done");
  await expect(phone.button(/^Dana K\./)).toBeVisible();
  await phone.see("3.28");
  await phone.open(`/order/${n.Dana}?more=1`);
  await expect(phone.title("Not right after all?").or(phone.text("Not right after all?"))).toBeVisible();
  await phone.see("3.25");
  await phone.press(/^The bag is still here/);
  await expect(phone.text("We tell Dana, and it waits on the shelf again.")).toBeVisible();
});

test("the count before closing", { tag: ["@s122"] }, async ({ phone, given }) => {
  const n = await sixOrders(given);
  for (const who of ["Dana", "Sam", "Priya"]) await given.until(n[who] ?? "", "ready");
  await phone.clock({ to: "2027-04-21T19:50:00Z" });
  await workAs(phone, "jamie", "/closing");
  await expect(phone.title(/bags for/)).toBeVisible();
  await phone.tick(/^Dana K\./);
  await expect(phone.text(/Handed over sometime today/)).toBeVisible();
  await phone.see("2.9");
  await phone.press("That is right");
  await expect(phone.text("Thank you. Good night.")).toBeVisible();
});

test("a ready bag was sold at the register, and the count before closing says so", {
  tag: ["@s122"],
}, async ({ phone }) => {
  await phone.clock({ to: "2027-04-15T19:50:00Z" });
  await workAs(phone, "jamie", "/closing");
  await expect(phone.text("Bags that anybody can buy on your page")).toBeVisible();
  const bags = phone.page.getByRole("textbox", { name: "Bags of Honduras Marcala" });
  const before = Number(await bags.inputValue());
  expect(before).toBeGreaterThan(1);
  await phone.press("One bag less of Honduras Marcala");
  await expect(phone.text(`${before} before the count`)).toBeVisible();
  // Forty taps are no way: a number can be typed, too, and it stays when none is left.
  await bags.fill("0");
  await bags.blur();
  await expect(bags).toHaveValue("0");
  await phone.isSound();
  await phone.open("/closing");
  await expect(phone.text("Bags that anybody can buy on your page")).toBeVisible();
  await expect(bags).toHaveCount(0);
});

test("a bag that nobody came for, and it belongs to the shop now", { tag: ["@s121"] }, async ({
  phone,
  given,
}) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "expired");
  await workAs(phone, "jamie", `/order/${n.Dana}`);
  await expect(phone.text(/^Nobody came/)).toBeVisible();
  await phone.see("3.16");
  await phone.clock({ days: 9 });
  await workAs(phone, "jamie", `/order/${n.Dana}`);
  await expect(phone.title(/^Take Dana’s bag off the shelf/)).toBeVisible();
  await phone.press("It is off the shelf");
  await expect(phone.text("It is off the shelf.")).toBeVisible();
});

test("a ready bag was sold a moment ago", { tag: ["@s119"] }, async ({ phone, given }) => {
  // Thursday, April 15: that is when a bag of it stands on the shelf.
  await phone.clock({ to: "2027-04-15T15:09:00Z" });
  const { number } = await given.order({ ...DANA, lines: [{ coffee: "blue-door/honduras-marcala" }] });
  await workAs(phone, "jamie", "/orders");
  await expect(phone.text("Just sold. Set them aside")).toBeVisible();
  await phone.open(`/order/${number}`);
  await expect(phone.text("Just sold. Set it aside.")).toBeVisible();
  await phone.see("3.23");
  await phone.press("It is under D now");
  await expect(phone.text("Dana hears that it is ready.")).toBeVisible();
});

test("a ready bag was sold, and there is none", { tag: ["@s119"] }, async ({ phone, given, browser }) => {
  await phone.clock({ to: "2027-04-15T15:09:00Z" });
  const { number } = await given.order({ ...DANA, lines: [{ coffee: "blue-door/honduras-marcala" }] });
  await workAs(phone, "jamie", `/order/${number}`);
  await phone.press("There are none left");
  await phone.press("Yes. Ask Dana");
  await itLeaves(phone, /^We ask Dana in/);
  // She is choosing now, so there is nothing to set aside.
  await phone.open("/orders");
  await expect(phone.text("Just sold. Set them aside")).toBeHidden();
  const order = await byAnother<{ asks: { kind: string } | null }>(
    phone,
    browser,
    given,
    TEAM.mia,
    `GET /roaster/blue-door/orders/${number}`,
  );
  expect(order.asks?.kind).toBe("cannot_make");
});

test("a ready bag was sold in an order that still waits for a roast: somebody keeps it until then", {
  tag: ["@s119"],
}, async ({ phone, given, browser }) => {
  await phone.clock({ to: "2027-04-15T15:09:00Z" });
  const { number } = await given.order({
    ...DANA,
    lines: [{ coffee: "blue-door/honduras-marcala", from: "shelf" }, { coffee: COFFEE.guji }],
  });
  await workAs(phone, "jamie");
  await expect(phone.text("It still stands with those that anybody can buy.")).toBeVisible();
  await phone.press("Set it aside");
  await expect(phone.text("Just sold. Set it aside.")).toBeVisible();
  await expect(
    phone.text(
      "Keep it for Dana. The rest of the order is roasted on Tuesday, and then all of it goes together.",
    ),
  ).toBeVisible();
  // Only the bag that is there has a sticker now.
  await phone.press("Print its sticker");
  await expect(phone.title("1 sticker")).toBeVisible();
  await phone.press("Close");
  await phone.press("It is set aside");
  await expect(phone.text("Kept for Dana until Tuesday.")).toBeVisible();
  await phone.open("/orders?show=shelf");
  await expect(phone.text("Just sold. Set them aside")).toHaveCount(0);
  // From now on the order looks like any other one that waits for its roast.
  await phone.open(`/order/${number}`);
  await expect(phone.text("Just sold. Set it aside.")).toHaveCount(0);
  await expect(phone.text(/Guji Hambela/).first()).toBeVisible();

  // The Guji cannot be made, and she takes the money for it. Nobody looks for two bags after that. The other one is there, so nobody asks which.
  await phone.press(/^We cannot make it/);
  await expect(phone.text("Only some of it? Tap which")).toHaveCount(0);
  await phone.pick("The roaster broke down");
  await phone.press("Ask Dana");
  await itLeaves(phone, /^We ask Dana in/);
  await byAnother(phone, browser, given, DANA, `POST /shop/orders/${number}/choice`, { option: "refund" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Ethiopia Guji Hambela is not in it anymore. The money went back.")).toBeVisible();
});

test("the sticker of a bag that was sold a moment ago comes out by itself", { tag: ["@s119"] }, async ({
  phone,
  given,
  browser,
}) => {
  test.skip(!phone.isTablet || phone.os !== "ios", "Only an iPad prints without a question.");
  await phone.clock({ to: "2027-04-15T15:09:00Z" });
  await shopTablet(phone, browser, given, { place: "counter", path: "/shop/printers" });
  await phone.press(/^Printer for stickers/);
  await expect(phone.text("Brother QL-1110NWB")).toBeVisible();
  await phone.open("/start/ring");
  await phone.press(/^A ready bag was sold/);
  await phone.page.getByRole("switch", { name: "Print its sticker by itself" }).click();
  await expect(phone.page.getByRole("switch", { name: "Print its sticker by itself" })).toBeChecked();
  await phone.open("/orders");
  await given.order({ ...DANA, lines: [{ coffee: "blue-door/honduras-marcala" }] });
  const printed = () =>
    phone.page.evaluate(() => (window as unknown as { printed?: { html: string }[] }).printed ?? []);
  await phone.page.clock.runFor(11_000);
  await expect.poll(async () => (await printed()).length).toBe(1);
  expect((await printed())[0]?.html).toContain("Dana K.");
  // The tablet asks again and again, and the sticker comes out once.
  await phone.page.clock.runFor(31_000);
  expect(await printed()).toHaveLength(1);
});

test("from thirty people on the shelf has letters at its edge", { tag: ["@s113"] }, async ({
  phone,
  given,
  browser,
}) => {
  test.slow();
  // Two for each letter from A to P.
  const numbers: string[] = [];
  for (const [i, letter] of [..."AABBCCDDEEFFGGHHIIJJKKLLMMNNOOPP"].entries()) {
    const { number } = await given.order({
      email: `person${i}@example.com`,
      name: `${letter}${i % 2 === 0 ? "a" : "e"}ro Miller`,
      lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
    });
    numbers.push(number);
  }
  for (const number of numbers) await given.until(number, "ready");
  await phone.clock({ to: AT.counter });
  await shopTablet(phone, browser, given, { place: "counter", path: "/orders" });
  await expect(phone.text("32 people")).toBeVisible();
  await expect(phone.button(/^Paro M\./)).not.toBeInViewport();
  const letters = phone.page.getByTestId("letters").filter({ visible: true });
  const { height } = (await letters.boundingBox()) ?? { height: 0 };
  await letters.click({ position: { x: 8, y: height - 4 } });
  await expect(phone.button(/^Paro M\./)).toBeInViewport();
  await letters.click({ position: { x: 8, y: 4 } });
  await expect(phone.button(/^Aaro M\./)).toBeInViewport();
});
