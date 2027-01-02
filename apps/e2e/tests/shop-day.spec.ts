import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { countPrints, DOOR, GUJI, open, press, RWANDA, TEAM, title, workAs } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// The day of a shop (Web group 7). Today is Thursday, April 15, 2027; the next roast is on Tuesday.

const dana = { email: DANA, name: "Dana Kim", lines: [{ coffee: GUJI }] };
const lee = {
  email: "lee@example.com",
  name: "Lee Park",
  lines: [{ coffee: RWANDA, grind: "drip" }],
  ship: ["blue-door"],
};
const ROAST_DAY = "2027-04-20T13:20:00Z";

test("the morning of a roast: how much, all roasted, packed, handed over", { tag: ["@s65", "@s66"] }, async ({
  page,
  given,
  stand,
  see,
  small,
}) => {
  const { number } = await given.order(dana);
  await given.order(lee);
  await given.clock({ to: ROAST_DAY });
  await workAs(page, given, stand.url, "jamie");
  await expect(title(page)).toHaveText("Tuesday, Apr 20");
  await expect(page.getByText("for 2 orders here").filter({ visible: true })).toBeVisible();
  await see("7.1");

  await page.getByRole("link", { name: "Open roast plan" }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "Then pack for Eight Blocks" })).toBeVisible();
  await see("7.3");
  await press(page, "Change the amounts");
  await expect(page.getByLabel("Coffee")).toHaveValue(/.+/);
  await page.getByRole("group", { name: "Your website" }).getByRole("button", { name: "More" }).click();
  await page.getByRole("textbox", { name: "Wholesale, pounds" }).fill("20");
  await expect(page.getByText("21.50 lb")).toBeVisible();
  await see("7.4");
  await press(page, "Save");
  await expect(page.getByText("21.50 lb roasted").first()).toBeVisible();

  await open(page, "Print");
  await expect(title(page)).toHaveText("Pack list");
  await expect(page.getByRole("cell", { name: "Drip" })).toBeVisible();
  if (!small) await see("7.6");
  await open(page, "Back");
  await open(page, "Stickers");
  await expect(title(page)).toHaveText("2 stickers for today");
  await see("7.21");
  // The next person at the printer reads which paper lies in it.
  const kept = page.waitForResponse((r) => r.url().endsWith("/printer") && r.request().method() === "PUT");
  await press(page, "Print 2 stickers");
  expect((await kept).status()).toBe(200);
  await page.goBack();

  await press(page, "All roasted");
  await expect(page.getByText(/^Roasted at/)).toBeVisible();
  await expect(page.getByText(/2 customers hear it at/)).toBeVisible();
  await see("7.5");
  await press(page, "Undo");
  await expect(page.getByRole("button", { name: "All roasted" })).toBeVisible();
  await press(page, "All roasted");
  await page.getByRole("checkbox", { name: /Ethiopia Guji Hambela, 12 oz × 1/ }).check();
  await given.clock({ minutes: 11 });
  await press(page, "Tell 1 pickup customer it is ready");
  await expect(page.getByRole("button", { name: /^Tell/ })).toBeHidden();
  await given.mail(DANA, "just_roasted");
  // Two minutes, in which a wrong tap can be taken back.
  await given.clock({ minutes: 3 });
  await given.mail(DANA, "ready");

  await page.goto(DOOR);
  await press(page, "Hand over");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Dana K.", { exact: true })).toBeVisible();
  await see("7.10");
  await sheet.getByRole("button", { name: "Hand over" }).click();
  await expect(title(page)).toHaveText("Handed over");
  await expect(page.getByText(/by Jamie\. We emailed Dana\./)).toBeVisible();
  await see("7.18");
  await given.mail(DANA, "picked_up");
  await press(page, "Undo, wrong person");
  await expect(title(page)).toHaveText("Tuesday, Apr 20");
  await expect(page.getByRole("button", { name: "Hand over" })).toBeVisible();
  await page.goto(`${DOOR}/orders/${number}`);
  await expect(page.getByText("Undone").last()).toBeVisible();
});

test("it is six in the evening, and nobody has roasted yet", { tag: "@s116" }, async ({
  page,
  given,
  stand,
}) => {
  await given.order(dana);
  await given.clock({ to: "2027-04-20T23:05:00Z" });
  await workAs(page, given, stand.url, "jamie");
  await expect(page.getByText(/^Were they roasted\?/)).toBeVisible();
  await press(page, "Later tonight");
  await expect(page.getByText("We ask you again at 9:00 pm.")).toBeVisible();
});

test("only one coffee came out of the roaster", { tag: "@s69" }, async ({ page, given, stand, see }) => {
  await given.order(dana);
  const { number } = await given.order({ ...lee, ship: [] });
  // Somebody says it only on the next morning, so the page asks for the day.
  await given.clock({ to: "2027-04-21T12:20:00Z" });
  await workAs(page, given, stand.url, "jamie", "/roasts/2027-04-20");
  // The shop roasts some for itself, too. Nobody has ordered a bag of it here.
  await press(page, "Change the amounts");
  await page.getByLabel("Coffee").selectOption({ label: "Honduras Marcala" });
  await page.getByRole("textbox", { name: "Wholesale, pounds" }).fill("20");
  await press(page, "Save");
  await open(page, "Only some coffees");
  await expect(title(page)).toHaveText("What came out of the roaster?");
  await page.getByRole("checkbox", { name: /Honduras Marcala\s*For your own bags/ }).uncheck();
  await expect(page.getByRole("radio", { name: "Tuesday, April 20" })).toBeChecked();
  const guji = page.getByRole("checkbox", { name: /Ethiopia Guji Hambela/ });
  await guji.check();
  await page.getByRole("checkbox", { name: /Rwanda Nyamasheke/ }).uncheck();
  await page.getByRole("radio", { name: /^In the next roast/ }).check();
  await page.getByLabel("Why? They read this").selectOption("bad_batch");
  await expect(page.getByRole("button", { name: "Save and tell 2 customers" })).toBeVisible();
  await see("7.17");
  await press(page, "Save and tell 2 customers");
  await expect(page.getByText(/^Roasted at/)).toBeVisible();
  await given.mail("lee@example.com", "roast_moved");
  await page.goto(`${DOOR}/orders/${number}`);
  await expect(page.getByText("We asked Lee what to do")).toBeVisible();
});

test("the shop asks for the code, and a tap without a signal is kept", { tag: "@s66" }, async ({
  page,
  given,
  stand,
  see,
  context,
}) => {
  const { number } = await given.order(dana);
  await given.until(number, "ready");
  await given.ask("change", {
    table: "roastery",
    where: { slug: "blue-door" },
    set: { pickup_proof: "code" },
  });
  // The browser keeps the time of the tap, so its clock has to be the one of this world.
  await page.clock.setFixedTime("2027-04-21T16:00:00Z");
  await workAs(page, given, stand.url, "jamie");
  await press(page, "Hand over");
  await expect(page.getByRole("heading", { name: "Enter the pickup code", level: 2 }).last()).toBeVisible();
  await see("7.11");
  await page.getByLabel("Character 1").fill("0000");
  await expect(page.getByText("That is not the code for this order.")).toBeVisible();
  await press(page, "by name");
  await expect(page.getByText("Did they say this name?")).toBeVisible();

  await context.setOffline(true);
  await page.getByRole("dialog").getByRole("button", { name: "Hand over" }).click();
  await expect(page.getByText("Kept on this device: Dana K.")).toBeVisible();
  await context.setOffline(false);
  await press(page, "Next pickup");
  await expect(page.getByRole("button", { name: "Hand over" })).toBeHidden();
  await page.goto(`${DOOR}/orders/${number}`);
  await expect(page.getByText("Picked up").first()).toBeVisible();
  await expect(page.getByText(/by Jamie, by name, with a photo ID/i).first()).toBeVisible();
});

test("orders, one of them, a line to the customer, and one that cannot be made", { tag: "@s69" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order(dana);
  await given.order(lee);
  await workAs(page, given, stand.url, "ana", "/orders");
  await expect(page.getByRole("link", { name: "Open · 2" })).toBeVisible();
  await see("7.7");
  await page.getByRole("searchbox", { name: "Name or order number" }).fill("dana");
  await expect(page.getByText("Lee P.").filter({ visible: true })).toHaveCount(0);
  await page
    .getByRole("link", { name: `Open ${number}, Dana K.` })
    .filter({ visible: true })
    .click();
  await expect(title(page)).toHaveText("Dana K.");
  await expect(page.getByText("Commission, 20%, first order")).toBeVisible();
  await expect(page.getByText("−$4.40")).toBeVisible();
  await see("7.8");

  await open(page, "Send a message");
  await expect(title(page)).toHaveText("Message Dana K.");
  await press(page, "Ready early");
  await see("7.14");
  await press(page, "Send");
  await expect(title(page)).toHaveText("Dana K.");
  await expect(page.getByText("Your order is ready early. Come by today if you like.")).toBeVisible();
  const line = await given.mail(DANA, "line_from_shop");

  await press(page, "I cannot make this order");
  await page.getByLabel("Why? Dana reads this").selectOption("repair");
  await expect(page.getByText("$19.33 goes back")).toBeVisible();
  await see("7.9");
  await press(page, "Send to Dana");
  await expect(page.getByText("We asked Dana what to do")).toBeVisible();
  await given.mail(DANA, "cannot_make");

  // Dana writes back, and knows who reads it.
  await page.context().clearCookies();
  await openLink(page, line, "Write back");
  await expect(title(page)).toHaveText("A line from Blue Door");
  await expect(page.getByText("Blue Door reads what you write here, and so do we.")).toBeVisible();
  await page.getByLabel("Write back").fill("I come at noon.");
  await press(page, "Send");
  await expect(page.getByText("I come at noon.")).toBeVisible();
});

test("labels for the boxes, and the mail collects them", { tag: "@s66" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order(lee);
  await given.until(number, "roasted");
  const prints = await countPrints(page);
  await workAs(page, given, stand.url, "jamie", "/labels");
  await expect(title(page)).toHaveText("Ship today");
  await expect(page.getByText(/^We guessed\. Please measure yours once/)).toBeVisible();
  await page.getByLabel(`Weight of ${number} in ounces`).filter({ visible: true }).fill("16");
  // 16 oz is one pound, so it stays the same box. It is a small one here.
  for (const [side, inches] of Object.entries({ Length: "9", Width: "6", Height: "0" }))
    await page.getByLabel(`${side} of a box up to 1 lb, in inches`).fill(inches);
  await press(page, "Print 1 label");
  await expect(page.getByText("How long, wide and high is your box up to 1 lb, in inches?")).toBeVisible();
  await page.getByLabel("Height of a box up to 1 lb, in inches").fill("3.5");
  await page.getByRole("switch", { name: "Ask the mail carrier to collect" }).click();
  await see("7.12");
  await press(page, "Print 1 label");
  await expect(title(page)).toHaveText("1 label printed");
  await expect(page.getByText(/^Printed \d/)).toBeVisible();
  await expect(page.getByText(/The mail comes for 1 box/)).toBeVisible();
  await expect.poll(prints).toBe(1);
  await see("7.19");
  await press(page, "Print again, Lee P.");
  await expect.poll(prints).toBe(2);
  await press(page, "Cancel it, Lee P.");
  await expect(title(page)).toHaveText("Ship today");
  // The postage that Lee has paid is there for the next label, too.
  await expect(page.getByText("$5.50", { exact: true }).filter({ visible: true }).first()).toBeVisible();
  await expect(page.getByText("$5.50, yours")).toHaveCount(0);
  await expect(page.getByText("On the outside, as you typed it the last time.")).toBeVisible();
  await expect(page.getByLabel("Height of a box up to 1 lb, in inches")).toHaveValue("3.5");
});

test("labels do not come: the page says so, and a letter says when they are there", { tag: "@s66" }, async ({
  page,
  given,
  stand,
}) => {
  const { number } = await given.order(lee);
  await given.until(number, "roasted");
  await workAs(page, given, stand.url, "jamie", "/labels");
  await given.ask("silent", { who: "labels", on: true });
  await press(page, "Print 1 label");
  await expect(title(page)).toHaveText("1 label");
  await expect(page.getByText("Labels do not work right now")).toBeVisible({ timeout: 30_000 });
  await page.goto(`${stand.url}/roaster/blue-door/orders/${number}`);
  await expect(page.getByText("The label is on its way")).toBeVisible();
  await given.ask("silent", { who: "labels", on: false });
  await given.clock({ minutes: 6 });
  await given.clock({ minutes: 2 });
  const mail = await given.mail("jamie@bluedoorroasters.example", "labels_ready");
  await openLink(page, mail, "Print it");
  await expect(title(page)).toHaveText("1 label printed");
  await expect(page.getByText(/^Printed \d/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Print again, Lee P." })).toBeEnabled();
});

test("a box comes back, and the bags in it are damaged", { tag: "@s66" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order(lee);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "returning", note: "Returned to sender" });
  await given.ask("box", { number, what: "returned" });
  await workAs(page, given, stand.url, "jamie");
  await expect(page.getByRole("heading", { name: "Boxes that came back" })).toBeVisible();
  await page.goto(`${DOOR}/orders/${number}`);
  await expect(page.getByText("The box came back").first()).toBeVisible();
  await expect(page.getByText("Lee has not chosen yet")).toBeVisible();
  await see("7.20");
  await open(page, "The bags are damaged");
  await expect(page.getByText(/^Lee has not told us yet where they go/)).toBeVisible();
  await press(page, "Yes, they are damaged");
  await expect(page.getByText("They get another bag for it").first()).toBeVisible();
  await given.mail("lee@example.com", "problem_solved");
  await open(page, `${number}-B`);
  await expect(page.getByText("We buy the bag from you")).toBeHidden();
});

test("a break, and back again", { tag: "@s69" }, async ({ page, given, stand, see }) => {
  await given.order(dana);
  await workAs(page, given, stand.url, "mia");
  await open(page, "Pause new orders");
  await page.getByRole("radio", { name: /^Until I turn it back on/ }).check();
  await page.getByLabel("What customers read").fill("The roaster gets a new belt.");
  await see("7.16");
  await press(page, "Pause");
  await expect(page.getByText(/^New orders are paused/)).toBeVisible();
  await expect(page.getByText(/The roaster gets a new belt/)).toBeVisible();
  await given.mail(TEAM.ana.email, "orders_paused");
  // It gets an end, and nobody has to take orders for a moment for that.
  await open(page, "Change the day");
  await expect(page.getByLabel("What customers read")).toHaveValue("The roaster gets a new belt.");
  await page.getByRole("radio", { name: /^Until a day you choose/ }).check();
  await page.getByLabel("Orders are on again from").fill("2027-04-23");
  await press(page, "Save");
  await expect(page.getByText("New orders are paused until Fri, Apr 23")).toBeVisible();
  await press(page, "Take orders again");
  await expect(page.getByRole("link", { name: "Pause new orders" })).toBeVisible();

  await given.ask("change", {
    table: "roastery",
    where: { slug: "blue-door" },
    set: { held_because: "license_ran_out" },
  });
  await page.reload();
  await expect(page.getByText(/^New orders are paused/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Send the license" })).toBeVisible();
  await see("7.23");
});

test("before the first order: a test order from both sides", { tag: "@s50" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana");
  await expect(page.getByText("No orders yet")).toBeVisible();
  await see("7.2");
  await press(page, "Place a test order");
  await expect(title(page)).toHaveText("Your test order");
  await expect(page.getByText("The order arrived")).toBeVisible();
  await see("7.22");
  await press(page, "All roasted");
  await press(page, "It is ready for pickup");
  await press(page, "Hand over");
  await page.getByRole("dialog").getByRole("button", { name: "Hand over" }).click();
  await expect(title(page)).toHaveText("Handed over");
  await expect(page.getByText("The email went to you.")).toBeVisible();
  await page.goto(`${DOOR}/test-order`);
  await press(page, "Remove it now");
  await expect(page.getByText("No orders yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Place a test order" })).toBeVisible();
});

test("a shop that only sends boxes tries its printer with a test label", {
  annotation: only("A label on paper, without a box."),
  tag: "@s50",
}, async ({ page, given, stand }) => {
  await given.ask("onlySends");
  await workAs(page, given, stand.url, "ana");
  await press(page, "Place a test order");
  await expect(title(page)).toHaveText("Your test order");
  await press(page, "All roasted");
  await expect(page.getByText("This one has “Test” on it and costs nothing")).toBeVisible();
  await page.getByRole("link", { name: "Print the label" }).click();
  await expect(title(page)).toHaveText("Ship today");
  const hint = page.getByText(/Your test order\. The label has “Test” on it/).filter({ visible: true });
  await expect(hint).toHaveCount(1);
  await press(page, /^Print (the|1) label/);
  const label = page.locator("img[src$='/test-label.png']").first();
  await expect(label).toBeAttached({ timeout: 20_000 });
  // It stands only on the paper.
  await page.emulateMedia({ media: "print" });
  await expect(label).toBeVisible();
});

test("staff sees no amount and no menu for the owner; strangers see nothing", {
  annotation: only("Staff see no money, and a stranger sees no shop."),
}, async ({ page, given, stand, small, see }) => {
  const { number } = await given.order(dana);
  await workAs(page, given, stand.url, "jamie", `/orders/${number}`);
  await expect(page.getByText("What you receive")).toHaveCount(0);
  if (small) await page.goto(`${DOOR}/menu`);
  await expect(page.getByRole("link", { name: "Coffees" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Payouts" })).toHaveCount(0);
  if (small) await see("9.5");
  await page.goto(`${DOOR}/pause`);
  await expect(title(page)).toHaveText("There is no page here.");
  await page.context().clearCookies();
  await given.signedIn(page.context(), stand.url, { email: DANA });
  await page.goto(DOOR);
  await expect(title(page)).toHaveText("There is no page here.");
  await page.context().clearCookies();
  await page.goto(`${DOOR}/orders`);
  await expect(page).toHaveURL(/\/signin\?next=/);
});
