import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { DOOR, open, press, title, workAs } from "../src/shop";
import { expect, type Page, test } from "../src/test";

// The weeks ahead: what to roast, when to order green, and whether the money lasts (Web 16.1 to 16.13, 7.8, 7.9). It is
// Thursday, April 15, 2027, and the last day to order Guji is Monday.

const ANA = "ana@bluedoorroasters.example";
const first = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();
const link = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name }).filter({ visible: true }).first();

test.beforeEach(async ({ given }) => {
  await given.ask("business");
});

test("ten weeks at once, and how many bags to expect", { tag: "@s84" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/ahead");
  await expect(title(page)).toHaveText("One thing by Monday, one tight day");
  await see("16.1");
  await press(page, "Put it in my calendar");
  await press(page, "Make an address");
  const address = page.getByTestId("calendar-address");
  await expect(address).toHaveText(/\/calendar\/.+\.ics$/);
  const file = await page.request.get(new URL((await address.textContent()) ?? "").pathname);
  expect(file.headers()["content-type"]).toContain("text/calendar");
  const text = await file.text();
  expect(text).toContain("BEGIN:VCALENDAR");
  expect(text).not.toContain("$");
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Roasting", exact: true }).click();
  await expect(title(page)).toHaveText("Expect about 115 bags next week");
  await see("16.2");
  await open(page, "Add something");
  await expect(title(page)).toHaveText("What is coming?");
  await page.getByLabel("Name", { exact: true }).fill("Block party on Milwaukee Ave");
  await page.getByLabel("When").fill("2027-04-24");
  await page.getByLabel("How many bags").fill("30");
  await expect(page.getByText("What this changes")).toBeVisible();
  await see("16.3");
  await press(page, "Save");
  await expect(title(page)).toHaveText("Expect about 145 bags next week");
  await link(page, "Edit Block party on Milwaukee Ave").click();
  await press(page, "Take it out");
  await expect(title(page)).toHaveText("Expect about 115 bags next week");
});

test("green: ordered, on its way, on the shelf", { tag: "@s82" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/ahead/green");
  await expect(title(page)).toHaveText("Order Guji by Monday");
  await see("16.4");
  await open(page, "Open the order of Guji");
  await expect(title(page)).toHaveText("Three bags of Guji");
  await see("16.5");
  await press(page, /^I ordered it/);
  await expect(title(page)).not.toHaveText("Order Guji by Monday");
  await expect(first(page, /on (its|the) way/i)).toBeVisible();

  await open(page, "Green arrived");
  await expect(title(page)).toHaveText("Green arrived");
  await expect(page.getByLabel("Pounds")).toHaveValue(/^\d+$/);
  await page.getByLabel("A pound", { exact: true }).fill("7.90");
  await expect(first(page, /Beans now cost/)).toBeVisible();
  await see("16.8");
  await press(page, "Save");
  await page.goto(`${DOOR}/ahead/green`);
  await link(page, "Open Ethiopia Guji Hambela").click();
  await expect(title(page)).toHaveText(/Guji/);
  await see("16.6");
});

test("staff count the shelf and weigh a batch, and see no money", { tag: "@s85" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "jamie", "/ahead/green/count");
  await expect(title(page)).toHaveText("Count what is on the shelf");
  await expect(page.getByText("$")).toHaveCount(0);
  await page.getByLabel("Ethiopia Guji Hambela, counted, in pounds").fill("88");
  await page.getByLabel("Brazil Cerrado, counted, in pounds").fill("400");
  await see("16.7");
  await press(page, "Save the count");
  await expect(first(page, /Saved|counted/i)).toBeVisible();

  await page.goto(`${DOOR}/roasts/weigh`);
  await expect(title(page)).toHaveText("Weigh a batch");
  await page.getByLabel("Green in").fill("22");
  await page.getByLabel("Roasted out").fill("17.4");
  await see("16.10");
  await press(page, "Save, next batch");
  await expect(page.getByText(/lost 20\.9%, more than it usually does/)).toBeVisible();
  // The next batch is mostly as large as this one.
  await expect(page.getByLabel("Green in")).toHaveValue("22");
  await expect(page.getByLabel("Roasted out")).toHaveValue("");
  await given.clock({ minutes: 5 });
  const mail = await given.mail(ANA, "batch_lost");
  expect(mail.text).not.toContain("$");

  await workAs(page, given, stand.url, "ana", "/roasts/log");
  await expect(title(page)).toHaveText("Roast log");
  await see("16.9");
  await page.getByRole("button", { name: "Write why" }).first().click();
  await page.getByLabel("What happened?").fill("The scale was off.");
  await press(page, "Save");
  await expect(first(page, "The scale was off.")).toBeVisible();

  // The other way out of the email knows which roast it is about, or an owner would stop another one.
  await openLink(page, mail, "Stop this batch");
  await expect(title(page)).toHaveText("Stop a batch");
  await expect(page).toHaveURL(/roasted=2027-04-15/);
  await expect(page.getByText(/^Nobody has this roast from here/)).toBeVisible();
  await open(page, "Choose another roast");
  await expect(page.getByText(/^Nobody has this roast/)).toHaveCount(0);

  // An order for green without saying which one leads to the list of all.
  await page.goto(`${DOOR}/ahead/green/order`);
  await expect(page).toHaveURL(new RegExp(`${DOOR}/ahead/green$`));
});

test("the money until the end of June, and a tight day", { tag: "@s83" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/ahead/cash");
  await expect(title(page)).toHaveText("Enough, but May 1 is tight");
  await see("16.11");
  await page.getByRole("switch", { name: /^Pay for Brazil when it arrives/ }).click();
  await expect(title(page)).not.toHaveText("Enough, but May 1 is tight");
  await page.reload();
  await press(page, "Update the balance");
  await page.getByLabel("In the bank this morning").fill("9,800");
  await press(page, "Save");
  await expect(title(page)).toHaveText(/^Enough/);
  await expect(first(page, "$9,800")).toBeVisible();
});

test("what if, in your own browser", {
  annotation: only("The page calculates by itself as the price moves."),
  tag: "@s81",
}, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/ahead/what-if");
  await expect(title(page)).toHaveText("What if?");
  await see("16.12");
  const keep = page.getByRole("status").filter({ hasText: "You would keep" });
  await expect(keep).toContainText("+$12 a week");
  const price = page.getByRole("slider", { name: /^Price of a 12 oz bag/ });
  await price.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("+$1.50")).toBeVisible();
  await expect(keep).toContainText("+$59 a week");
  await press(page, "Start again");
  await expect(keep).toContainText("The same as now");
});

test("the seasons, and a word two weeks before", {
  annotation: only("The switch for this message is kept."),
  tag: "@s84",
}, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/ahead/seasons");
  await expect(title(page)).toHaveText("December sells over a third more");
  await see("16.13");
  const tell = page.getByRole("switch", { name: /^Tell me two weeks before/ });
  const was = await tell.getAttribute("aria-checked");
  await tell.click();
  await expect(tell).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
  await page.reload();
  await expect(tell).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
});
