import { readFile } from "node:fs/promises";
import { only } from "../src/lists";
import { countPrints, DOOR, open, press, title, workAs } from "../src/shop";
import { expect, type Page, test } from "../src/test";

// The review: what a roastery kept, where the money went, and what to do about it (Web 15.1 to 15.12). Blue Door knows
// its numbers of two years and a half. It is Thursday, April 15, 2027.

const ANA = "ana@bluedoorroasters.example";
const first = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();
const tab = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).first().click();

test.beforeEach(async ({ given }) => {
  await given.ask("business");
});

test("the week: what was kept, and three things to do", { tag: "@s78" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/review");
  await expect(title(page)).toHaveText("You kept $1,008 last week");
  await expect(page.getByRole("heading", { name: "Three things for this week" })).toBeVisible();
  await see("15.1");

  // Every chart is also a table.
  await page.getByRole("button", { name: "Table", exact: true }).first().click();
  await expect(page.getByRole("table").filter({ visible: true }).first()).toBeVisible();

  // A quiet answer, and it can be taken back.
  await press(page, /^Not now: Rwanda/);
  await press(page, /^Undo/);
  await expect(page.getByRole("button", { name: /^Not now: Rwanda/ })).toBeVisible();

  await page.getByRole("link", { name: "The week before" }).click();
  await expect(title(page)).toHaveText("You kept $1,046");
  await page.getByRole("link", { name: "The week after" }).click();
  await expect(title(page)).toHaveText("You kept $1,008 last week");

  await press(page, "Send to Mia");
  await expect(page.getByText("Sent to Mia")).toBeVisible();
  const mail = await given.mail("mia@bluedoorroasters.example", "look_at_this");
  expect(mail.text).not.toContain("$");

  // What cannot wait is told in the morning, once.
  await given.clock({ to: "2027-04-16T14:12:00Z" });
  await given.mail(ANA, "order_green");
  await given.mail(ANA, "tax_date");
  await given.mail(ANA, "cash_low");
});

test("a repair eats a week", { tag: "@s79" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/costs/add");
  await page.getByLabel("Amount").fill("2,400");
  await page.getByLabel("Paid on").fill("2027-04-08");
  await page.getByLabel("Paid to").fill("Roaster Parts Co.");
  await page.getByLabel("For", { exact: true }).selectOption({ label: "Repairs" });
  await press(page, "Save");
  await expect(title(page)).toHaveText(/^You paid/);
  await page.goto(`${DOOR}/review`);
  await expect(title(page)).toHaveText(/^Last week cost you \$1,\d{3}$/);
  await see("15.12");
});

test("the month, with a look back and a print", async ({ page, given, stand, see }) => {
  const prints = await countPrints(page);
  await workAs(page, given, stand.url, "ana", "/review/month");
  await expect(title(page)).toHaveText("March left you $3,715");
  await see("15.2");
  await page.getByLabel("What to change").fill("Fewer bags of Decaf on Thursdays.");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved. We bring both back on May 3.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("What to change")).toHaveValue("Fewer bags of Decaf on Thursdays.");
  await open(page, "PDF");
  await expect(first(page, "$3,715")).toBeVisible();
  await press(page, "Print");
  expect(await prints()).toBe(1);
});

test("sales, one coffee, and a note on the line of time", { tag: ["@s79", "@s81"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/review/sales");
  await expect(title(page)).toHaveText("Sales are up 20% on a year ago");
  await see("15.3");
  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "CSV", exact: true }).click();
  const text = await readFile(await (await waiting).path(), "utf8");
  expect(text.trim().split("\r\n").length).toBeGreaterThan(13);

  await open(page, "Add a note");
  await expect(title(page)).toHaveText("Add a note");
  await press(page, "Save");
  await expect(page.getByText("A few words are enough.")).toBeVisible();
  await page.getByLabel("What happened?").fill("A food writer was here.");
  await page.getByLabel("When").fill("2027-04-06");
  await see("15.11");
  await press(page, "Save");
  await expect(title(page)).toHaveText(/^Sales are up/);
  await expect(first(page, "A food writer was here.")).toBeVisible();

  await page.getByRole("link", { name: "Ethiopia Guji Hambela" }).filter({ visible: true }).first().click();
  await expect(title(page)).toHaveText("Guji leaves you $407 a week");
  await see("15.4");
});

test("what a bag leaves, and where its price goes", { tag: "@s80" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/review/bags");
  await expect(title(page)).toHaveText("Each bag leaves you $11 to $16");
  await see("15.5");
  await press(page, "Eight Blocks");
  await expect(page.getByRole("button", { name: "Eight Blocks", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("link", { name: "House Espresso" }).filter({ visible: true }).first().click();
  await expect(title(page)).toHaveText("Where the price of a bag goes");
  await see("15.6");
  await press(page, "Brazil");
  await expect(first(page, /Brazil/)).toBeVisible();
  await page.goBack();
});

test("regulars who went quiet, and a few words to one of them", { tag: "@s86" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/review/customers");
  await expect(title(page)).toHaveText("Three of four who scan your card come back");
  await see("15.7");
  await open(page, "Write to Nora Bell");
  await expect(title(page)).toHaveText(/Nora/);
  await see("15.8");
  await page.getByLabel("Your message").fill("The Rwanda you like is back until the end of April.");
  await press(page, /^Send/);
  await expect(page.getByText(/Sent/).filter({ visible: true }).first()).toBeVisible();
});

test("how it is worked out, and a goal", { tag: ["@s79", "@s92"] }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/review");
  await open(page, "How is this worked out?");
  await expect(title(page)).toHaveText("How “kept” is worked out");
  await see("15.9");
  await page.goto(`${DOOR}/review`);
  await tab(page, "Goal");
  await expect(title(page)).toHaveText("$280 a week to go");
  await see("15.10");
  await press(page, "Change the goal");
  await page.getByLabel("What you want to keep in a week").fill("900");
  await press(page, "Save");
  await expect(page.getByText("You are there", { exact: true })).toBeVisible();
});

test("what Eight Blocks is worth", { tag: "@s51" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/review/eightblocks");
  await expect(title(page)).toHaveText("Eight Blocks brought you $818 in four weeks");
  await see("9.3");
});

test("staff see the review only when the owner lets them, and nothing else", {
  annotation: only("Staff read no numbers before the owner allows it."),
}, async ({ page, given, stand }) => {
  await workAs(page, given, stand.url, "jamie", "/review");
  await expect(title(page)).toHaveText("There is no page here.");
  await expect(page.getByRole("link", { name: "Review", exact: true })).toHaveCount(0);
});

test("an example for everybody", {
  annotation: only("The example shows nobody's orders and asks for nothing."),
}, async ({ page }) => {
  await page.goto("/for-roasteries");
  await page.getByRole("link", { name: "See an example" }).click();
  await expect(title(page)).toHaveText(/^You kept \$[\d,]+ last week$/);
  await expect(page.getByRole("button", { name: /^Not now/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^See the order/ })).toHaveCount(0);
});
