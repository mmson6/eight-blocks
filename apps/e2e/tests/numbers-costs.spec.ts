import path from "node:path";
import { openLink } from "../src/letters";
import { countPrints, DOOR, open, press, title, workAs } from "../src/shop";
import { expect, type Page, test } from "../src/test";

// What the shop costs, and what it owes: receipts, regular costs, the sales tax return, the income tax, the folder for
// the accountant (Web 17.1 to 17.8). It is Thursday, April 15, 2027. The return for January to March is due on Tuesday.

const ANA = "ana@bluedoorroasters.example";
const RECEIPT = path.resolve(import.meta.dirname, "../../../assets/demo/receipt.jpg");
const first = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();
const link = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name }).filter({ visible: true }).first();

test.beforeEach(async ({ given }) => {
  await given.ask("business");
});

test("where the money went, and one more payment", { tag: "@s87" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/costs?month=2027-03");
  await expect(title(page)).toHaveText("You paid $11,153 in March");
  await see("17.1");
  await open(page, "Add a cost");
  await press(page, "Save");
  await expect(page.getByText("Who got the money?")).toBeVisible();
  await page.getByLabel("Amount").fill("148.20");
  await page.getByLabel("Paid on").fill("2027-04-14");
  await page.getByLabel("Paid to").fill("Ace Hardware");
  await page.getByLabel("For", { exact: true }).selectOption({ label: "Repairs" });
  await see("17.2");
  await press(page, "Save");
  await expect(title(page)).toHaveText(/^You paid \$[\d,]+ in April/);
  await link(page, "Ace Hardware").click();
  await expect(page.getByLabel("Amount")).toHaveValue(/148\.20/);
  await press(page, "Take it off the list");
  await expect(title(page)).toHaveText(/^You paid/);
  await expect(page.getByRole("link", { name: "Ace Hardware" })).toHaveCount(0);
});

test("a photo of a receipt finds its payment", { tag: "@s87" }, async ({ page, given, stand, see }) => {
  await given.ask("receipt", {
    paidTo: "Corner Hardware",
    paidOn: "2027-04-13",
    cents: 6480,
    category: "repairs",
  });
  await workAs(page, given, stand.url, "ana", "/costs/receipt");
  await expect(title(page)).toHaveText("A photo of a receipt");
  await page.locator('input[type="file"]').setInputFiles(RECEIPT);
  await expect(page).toHaveURL(/\/costs\/receipts\//);
  await expect(title(page)).toHaveText("Check what we read");
  await expect(first(page, "Corner Hardware")).toBeVisible();
  await expect(first(page, "$64.80")).toBeVisible();
  await see("17.3");
  await open(page, "Add it to the costs");
  await expect(page.getByLabel("Paid to")).toHaveValue("Corner Hardware");
  await expect(page.getByLabel("Amount")).toHaveValue(/64\.80/);
  await press(page, "Save");
  await expect(title(page)).toHaveText(/^You paid \$[\d,]+ in April/);
  await expect(link(page, "Receipt of Corner Hardware")).toBeVisible();

  // The same picture again: it says what it is, and it is not counted twice.
  await page.goto(`${DOOR}/costs/receipt`);
  await page.locator('input[type="file"]').setInputFiles({
    name: "holiday.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("not a receipt"),
  });
  await expect(first(page, /picture|PDF/)).toBeVisible();
});

test("a paper in euros: nothing is filled in as dollars", { tag: "@s87" }, async ({ page, given, stand }) => {
  await given.ask("receipt", {
    paidTo: "Importatori Verdi",
    paidOn: "2027-04-13",
    cents: 91_080,
    currency: "EUR",
    category: "green",
    green: [{ name: "Colombia Huila", pounds: 132, centsPerLb: 690 }],
  });
  await workAs(page, given, stand.url, "ana", "/costs/receipt");
  await page.locator('input[type="file"]').setInputFiles(RECEIPT);
  await expect(page.getByText("This is not in dollars")).toBeVisible();
  await expect(first(page, "The paper says 910.80 EUR.")).toBeVisible();
  const paper = new URL(page.url()).pathname;
  await open(page, "The green arrived");
  await expect(page.getByLabel("Pounds")).toHaveValue("132");
  await expect(page.getByLabel("A pound")).toHaveValue("");
  await expect(page.getByText("The paper is in EUR. Type it in dollars.")).toBeVisible();
  await page.goto(paper);
  await open(page, "Add it to the costs");
  await expect(page.getByLabel("Paid to")).toHaveValue("Importatori Verdi");
  await expect(page.getByLabel("Amount")).toHaveValue("");
  await expect(page.getByText("The paper says 910.80 EUR. How many dollars left your bank?")).toBeVisible();
});

test("an invoice by email waits as a receipt", { tag: "@s87" }, async ({ page, given, stand, seeMail }) => {
  await given.ask("receipt", {
    paidTo: "Midwest Green Importers",
    paidOn: "2027-04-12",
    cents: 68_640,
    category: "green",
  });
  await given.ask("letter", { papers: ["receipt", "logo"] });
  await workAs(page, given, stand.url, "ana", "/costs");
  await expect(first(page, /One receipt|A receipt|1 receipt/)).toBeVisible();

  // Mia forgot the paper, and hears it at once.
  await given.ask("letter", { from: "Mia <mia@bluedoorroasters.example>", papers: [] });
  const mail = await seeMail("5.81", "mia@bluedoorroasters.example", "no_paper_in_it");
  await workAs(page, given, stand.url, "mia", "/costs");
  await openLink(page, mail, "Send the paper");
  await expect(page.locator('input[type="file"]').first()).toBeAttached();
});

test("the rent goes up in June", { tag: "@s87" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/costs/regular");
  await expect(title(page)).toHaveText("The shop costs $1,100 a week");
  await see("17.4");
  await link(page, "Edit Rent").click();
  await page.getByLabel("Amount").fill("2,550");
  await page.getByLabel("The new amount is paid first on").fill("2027-06-01");
  await press(page, "Save");
  await expect(title(page)).toHaveText("The shop costs $1,100 a week");
  await expect(first(page, /\$2,550/)).toBeVisible();
  await open(page, "Add a regular cost");
  await page.getByLabel("What", { exact: true }).fill("Alarm");
  await page.getByLabel("For", { exact: true }).selectOption({ label: "Something else" });
  await page.getByLabel("Amount").fill("43");
  await page.getByLabel("Next time").fill("2027-05-03");
  await press(page, "Save");
  await expect(title(page)).toHaveText("The shop costs $1,109 a week");
});

test("the sales tax return: two days, the numbers, filed", { tag: "@s88" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const prints = await countPrints(page);
  await workAs(page, given, stand.url, "ana", "/tax");
  await expect(title(page)).toHaveText("$457, due on Tuesday");
  await press(page, "We were closed");
  await expect(page.getByText("Two counter days have no number")).toHaveCount(0);
  await see("17.5");

  await press(page, /^Ask for it: Oak Table Cafe/);
  await expect(page.getByLabel("Text")).toHaveValue(/Form CRT-61/);
  await press(page, "Close");
  await link(page, /^It is here: Oak Table Cafe/).click();
  await page.getByLabel("Signed on").fill("2027-04-14");
  await press(page, "Save");
  await expect(title(page)).toHaveText(/due on Tuesday$/);

  await open(page, "Print or PDF");
  await press(page, "Print");
  expect(await prints()).toBe(1);
  await page.goto(`${DOOR}/tax`);

  await open(page, "I filed it");
  await expect(title(page)).toHaveText("Filed?");
  await page.getByLabel("Confirmation number").fill("0-123-456-789");
  await see("17.6");
  await press(page, "Save");
  await expect(first(page, /0-123-456-789/)).toBeVisible();
  await expect(title(page)).not.toHaveText(/due on Tuesday$/);
});

test("the income tax, a little every week", { tag: "@s89" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/tax/income");
  await expect(title(page)).toHaveText("Put $252 aside this week");
  await see("17.7");
  await press(page, "I moved $252");
  await expect(title(page)).toHaveText("$252 is put aside for this week");
  await press(page, "Change the 25%");
  await page.getByLabel("Of what you keep").fill("30");
  await press(page, "Save");
  await expect(page.getByRole("button", { name: "Change the 30%" })).toBeVisible();
});

test("one folder for the accountant", { tag: "@s90" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/tax/year");
  await expect(title(page)).toHaveText("One folder for your accountant");
  await press(page, "Type them: miles and home office");
  await page.getByLabel("Miles driven for the shop").fill("1,240");
  await press(page, "Save");
  await expect(first(page, /1,240/)).toBeVisible();
  await see("17.8");
  const waiting = page.waitForEvent("download");
  await open(page, "Download the folder");
  expect((await waiting).suggestedFilename()).toMatch(/2026.*\.zip$/);
  await given.clock({ to: "2027-04-16T14:12:00Z" });
  expect((await given.mails(ANA)).length).toBeGreaterThan(0);
});

test("whoever does the taxes: every line of their menu opens, and everything on it", { tag: "@s90" }, async ({
  page,
  given,
  stand,
  see,
  small,
}) => {
  test.slow();
  await given.ask("change", {
    table: "roastery_member",
    where: { role: "manager" },
    set: { role: "accountant" },
  });
  await workAs(page, given, stand.url, "mia", "");
  await expect(title(page)).toHaveText(/^You kept/);
  if (small) {
    await open(page, "Menu");
    await expect(title(page)).toHaveText("Menu");
    // Somebody to ask stands in every menu.
    await expect(link(page, /^Help/)).toBeVisible();
    await see("9.5");
  }
  // `see` opens every link that stands there. What is not for them has none.
  const pages = [
    ["15.1", "review"],
    ["15.13", "review/now"],
    ["15.2", "review/month"],
    ["15.3", "review/sales"],
    ["15.5", "review/bags"],
    ["15.7", "review/customers"],
    ["15.10", "review/goal"],
    ["16.1", "ahead"],
    ["16.2", "ahead/roasting"],
    ["16.4", "ahead/green"],
    ["16.11", "ahead/cash"],
    ["16.12", "ahead/what-if"],
    ["16.13", "ahead/seasons"],
    ["17.1", "costs"],
    ["17.4", "costs/regular"],
    ["17.5", "tax"],
    ["17.7", "tax/income"],
    ["17.8", "tax/year"],
    ["9.1", "payouts"],
  ] as const;
  for (const [id, at] of pages) {
    await page.goto(`${DOOR}/${at}`);
    await expect(title(page), at).not.toHaveText("There is no page here.");
    await see(id);
  }
});
