import { readFile } from "node:fs/promises";
import path from "node:path";
import { only } from "../src/lists";
import { DOOR, open, press, title, workAs } from "../src/shop";
import { expect, type Page, test } from "../src/test";

// What an owner corrects or takes back in the numbers: typed by mistake, called off, not a cost of the shop. And who else may
// look. It is Thursday, April 15, 2027.

const RECEIPT = path.resolve(import.meta.dirname, "../../../assets/demo/receipt.jpg");
const first = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();
const link = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name }).filter({ visible: true }).first();
const sendReceipt = async (page: Page) => {
  await page.goto(`${DOOR}/costs/receipt`);
  await page.locator('input[type="file"]').setInputFiles(RECEIPT);
  await expect(page).toHaveURL(/\/costs\/receipts\//);
};

test.beforeEach(async ({ given }) => {
  await given.ask("business");
});

test("a receipt that belongs to a payment, and one that is no cost at all", async ({
  page,
  given,
  stand,
}) => {
  await workAs(page, given, stand.url, "ana", "/costs");
  await sendReceipt(page);
  // The sample receipt is that of a repair in March, which was typed already.
  await press(page, "Yes, attach it");
  await expect(title(page)).toHaveText(/^You paid \$[\d,]+ in/);
  await given.ask("receipt", { paidTo: "Pizza Nova", paidOn: "2027-04-14", cents: 4210 });
  await sendReceipt(page);
  await expect(first(page, "Pizza Nova")).toBeVisible();
  await press(page, "It is no cost of the shop");
  await expect(title(page)).toHaveText(/^You paid \$[\d,]+ in/);
  await expect(page.getByText("Pizza Nova")).toHaveCount(0);
});

test("a regular cost and a note, typed by mistake", async ({ page, given, stand }) => {
  await workAs(page, given, stand.url, "ana", "/costs/regular/edit");
  await page.getByLabel("What", { exact: true }).fill("Storage room");
  await page.getByLabel("For", { exact: true }).selectOption({ label: "Something else" });
  await page.getByLabel("Amount").fill("80");
  await page.getByLabel("Next time").fill("2027-05-01");
  await press(page, "Save");
  await link(page, "Edit Storage room").click();
  await press(page, "Typed by mistake");
  await expect(title(page)).toBeVisible();
  await expect(page.getByRole("link", { name: "Edit Storage room" })).toHaveCount(0);

  await page.goto(`${DOOR}/review/note?on=2027-04-06&back=week`);
  await page.getByLabel("What happened?").fill("The street was closed.");
  await press(page, "Save");
  await expect(first(page, "The street was closed.")).toBeVisible();
  await link(page, "Change it").click();
  await press(page, "Take it away");
  await expect(title(page)).toBeVisible();
  await expect(page.getByText("The street was closed.")).toHaveCount(0);
});

test("green that never came, and what is known about a lot", async ({ page, given, stand }) => {
  await workAs(page, given, stand.url, "ana", "/ahead/green");
  await open(page, "Open the order of Guji");
  await press(page, /^I ordered it/);
  await expect(first(page, "On its way")).toBeVisible();
  await press(page, /^It is not coming: .*Guji/);
  await expect(title(page)).toHaveText("Order Guji by Monday");

  await link(page, "Open Ethiopia Guji Hambela").click();
  await open(page, "Edit");
  await page.getByLabel("Harvested").fill("December 2026");
  await press(page, "Save");
  await expect(first(page, /December 2026/)).toBeVisible();
});

test("a café with its certificate, an office with its bags, and one that is gone", async ({
  page,
  given,
  stand,
}) => {
  await workAs(page, given, stand.url, "ana", "/tax/buyer");
  await page.getByLabel("Who", { exact: true }).fill("Paulina Market Cafe");
  await page.getByRole("radio", { name: /^Yes, it is here/ }).check();
  await page.getByLabel("Signed on").fill("2027-04-01");
  await page.locator('input[type="file"]').setInputFiles(RECEIPT);
  await expect(page.getByText("receipt.jpg")).toBeVisible();
  await press(page, "Save");
  await link(page, "Edit Paulina Market Cafe").click();
  const paper = page.getByRole("link", { name: "Open the certificate" });
  await expect(paper).toBeVisible();
  // Behind this link lies a private file, and it opens only with a signature that runs out.
  await expect(paper).toHaveAttribute("href", /signed/);
  await press(page, "Does not buy anymore");
  await expect(page.getByRole("link", { name: "Edit Paulina Market Cafe" })).toHaveCount(0);

  await page.goto(`${DOOR}/tax/buyer`);
  await page.getByLabel("Who", { exact: true }).fill("Fulton Studio");
  await page.getByRole("radio", { name: /^They drink it/ }).check();
  await page.getByLabel(/^What they bought/).fill("310");
  await press(page, "Save");
  await expect(first(page, "Fulton Studio")).toBeVisible();
});

test("the income tax is paid, and the shelf of December is counted", async ({ page, given, stand }) => {
  await given.clock({ to: "2027-06-10T14:12:00Z" });
  await workAs(page, given, stand.url, "ana", "/tax/income");
  await page.getByRole("button", { name: "I paid it, due Jun 15" }).filter({ visible: true }).first().click();
  await page.getByLabel("Paid", { exact: true }).fill("1200");
  await press(page, "Save");
  await expect(first(page, /\$1,200/)).toBeVisible();

  await page.goto(`${DOOR}/tax/year`);
  await press(page, "Count the bags");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox").first().fill("12");
  await press(page, "Save the count");
  await expect(sheet).toBeHidden();
  await expect(first(page, /12 bags/)).toBeVisible();
});

test("staff see the review once the owner lets them, and only that", {
  annotation: only("Staff read no numbers before the owner allows it, and no costs after that."),
}, async ({ page, given, stand }) => {
  await given.clock({ to: "2027-04-19T12:20:00Z" });
  await workAs(page, given, stand.url, "jamie", "/review");
  await expect(title(page)).toHaveText("There is no page here.");
  await workAs(page, given, stand.url, "ana", "/team");
  await link(page, "Edit Jamie Ruiz").click();
  await page.getByRole("switch", { name: /^May see the Monday review/ }).click();
  await press(page, "Save");
  await workAs(page, given, stand.url, "jamie", "/review");
  await expect(title(page)).toHaveText(/last week$|The review/);
  await page.goto(`${DOOR}/costs`);
  await expect(title(page)).toHaveText("There is no page here.");
});

test("the list of regulars as a file", { annotation: only("The file has what the page shows.") }, async ({
  page,
  given,
  stand,
}) => {
  await workAs(page, given, stand.url, "ana", "/review/customers");
  const waiting = page.waitForEvent("download");
  await page.locator('a[href$="/review/customers/csv"]').click();
  const text = await readFile(await (await waiting).path(), "utf8");
  expect(text.trim().split("\r\n").length).toBeGreaterThan(3);
});
