import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { press, title, workAs } from "../src/shop";
import { addToBag, GUJI } from "../src/shopping";
import { expect, test } from "../src/test";

// The rules that we set ourselves: fees and the agreement, the first-order discount, the money, the cities, our people and
// the log, and the switches (Web 10.13 to 10.17, 10.22). It is Thursday, April 15, 2027.

const ANA = "ana@bluedoorroasters.example";
const visible = "visible=true";

test("a higher fee for early partners, with letters and a first day, and taken back", {
  tag: "@s99",
}, async ({ page, given, stand, see }) => {
  await workAsUs(page, given, stand.url, "/fees");
  await expect(title(page)).toHaveText("Fees");
  await expect(page.getByText("Early partners: 3 of 10 places")).toBeVisible();
  await see("10.13");

  // One order, with the rules that count when somebody pays.
  await expect(page.getByText("$16.66")).toBeVisible();
  await page.getByLabel("Customer").selectOption({ label: "Their own" });
  await expect(page.getByText("Commission, 0%")).toBeVisible();

  await page.getByRole("button", { name: "Edit Early partner" }).locator(visible).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("First order").fill("22%");
  await expect(sheet.getByLabel("First day")).toHaveValue("2027-05-15");
  await expect(sheet.getByText(/They leave when you save, to 3 roasteries/)).toBeVisible();
  await see("10.13");
  await sheet.getByLabel("First day").fill("2027-05-02");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText(/The first day can be Sat, May 15, 30 days after our letters/)).toBeVisible();
  await sheet.getByLabel("First day").fill("2027-05-15");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("Early partner changes on May 15. Three letters are on the way."),
  ).toBeVisible();
  await expect(page.getByText("From May 15: 22 / 10 / 0").locator(visible)).toBeVisible();
  expect((await given.mail(ANA, "fee_changes")).subject).toBe("Your fees change on May 15");

  await page.getByRole("button", { name: "Edit Early partner" }).locator(visible).click();
  await expect(sheet.getByText("Other rates come on May 15")).toBeVisible();
  await sheet.getByRole("button", { name: "Take it back" }).click();
  await sheet.getByLabel(/^Why/).fill("Too early for that");
  await sheet.getByRole("button", { name: "Take it back" }).click();
  await expect(page.getByText("Nothing changes on May 15. The roasteries hear it now.")).toBeVisible();
  await expect(page.getByText("From May 15: 22 / 10 / 0")).toHaveCount(0);
  expect((await given.mail(ANA, "fees_stay")).subject).toBe("Your fees stay as they are");
});

test("a new plan, and one that nobody ever had goes again", async ({ page, given, stand }) => {
  await workAsUs(page, given, stand.url, "/fees");
  await press(page, "New plan");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name").fill("Standard");
  await sheet.getByLabel("First order").fill("12.5");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Three numbers from 0 to 50, like 25 or 12.5.")).toBeVisible();
  await sheet.getByLabel("Repeat").fill("5");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Another plan has this name.")).toBeVisible();
  await sheet.getByLabel("Name").fill("Festival");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Festival is there. A roastery gets it on its own page.")).toBeVisible();
  await page.getByRole("button", { name: "Edit Festival" }).locator(visible).click();
  await sheet.getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByText("Festival is deleted.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Festival" })).toHaveCount(0);
});

test("a new version of the agreement, and what an owner reads", {
  annotation: only("An owner reads a new agreement before it counts."),
}, async ({ page, given, stand, see }) => {
  await workAsUs(page, given, stand.url, "/fees");
  await press(page, "New version");
  const sheet = page.getByRole("dialog");
  await sheet.locator('input[type="file"]').setInputFiles({
    name: "Agreement June.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7 the text of June"),
  });
  await expect(sheet.getByText("Agreement June.pdf")).toBeVisible();
  await sheet.getByRole("button", { name: "Save and write to the shops" }).click();
  await expect(sheet.getByText("Write what is different, one line for each change.")).toBeVisible();
  await sheet
    .getByLabel("What is different")
    .fill("Payouts come on Thursdays.\nYou keep photos for 30 days.");
  await see("10.13");
  await sheet.getByRole("button", { name: "Save and write to the shops" }).click();
  await expect(page.getByText("New version from")).toBeVisible();
  await expect(page.getByText("0 of 3 shops")).toBeVisible();
  await see("10.13");
  expect((await given.mail(ANA, "agreement_changes")).text).toContain("Payouts come on Thursdays.");

  await given.ask("feesUntil", { shop: "blue-door", until: "2027-06-01" });
  await workAs(page, given, stand.url, "ana", "/open/agreement");
  await expect(page.getByText("You keep photos for 30 days.")).toBeVisible();
  // Above the terms: what she pays today, and when her time as an early partner is over.
  await expect(page.getByRole("heading", { name: "What you pay today" })).toBeVisible();
  await expect(page.getByText(/^20% on a customer’s first order that we bring, 10% on repeat/)).toBeVisible();
  await expect(page.getByText(/^From Jun 1, 2027: 25% on a customer’s first order/)).toBeVisible();
  await see("6.7");
});

test("a helper reads the fees and changes nothing", {
  annotation: only("A helper of ours sees no button that changes a fee."),
}, async ({ page, given, stand }) => {
  await workAsUs(page, given, stand.url, "/fees", "jamie");
  await expect(title(page)).toHaveText("Fees");
  await expect(page.getByRole("button", { name: "New plan" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New version" })).toHaveCount(0);
});

test("the discount on a first order: another amount, then off", { tag: "@s99" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/discounts");
  await expect(page.getByText(/^\$3\.00 off since/)).toBeVisible();
  await see("10.14");
  const rule = page.getByRole("region", { name: "First order at a roaster" });
  await page.getByLabel("Amount off").fill("4");
  // Another amount is another start. The first possible day stands there.
  await expect(page.getByLabel("Starts")).toHaveValue("2027-04-15");
  await page.getByLabel("Ends (optional)").fill("2027-04-10");
  await rule.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("It would end before it starts.")).toBeVisible();
  await page.getByLabel("Ends (optional)").fill("2027-05-31");
  await rule.getByRole("button", { name: "Save" }).click();
  await expect(
    page.getByText("$4.00 off since Apr 15, until May 31. We pay it, not the roaster."),
  ).toBeVisible();
  await press(page, "Turn it off");
  await expect(page.getByText("Nobody gets a discount today. We pay it, not the roaster.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Turn it on" })).toBeVisible();
});

test("somebody new gets in, and somebody else goes", async ({ page, given, stand, see }) => {
  await workAsUs(page, given, stand.url, "/staff");
  await see("10.17");
  await press(page, "Add someone");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name").fill("Lena Ode");
  await sheet.getByRole("button", { name: "Add" }).click();
  await expect(sheet.getByText("An email like name@example.com.")).toBeVisible();
  await sheet.getByLabel("Email").fill("lena@eightblocks.example");
  await sheet.getByRole("button", { name: "Add" }).click();
  await expect(page.getByText(/^Lena Ode is on the list\. Tell them to sign in/)).toBeVisible();
  await expect(page.getByText("Not yet").locator(visible)).toBeVisible();

  await page.getByRole("button", { name: "Edit Mike Son" }).locator(visible).click();
  await sheet.getByRole("button", { name: "Take off the list" }).click();
  await sheet.getByRole("button", { name: "Take them off" }).click();
  await expect(sheet.getByText("Somebody has to be left who may do everything.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();

  await page.getByRole("button", { name: "Edit Jamie Cole" }).locator(visible).click();
  await sheet.getByRole("button", { name: "Their device is lost" }).click();
  await sheet.getByRole("button", { name: "Forget it" }).click();
  await expect(page.getByText("The passkeys of Jamie Cole are gone.")).toBeVisible();
  // The log knows all of it.
  await expect(page.getByText(/Jamie Cole: passkey forgotten/).locator(visible)).toBeVisible();
  await expect(page.getByText(/Lena Ode: added, answers customers/).locator(visible)).toBeVisible();
  await see("10.17");
});

test("a bad day: no new orders, and a line on every page", { tag: "@s100" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/switches");
  await see("10.22");
  await page.getByRole("switch", { name: "Take new orders" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Switch it off" }).click();
  await expect(sheet.getByText("Say why, in one line.")).toBeVisible();
  await sheet.getByLabel("Why").fill("The card company is down");
  await sheet.getByRole("button", { name: "Switch it off" }).click();
  await expect(page.getByRole("switch", { name: "Take new orders" })).not.toBeChecked();
  await expect(
    page.getByText(/^Off since today, 9:12 am, by Mike\. “The card company is down”/),
  ).toBeVisible();
  await page.getByLabel("Message on every page").fill("Card payments do not work right now");
  await press(page, "Show the message");
  await expect(page.getByRole("button", { name: "Take it down" })).toBeVisible();
  await see("10.22");

  await page.goto("/");
  await expect(page.getByText("Card payments do not work right now")).toBeVisible();
  await expect(page.getByText(/^Closed for a moment: we take no new orders/)).toBeVisible();
  await addToBag(page, GUJI);
  await page.goto("/checkout");
  await expect(title(page)).toHaveText("Closed for a moment");
  await expect(page.getByRole("button", { name: /Pay/ })).toHaveCount(0);

  await page.goto("/admin/switches");
  await page.getByRole("switch", { name: "Take new orders" }).click();
  await expect(page.getByRole("switch", { name: "Take new orders" })).toBeChecked();
});

test("the books differ: explained, booked, and the payouts go on", { tag: "@s98" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order({
    email: "dana@example.com",
    ship: ["cedar-and-sons"],
    lines: [
      { coffee: "blue-door/ethiopia-guji-hambela" },
      { coffee: "cedar-and-sons/colombia-pink-bourbon" },
    ],
  });
  await given.ask("booksDiffer", { day: "2027-04-14" });
  await workAsUs(page, given, stand.url, "/money");
  await expect(page.getByText("Our books and Stripe differ, so no payout leaves")).toBeVisible();
  await expect(page.getByText(/Blue Door Roasters \$16\.\d\d, ours \$1\.40/).locator(visible)).toBeVisible();
  await see("10.15");
  await page.getByRole("button", { name: "Explain it, Wed, Apr 14" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Book $5.00 as our own cost").check();
  await sheet.getByLabel("What was it?").fill("Mike gave $5 back at Stripe by hand");
  await sheet.getByRole("button", { name: "It is explained" }).click();
  await expect(page.getByText("Explained. Payouts go on.")).toBeVisible();
  await expect(page.getByText("Books balance")).toBeVisible();
  await expect(page.getByText("Put right", { exact: true }).locator(visible)).toBeVisible();

  await page.getByLabel("Order number").fill(number.toLowerCase());
  await press(page, "Find");
  await expect(title(page)).toHaveText("Money");
  await expect(page.getByRole("heading", { name: `Everything about ${number}` })).toBeVisible();
  await expect(page.getByText("Put right", { exact: true })).toHaveCount(0);
  await see("10.15");

  await press(page, "Export for the accountant");
  const file = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download the file" }).click();
  expect((await file).suggestedFilename()).toBe("books-2027-04.csv");
});

test("a rule of the city: more is at once, less waits for a letter", { tag: "@s99" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/cities");
  await expect(title(page)).toHaveText("Cities");
  await see("10.16");
  const edit = (name: string) => page.getByRole("button", { name: `Edit: ${name}` }).locator(visible);
  const sheet = page.getByRole("dialog");
  await edit("A bag waits for pickup").click();
  await sheet.getByLabel("Days").fill("9");
  await see("10.16");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("9 days", { exact: true }).locator(visible)).toBeVisible();
  await edit("Report a problem").click();
  await sheet.getByLabel("Days after getting the coffee").fill("10");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText(/First write to everybody with an account/)).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  await edit("Notices that can wait").click();
  await sheet.getByLabel("Until").fill("30");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("From 15 to 23, please.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  // Every page says the new number.
  await page.goto("/shipping-and-pickup");
  await expect(page.getByText(/We hold your coffee for 9 days from the day it is ready/)).toBeVisible();
});

test("a letter about our terms, and both pages say so", {
  annotation: only("A shop that answers a letter about the terms, on its page and on ours."),
  tag: "@s99",
}, async ({ page, given, stand, see }) => {
  await workAsUs(page, given, stand.url, "/fees");
  await press(page, "Something changes");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Write to everybody" }).click();
  await expect(sheet.getByText("Write what is different, one line for each change.")).toBeVisible();
  await sheet.getByLabel("What is different").fill("You can report a problem for 10 days, not 14.");
  await see("10.13");
  await sheet.getByRole("button", { name: "Write to everybody" }).click();
  await expect(page.getByText("They change on")).toBeVisible();
  await page.goto("/terms");
  await expect(page.getByText("Something changes on May 15, 2027")).toBeVisible();
  await expect(page.getByText("You can report a problem for 10 days, not 14.")).toBeVisible();
});

test("a new city, a town with its tax, and next year without mail", { tag: "@s99" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/cities", "mike");
  await press(page, "Add a city");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name").fill("Milwaukee");
  await sheet.getByLabel("Town in its middle").fill("Milwaukee");
  await sheet.getByLabel("State").fill("WI");
  await sheet.getByLabel("ZIP").fill("99999");
  await sheet.getByLabel("Time zone").selectOption({ label: "Central" });
  await sheet.getByRole("button", { name: "Add it" }).click();
  await expect(sheet.getByText("We do not know this ZIP code.")).toBeVisible();
  await sheet.getByLabel("ZIP").fill("53202");
  await sheet.getByRole("button", { name: "Add it" }).click();
  await expect(page.getByText("Milwaukee still needs")).toBeVisible();
  await expect(page.getByText("The sales tax rules of its state, with a source")).toBeVisible();
  await expect(page.getByRole("heading", { name: "The rules of Milwaukee" })).toBeVisible();
  await see("10.16");

  await press(page, "Add a town");
  await sheet.getByLabel("Town").fill("Evanston");
  await sheet.getByLabel("State").fill("IL");
  await sheet.getByLabel("Coffee beans, in percent").fill("2.50");
  await sheet.getByLabel("Everything else, in percent").fill("10.50");
  await sheet.getByRole("button", { name: "Save the rates" }).click();
  await expect(sheet.getByText(/Paste the address of the page of the state/)).toBeVisible();
  await sheet.getByLabel("Where it says so").fill("https://tax.illinois.gov/rates");
  await sheet.getByRole("button", { name: "Save the rates" }).click();
  await expect(page.getByText("Evanston is saved. Every page counts with it now.")).toBeVisible();
  await page.getByRole("button", { name: "Look up Chicago, IL" }).locator(visible).click();
  await sheet.getByRole("button", { name: "It is still the same" }).click();
  await expect(page.getByText("Chicago is still the same. That is written down for today.")).toBeVisible();

  await press(page, "Fill in 2028");
  await expect(page.getByText("2028 is empty")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Take out Christmas, Dec 25, 2028" })).toBeVisible();
});
