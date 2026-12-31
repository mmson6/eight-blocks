import { openLink } from "../src/letters";
import { workAsUs } from "../src/ours";
import { CEDAR, countPrints, DOOR, open, press, title, workAs } from "../src/shop";
import { fillAddress } from "../src/shopping";
import { expect, type Page, test } from "../src/test";

// Cafés and offices that buy 5 lb bags, as the shop sees them (Web 13.4 to 13.7; docs/WHOLESALE.md). Today is Thursday, April
// 15, 2027. Fullerton Studio found Blue Door here. Corner Table and Oak Table are cafés that Blue Door brought along.

const SAM = "sam@fullertonstudio.example";
const CORNER = "orders@cornertable.example";
const OAK = "hello@oaktable.example";
/** Words that stand on the page once for a phone and once for a computer. */
const shown = (page: Page, words: string | RegExp) => page.getByText(words).filter({ visible: true }).first();
/** The button or link that can be seen: a table is there twice, once for each kind of screen. */
const act = (page: Page, role: "button" | "link", name: string | RegExp) =>
  page.getByRole(role, { name }).filter({ visible: true }).first();

test("a shop begins: how the bags get there, the yes, prices, and a list on paper", { tag: "@s105" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const prints = await countPrints(page);
  await workAs(page, given, stand.url, "theo", "/wholesale");
  await expect(page.getByRole("heading", { name: "For the ones you do not know yet" })).toBeVisible();
  await expect(page.getByText(/^Offices nearby find you/)).toContainText("10%");
  await open(page, "Set it up");
  await see("13.15");
  await page.getByRole("checkbox", { name: /^We bring them/ }).uncheck();
  await page.getByRole("checkbox", { name: /^They pick them up/ }).uncheck();
  await press(page, "Go on to your prices");
  await expect(page.getByText("Pick at least one way for the bags to get there.")).toBeVisible();
  await page.getByRole("checkbox", { name: /^We ship them with USPS/ }).check();
  await press(page, "Go on to your prices");
  await expect(page.getByText("Please say yes to what we take, at the end.")).toBeVisible();
  await page.getByRole("checkbox", { name: "Yes, we agree to that" }).check();
  await press(page, "Go on to your prices");

  await expect(title(page)).toHaveText("Wholesale prices");
  await expect(page.getByText(/^Put your coffees on the list/)).toBeVisible();
  await press(page, "Add a coffee");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Coffee").selectOption({ label: "Peru San Ignacio" });
  await sheet.getByRole("button", { name: "Add it" }).click();
  await expect(sheet.getByText("A price for 5 lb, like 62.00.")).toBeVisible();
  await sheet.getByLabel("Price for 5 lb").fill("61");
  await sheet.getByRole("button", { name: "Add it" }).click();
  await expect(shown(page, "$61.00")).toBeVisible();

  await act(page, "button", "Edit Peru San Ignacio").click();
  await sheet.getByLabel("5 lb, list price").fill("63.50");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(shown(page, "$63.50")).toBeVisible();
  await open(page, "One-page price list, PDF");
  await expect(title(page)).toHaveText("Cedar & Sons Coffee");
  await expect(page.getByRole("table")).toContainText("Peru San Ignacio");
  await expect(page.getByText(/we ship it with USPS/i)).toBeVisible();
  await press(page, "Print");
  expect(await prints()).toBe(1);

  // From now on offices find it.
  await page.goto("/business");
  await expect(page.getByText("From $63.50 at one roaster near you.")).toBeVisible();
  await page.goto(`${CEDAR}/wholesale/prices`);
  await act(page, "button", "Edit Peru San Ignacio").click();
  await sheet.getByRole("button", { name: "Take it off the list" }).click();
  await expect(page.getByText(/^Put your coffees on the list/)).toBeVisible();
});

test("accounts: one is added, asked in, and gets an order by phone", { tag: "@s105" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await workAs(page, given, stand.url, "ana", "/wholesale");
  await expect(page.getByRole("list", { name: "They wait for your answer" })).toContainText(
    "West Loop Gallery",
  );
  await see("13.4");
  await open(page, "Add an account");
  await see("13.17");
  await press(page, "Add the account");
  await expect(page.getByText("What is it called?")).toBeVisible();
  await page.getByLabel("Business name").fill("Two Rivers Diner");
  await page.getByLabel("Email for orders and invoices").fill("kitchen@tworivers.example");
  await fillAddress(page, { street: "2450 N Lincoln Ave", zip: "60614" });
  await page.getByLabel("Days until it is due").fill("15");
  await page.getByLabel("Day on their resale certificate").fill("2027-01-10");
  await page.getByLabel("A note for yourselves").fill("Back door before eight.");
  await press(page, "Add the account");
  await expect(title(page)).toHaveText("Two Rivers Diner");
  await expect(page.getByText("You brought them, so we take nothing, for good.")).toBeVisible();
  await expect(page.getByText(/It counts until Jan 10, 2030/)).toBeVisible();
  await see("13.16");

  await given.mail("kitchen@tworivers.example", "business_invite");

  // Somebody calls and wants two bags.
  await press(page, "Type an order");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Write it down" }).click();
  await expect(sheet.getByText("Pick at least one bag.")).toBeVisible();
  const house = sheet.getByRole("group", { name: /House Espresso/ });
  await house.getByRole("button", { name: "One more" }).click();
  await house.getByRole("button", { name: "One more" }).click();
  await sheet.getByRole("button", { name: "Write it down" }).click();
  await expect(page.getByText("By your shop, after a call or a text")).toBeVisible();
  await expect(page.getByRole("list", { name: "What to pack" })).toContainText("5 lb × 2");
  const mail = await given.mail("kitchen@tworivers.example", "business_ordered");
  expect(mail.text).toContain("House Espresso, 5 lb × 2");
  expect(mail.text).toContain("has written it down");

  // The shop cannot make it after all.
  await press(page, "We cannot make it");
  await sheet.getByRole("button", { name: "Call it off" }).click();
  await expect(sheet.getByText("Say why. They read it.")).toBeVisible();
  await sheet.getByLabel("Why?").fill("The roaster is being repaired.");
  await sheet.getByRole("button", { name: "Call it off" }).click();
  await expect(page.getByText("The roaster is being repaired.")).toBeVisible();
  expect((await given.mail("kitchen@tworivers.example", "business_called_off")).text).toContain(
    "The roaster is being repaired.",
  );

  // Closed, and open again.
  await open(page, "Everything about Two Rivers Diner");
  await press(page, "Close this account");
  await sheet.getByRole("button", { name: "Close it" }).click();
  await expect(page.getByText("This account is closed")).toBeVisible();
  await given.mail("kitchen@tworivers.example", "business_account");
  await press(page, "Open it again");
  await expect(page.getByRole("button", { name: "Type an order" })).toBeVisible();
});

test("a new business: no with a reason, and terms that change", async ({ page, given, stand }) => {
  await given.ask("wholesale");
  await workAs(page, given, stand.url, "ana", "/wholesale");
  await act(page, "link", "Approve Lake Shore Books").click();
  await expect(page.getByText(/A small shelf of coffee beside the counter/).first()).toBeVisible();
  await page.getByRole("button", { name: "No", exact: true }).click();
  await page.getByLabel(/^Why not/).fill("We are full until June, sorry.");
  await press(page, "Say no");
  await expect(page.getByText("You said no to them")).toBeVisible();
  expect((await given.mail("june@lakeshorebooks.example", "business_account")).text).toContain(
    "We are full until June, sorry.",
  );

  await page.goto(`${DOOR}/wholesale`);
  await act(page, "link", "Open Oak Table Cafe").click();
  await page.getByRole("radio", { name: /^Once a month, to you/ }).check();
  await page.getByLabel(/^Day on their certificate/).fill("2027-05-01");
  await press(page, "Save");
  await expect(page.getByText("The day on the certificate cannot be after today.")).toBeVisible();
  await page.getByLabel(/^Day on their certificate/).fill("2027-04-01");
  await press(page, "Save");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(page.getByText(/It counts until Apr 1, 2030/)).toBeVisible();
});

test("prices of their own, and a blend for one account", { tag: "@s105" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await workAs(page, given, stand.url, "mia", "/wholesale/prices");
  await see("13.5");
  await act(page, "button", "Edit House Espresso").click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Corner Table Cafe").fill("55");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(shown(page, /\$55\.00/)).toBeVisible();
  await press(page, "Add a coffee");
  await sheet.getByRole("radio", { name: /^A blend for one account/ }).check();
  await sheet.getByLabel("Name of the blend").fill("Oak Table No. 1");
  await sheet.getByLabel("Who gets it").selectOption({ label: "Oak Table Cafe" });
  await sheet.getByLabel("Price for 5 lb").fill("58");
  await sheet.getByRole("button", { name: "Add it" }).click();
  await expect(shown(page, "Oak Table No. 1")).toBeVisible();
});

test("Friday morning: what goes out, and what comes back within ten minutes", { tag: "@s106" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await workAs(page, given, stand.url, "jamie", "/wholesale/week");
  // The roast of this week is over, so the next one stands there.
  await expect(page.getByText("Week of Apr 19, 2027")).toBeVisible();
  await see("13.6");
  const thursday = page.getByRole("listitem").filter({ hasText: /^Thu 22/ });
  await expect(thursday).toContainText("Corner Table Cafe");
  await act(page, "link", "Open roast plan, Thu, Apr 22").click();
  await expect(page.getByRole("list", { name: "For cafés and offices" })).toContainText("Fullerton Studio");

  // The roast was yesterday.
  await given.clock({ to: "2027-04-23T14:00:00Z" });
  await workAs(page, given, stand.url, "jamie");
  const today = page.getByRole("list", { name: "For cafés and offices" });
  await expect(today).toContainText("Corner Table Cafe");
  await today.getByRole("button", { name: "It went out: Fullerton Studio" }).click();
  await expect(page.getByText(/^They hear it at/)).toBeVisible();
  await press(page, "Take it back");
  await expect(page.getByRole("button", { name: "It went out: Fullerton Studio" })).toBeVisible();
  await press(page, "It went out: Fullerton Studio");
  await expect(page.getByText(/^They hear it at/)).toBeVisible();
  await expect(page.getByText(/^It stands on invoice/)).toBeVisible();
  // Whoever packs does not see the invoices.
  await expect(page.getByRole("link", { name: /^invoice/ })).toHaveCount(0);

  await given.clock({ to: "2027-04-23T14:20:00Z" });
  await page.reload();
  await expect(page.getByRole("button", { name: "Take it back" })).toHaveCount(0);
  await page.goto(`${DOOR}/wholesale`);
  await expect(title(page)).toHaveText("There is no page here.");

  const mail = await given.mail(SAM, "business_out");
  expect(mail.text).toContain("House Espresso");
  await given.signedIn(page.context(), stand.url, { email: SAM });
});

test("a roast is stopped: what is still here stays, and a café that has some reads it and does not pay for it", {
  tag: ["@s106", "@s108"],
}, async ({ page, given, stand }) => {
  await given.ask("wholesale");
  // The studio gets two coffees of that roast besides its usual one.
  await given.ask("regular", {
    account: await given.ask<string>("accountOf", { company: "fullerton-studio" }),
    everyWeeks: 4,
    firstOn: "2027-04-22",
    lines: { "House Espresso": 2, "Brazil Cerrado": 1 },
  });
  const { number } = await given.ask<{ number: string }>("order", {
    email: "mei@example.com",
    name: "Mei Chen",
    lines: [{ coffee: "blue-door/house-espresso" }],
  });
  await given.ask("until", { number, status: "handed_over" });
  // She finds something in it. Our rule stops the roast, and one of us calls before anybody writes.
  await given.ask("report", { number, kind: "foreign_object", note: "A tin tie", phone: "+13125550142" });
  await workAs(page, given, stand.url, "jamie");
  const today = page.getByRole("list", { name: "For cafés and offices" });
  await expect(today.getByText("Keep it here", { exact: true })).toHaveCount(4);
  // The Guji of Tuesday for Oak Table is from another roast, and can go.
  await expect(today.getByRole("button", { name: /^It went out/ })).toHaveCount(1);
  await today.getByRole("link").filter({ hasText: "Corner Table Cafe" }).click();
  await expect(title(page)).toHaveText("Corner Table Cafe");
  await expect(page.getByText("Keep it here", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/^The House Espresso roasted .* was stopped\. Nobody should drink it\./),
  ).toContainText("We tell Corner Table Cafe, and take it out of this order. Then the rest can go.");
  await expect(page.getByRole("button", { name: /^It went out/ })).toHaveCount(0);

  // The shop tells people itself. What is left of the order can go, and one with nothing else in it is over.
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "house-espresso",
    roastedOn: "2027-04-22",
    kind: "quality",
    message: "There may be a tin tie in it. We are sorry.",
  });
  await page.reload();
  await expect(
    page.getByText(
      /^25 lb of House Espresso is not in it: the roast of .* was stopped\. We have told Corner Table Cafe\./,
    ),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "It went out: Corner Table Cafe" })).toBeVisible();
  await given.signedIn(page.context(), stand.url, { email: SAM });
  const letters = (await given.mails(SAM)).filter((m) => m.template === "business_stopped");
  const [all, part] = ["You owe nothing for it.", "you pay only for that: 5 lb Brazil Cerrado."].map(
    (words) => letters.find((m) => m.text.includes(words)),
  );
  if (!all || !part) throw new Error("Two letters: one order is over, and the other one goes on");
  await openLink(page, part, "See the order");
  await expect(page.getByText("Something of it does not come")).toBeVisible();
  await expect(
    page.getByText(
      /^10 lb of House Espresso is not in it: .* If you have it already, please do not serve it\.$/,
    ),
  ).toBeVisible();
  await page.goto(`/business/fullerton-studio/orders/${/order (B-\d+)/.exec(all.text)?.[1]}`);
  await expect(page.getByText("It was called off").first()).toBeVisible();
  await expect(page.getByText("If you have it already, please do not serve it.")).toBeVisible();

  // Two weeks ago they got some of another roast, and that one is stopped as well.
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "house-espresso",
    roastedOn: "2027-04-08",
    kind: "safety",
    message: "A piece of metal may be in one of the bags.",
  });
  await given.signedIn(page.context(), stand.url, { email: SAM });
  const letter = await given.mail(SAM, "business_stopped");
  expect(letter.subject).toBe("Do not serve the House Espresso from Blue Door");
  await openLink(page, letter, "See the order");
  await expect(page.getByText("Do not serve the House Espresso")).toBeVisible();
  await expect(
    page.getByText(/A piece of metal may be in one of the bags\..*You do not pay for it\./),
  ).toBeVisible();
  await expect(page.getByText("Taken off: Its roast was stopped: House Espresso")).toBeVisible();
  const at = new URL(page.url()).pathname.split("/").at(-1);
  await workAs(page, given, stand.url, "ana", `/wholesale/orders/${at}`);
  await expect(page.getByText("House Espresso was stopped")).toBeVisible();
  await expect(page.getByText(/We have told them, and it is off their invoice\./)).toBeVisible();
});

test("invoices: a reminder, money that arrived, and a bag that was wrong", {
  tag: ["@s107", "@s108"],
}, async ({ page, given, stand, see }) => {
  const prints = await countPrints(page);
  await given.ask("wholesale");
  // Corner Table's invoice of March 12 was due on April 11.
  await workAs(page, given, stand.url, "ana", "/wholesale/invoices");
  await see("13.7");
  await act(page, "button", /^Send a reminder: Corner Table Cafe/).click();
  await expect(shown(page, "We wrote to them")).toBeVisible();
  const mail = await given.mail(CORNER, "business_bill");
  expect(mail.subject).toContain("late");

  await page.reload();
  await act(page, "link", /^Corner Table Cafe/)
    .or(act(page, "link", /^W-/))
    .first()
    .click();
  await expect(page.getByText(/days late$/)).toBeVisible();
  await see("13.19");
  await act(page, "button", /^It arrived/).click();
  await expect(page.getByText("Paid Thu, Apr 15")).toBeVisible();
  await act(page, "button", /^It did not arrive/).click();
  await expect(page.getByText(/days late$/)).toBeVisible();
  await open(page, "Print or PDF");
  await expect(title(page)).toHaveText(/^Invoice W-/);
  await press(page, "Print");
  expect(await prints()).toBe(1);

  // One bag was roasted too dark.
  const account = await given.ask<string>("accountOf", { company: "oak-table-cafe" });
  await page.goto(`${DOOR}/wholesale/accounts/${account}`);
  await page
    .getByRole("list", { name: "Orders" })
    .getByRole("listitem")
    .filter({ hasText: "Delivered Fri, Apr 9" })
    .getByRole("link")
    .click();
  await press(page, "Take something off");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("How much of the coffee comes off").fill("900");
  await sheet.getByLabel("What was wrong").fill("Roasted too dark");
  await sheet.getByRole("button", { name: "Take it off" }).click();
  await expect(sheet.getByText(/at most\.$/).first()).toBeVisible();
  await sheet.getByLabel("How much of the coffee comes off").fill("31");
  await sheet.getByRole("button", { name: "Take it off" }).click();
  await expect(page.getByText("Taken off: Roasted too dark")).toBeVisible();
  const off = await given.mail(OAK, "business_taken_off");
  expect(off.text).toContain("Roasted too dark");
});

test("an accountant reads the invoices, and nothing else of it", async ({ page, given, stand }) => {
  await given.ask("wholesale");
  const team = { table: "roastery_member", where: { role: "manager" } };
  await given.ask("change", { ...team, set: { role: "accountant" } });
  await workAs(page, given, stand.url, "mia", "/tax");
  const here = page.getByRole("list", { name: "They order here, so we know it" });
  await expect(here).toContainText("Fullerton Studio");
  await expect(here.getByRole("link")).toHaveCount(0);
  await page.goto(`${DOOR}/wholesale/invoices`);
  await expect(title(page)).toHaveText("Invoices");
  await expect(page.getByRole("button", { name: /^Send a reminder/ })).toHaveCount(0);
  await act(page, "link", /^(W-|Corner Table)/).click();
  await expect(title(page)).toHaveText(/^Invoice W-/);
  await expect(page.getByRole("button", { name: /^It arrived/ })).toHaveCount(0);
  for (const at of ["", "/prices", "/week", "/settings"]) {
    await page.goto(`${DOOR}/wholesale${at}`);
    await expect(title(page)).toHaveText("There is no page here.");
  }
});

test("an invoice of ours that nobody pays: we hear of it, and new orders wait", { tag: "@s108" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await given.clock({ to: "2027-05-01T14:00:00Z" });
  await given.clock({ to: "2027-05-15T15:00:00Z" });
  expect((await given.mail(SAM, "business_bill")).subject).toContain("late");
  await workAsUs(page, given, stand.url);
  await expect(page.getByText(/Fullerton Studio/).first()).toBeVisible();
  await page.goto("/admin/businesses");
  await expect(shown(page, "Fullerton Studio")).toBeVisible();
  await see("10.28");
});
