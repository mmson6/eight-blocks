import path from "node:path";
import { countPrints, DOOR, GUJI, open, press, RWANDA, title, workAs } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// Days, hours, the page and the links of a shop (Web 8.6 to 8.10, 8.18, 8.19, 8.25).

const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");
const dana = { email: DANA, name: "Dana Kim", lines: [{ coffee: GUJI }] };

test("a roast day changes, and customers read it", { tag: "@s64" }, async ({ page, given, stand, see }) => {
  await given.order(dana);
  await workAs(page, given, stand.url, "ana", "/days");
  await expect(page.getByText("Roasts Tue, Apr 20").first()).toBeVisible();
  await see("8.6");
  await open(page, "Edit Thursday");
  await expect(title(page)).toHaveText("Thursday");
  await page.getByLabel("Orders close, time").selectOption({ label: "4:00 pm" });
  await expect(page.getByText(/Order by Wed, Apr 21, 4:00 pm/)).toBeVisible();
  await page.getByLabel(/^Most bags for Eight Blocks/).fill("30");
  await expect(page.getByText(/^30 bags of 12 oz are about 2\d lb of green/)).toBeVisible();
  await see("8.18");
  await press(page, "Save");
  await expect(title(page)).toHaveText("Roast days");
  await expect(
    page
      .getByText(/Wed, 4:00 pm/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();

  await open(page, "Add Saturday");
  await page.getByRole("checkbox", { name: "Brazil Cerrado" }).check();
  await press(page, "Save");
  await expect(page.getByRole("link", { name: "Edit Saturday" })).toBeVisible();
  await page.goto("/chicago/coffee/blue-door/brazil-cerrado");
  await expect(page.getByText("Roasts Saturday, April 17").first()).toBeVisible();

  // Somebody ordered from Tuesday, so it cannot simply end.
  await page.goto(`${DOOR}/days/tuesday`);
  await press(page, "Stop roasting on Tuesdays");
  await expect(page.getByText(/Tue, Apr 20 has 1 order\./)).toBeVisible();
  await page.goto(`${DOOR}/days/saturday`);
  await press(page, "Stop roasting on Saturdays");
  await expect(page.getByRole("link", { name: "Add Saturday" })).toBeVisible();
});

test("a whole roast moves, and each customer gets one email", { tag: "@s64" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await given.order(dana);
  await given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: RWANDA }] });
  await workAs(page, given, stand.url, "ana", "/days");
  await open(page, "Move a whole roast");
  // The next roast of the shop is the Thursday one of today's week, or Tuesday. Take Tuesday.
  await page.goto(`${DOOR}/roasts/2027-04-20/move`);
  await expect(title(page)).toHaveText("Move Tuesday’s roast");
  await expect(page.getByText("2 orders, 2 bags")).toBeVisible();
  await page.getByLabel("To", { exact: true }).selectOption({ label: "Wed, Apr 21" });
  await expect(page.getByText("Thu, Apr 22, 10:00 am")).toBeVisible();
  await see("8.19");
  await press(page, "Move it and tell 2 people");
  await expect(title(page)).toContainText("Wed, Apr 21");
  await seeMail("5.38", DANA, "roast_moved");
  await seeMail("5.38", "lee@example.com", "roast_moved");
});

test("closed for some days, and one roast more before them", { tag: "@s64" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.order(dana);
  await workAs(page, given, stand.url, "ana", "/days/off");
  await page.getByLabel("From", { exact: true }).fill("2027-04-19");
  await page.getByLabel("To", { exact: true }).fill("2027-04-21");
  await expect(page.getByText("One roast has orders")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save" })).toBeDisabled();
  await page.getByLabel("From", { exact: true }).fill("2027-05-03");
  await page.getByLabel("To", { exact: true }).fill("2027-05-05");
  await page.getByLabel(/^Reason/).fill("Spring break");
  await expect(page.getByText("One roast is affected")).toBeVisible();
  await see("8.10");
  await press(page, "Save");
  await expect(page.getByText("Spring break")).toBeVisible();

  await open(page, "One extra roast");
  await page.getByLabel("On which day").fill("2027-04-24");
  await page.getByRole("checkbox", { name: "House Espresso" }).check();
  await press(page, "Add this roast");
  await expect(page.getByRole("heading", { name: "Extra roasts" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Sat, Apr 24/ })).toBeVisible();
  await press(page, "Remove Spring break");
  await expect(page.getByText("Spring break")).toBeHidden();
});

test("hours, words and photos of the page", async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/pickup");
  await see("8.7");
  await press(page, "Change the hours");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("checkbox", { name: "Tuesday" }).check();
  await sheet.getByLabel("Tuesday, from", { exact: true }).selectOption({ label: "7:00 am" });
  await sheet.getByLabel("Tuesday, until", { exact: true }).selectOption({ label: "12:00 pm" });
  await sheet.getByRole("button", { name: "Add a break on Friday" }).click();
  await see("8.7");
  await sheet.getByRole("button", { name: "Use these hours" }).click();
  await expect(page.getByRole("cell", { name: "7:00 am to 12:00 pm" })).toBeVisible();
  await page.getByLabel(/^What to tell people/).fill("Ring the bell at the blue door.");
  await press(page, "Save");
  await expect(page.getByText("Saved. Your page has it now.")).toBeVisible();

  await page.goto(`${DOOR}/page`);
  await see("8.8");
  await page.getByLabel("About you").fill("We roast on Milwaukee Avenue, twice a week.");
  await press(page, "Save");
  await expect(page.getByText("Saved. Your page has it now.")).toBeVisible();
  const more = page.getByRole("list", { name: "More photos" });
  const before = await more.getByRole("img").count();
  await more.locator('input[type="file"]').setInputFiles(PHOTO);
  await expect(more.getByRole("img")).toHaveCount(before + 1);
  await more.getByRole("button", { name: `Remove photo ${before + 2}` }).click();
  await expect(more.getByRole("img")).toHaveCount(before);
  await open(page, "See it as a customer");
  await expect(page.getByText("We roast on Milwaukee Avenue, twice a week.").first()).toBeVisible();
  await expect(page.getByText(/Tue/).first()).toBeVisible();
});

test("the counter card, the own customers and the roaster", { tag: "@s51" }, async ({
  page,
  given,
  stand,
  see,
  context,
}) => {
  const prints = await countPrints(page);
  await workAs(page, given, stand.url, "ana", "/links");
  await expect(page.getByRole("img", { name: /^A code that opens/ })).toBeVisible();
  await see("8.9");
  await press(page, "Print the card, letter size");
  await press(page, "Just the QR code");
  await press(page, "Bag stickers");
  expect(await prints()).toBe(3);
  await press(page, "Add a list");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Emails").fill("dana@example.com, not an email\nlee@example.com\nHana, no address");
  await sheet.getByRole("button", { name: "Add 2 customers" }).click();
  await expect(sheet.getByText(/^2 customers added/)).toBeVisible();
  await expect(sheet.getByText("1 line had no email address, so nobody was added for it.")).toBeVisible();
  await sheet.getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("On your list")).toBeVisible();

  await page.goto(`${DOOR}/machine`);
  await see("8.25");
  await page.getByLabel(/^Least in one batch/).fill("30");
  await press(page, "Save");
  await expect(page.getByText("The smallest batch is larger than the largest one.")).toBeVisible();
  await page.getByLabel(/^Least in one batch/).fill("8");
  await press(page, "Save");
  await expect(page.getByText("Saved. The roast plan uses it now.")).toBeVisible();

  // The short address of the card leads to the page of the shop.
  await context.clearCookies();
  await page.goto("/bluedoor?qr");
  await expect(title(page)).toHaveText("Order here and skip the line.");
});
