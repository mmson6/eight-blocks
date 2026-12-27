import path from "node:path";
import { CEDAR, DOOR, GUJI, open, PINK, press, title, workAs } from "../src/shop";
import { DANA, expect, type Page, test } from "../src/test";

// What a shop or a customer takes away, calls off or corrects, one step behind the usual way (Web groups 4, 7, 8, 9).

const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");
const dana = { email: DANA, name: "Dana Kim" };
const seen = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();
const link = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name }).filter({ visible: true }).first();

test("the shelf: another order, a size less, a recipe less, and a coffee that nobody bought", {
  tag: "@s61",
}, async ({ page, given, stand }) => {
  await workAs(page, given, stand.url, "ana", "/coffees");
  await press(page, "Change the order on your page");
  await press(page, "Move Rwanda Nyamasheke up");
  await press(page, "Save the order");
  await expect(page.getByRole("button", { name: "Change the order on your page" })).toBeVisible();
  await expect(
    page
      .getByRole("link", { name: /^Edit / })
      .filter({ visible: true })
      .first(),
  ).toHaveAccessibleName("Edit Rwanda Nyamasheke");

  await link(page, "Edit House Espresso").click();
  await press(page, "Edit 2 lb");
  await press(page, "Take this size away");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit 2 lb" })).toHaveCount(0);

  await open(page, "Add a recipe");
  await page.getByLabel("With").selectOption("french_press");
  await page.getByLabel("Coffee, g").fill("30");
  await page.getByLabel("Water, g").fill("500");
  await page.getByRole("textbox", { name: "Step 1, at" }).fill("0:00");
  await page.getByRole("textbox", { name: "Step 1, what to do" }).fill("Pour all of the water");
  await press(page, "Save");
  await expect(page.getByText(/^French press, 30 g to 500 g/)).toBeVisible();
  await page.getByRole("list", { name: "Brew recipes" }).getByRole("link", { name: /^Edit/ }).click();
  await press(page, "Remove this recipe");
  await expect(title(page)).toHaveText("House Espresso");
  await expect(page.getByText(/^French press/)).toHaveCount(0);

  await press(page, "Archive");
  await page.getByRole("radio", { name: /^Delete it/ }).check();
  await press(page, "Delete");
  await expect(title(page)).toHaveText("Coffees");
  await expect(page.getByRole("link", { name: "Edit House Espresso" })).toHaveCount(0);

  await page.goto(`${DOOR}/coffees/things`);
  await page.getByLabel("What", { exact: true }).fill("Drip cone");
  await page.getByLabel("Price", { exact: true }).fill("22");
  await press(page, "Add it");
  await press(page, "Edit Drip cone");
  await press(page, "Take it away");
  await expect(page.getByRole("button", { name: "Edit Drip cone" })).toHaveCount(0);
});

test("we do not look at their own store any more", { tag: "@s57" }, async ({ page, given, stand }) => {
  await given.ask("store", { products: [{ name: "Peru La Coipa" }] });
  await workAs(page, given, stand.url, "ana", "/coffees/import");
  await page.getByLabel("Store address").fill("bluedoorroasters.example");
  await press(page, "Find my coffees");
  await page
    .getByLabel(/^Taste/)
    .filter({ visible: true })
    .first()
    .selectOption({ index: 1 });
  await press(page, /^Publish 1/);
  await expect(title(page)).toHaveText("Coffees");
  await page.goto(`${DOOR}/coffees/changed`);
  await page.getByRole("switch", { name: /^Look every night/ }).click();
  await expect(page.getByText("We do not look at your store at the moment.")).toBeVisible();
});

test("an invite is sent again and taken back, and a hand-over is stopped", { tag: "@s71" }, async ({
  page,
  given,
  stand,
}) => {
  await workAs(page, given, stand.url, "ana", "/team");
  await page.getByLabel("Email", { exact: true }).fill("sam@example.com");
  await press(page, "Send an invite");
  await expect(page.getByText(/The invite is on its way/)).toBeVisible();
  await press(page, "Send again to sam@example.com");
  await expect(page.getByRole("button", { name: "Sent to sam@example.com" })).toBeVisible();
  // At once, before the page knows the new invite: that one goes, too.
  await press(page, "Take it back, the invite of sam@example.com");
  await expect(page.getByRole("button", { name: /sam@example.com$/ })).toHaveCount(0);

  await open(page, "Hand over the roastery");
  await page.getByLabel("Email of the new owner").fill("lee@example.com");
  await press(page, "Hand over the roastery");
  await press(page, "No, stop it");
  await expect(page.getByLabel("Email of the new owner")).toBeVisible();
});

test("a whole roast is called off, and each customer chooses", { tag: ["@s18", "@s69"] }, async ({
  page,
  given,
  stand,
}) => {
  await given.order({ ...dana, lines: [{ coffee: GUJI }] });
  await workAs(page, given, stand.url, "ana", "/roasts/2027-04-20/move");
  await press(page, "Cancel this roast");
  await expect(title(page)).toBeVisible();
  // The plan opens with the next roast that is still there.
  await expect(page).toHaveURL(new RegExp(`${DOOR}/roasts(/2027-04-22)?$`));
  const mail = await given.mail(DANA, "cannot_make");
  expect(mail.text).toContain("take a full refund");
});

test("a new bag from the shelf, a yes, and a photo that helps to disagree", {
  tag: ["@s72", "@s74"],
}, async ({ page, given, stand }) => {
  const missing = async (email: string) => {
    const { number } = await given.order({ email, name: "Dana Kim", lines: [{ coffee: PINK }] });
    await given.until(number, "handed_over");
    await given.ask("report", { number, kind: "missing_bag", wants: "new_bag" });
    await workAs(page, given, stand.url, "theo", "/problems");
    await link(page, /^Open: A bag was missing/).click();
    await expect(title(page)).toHaveText("A bag was missing");
  };
  await missing(DANA);
  // A bag of this coffee stands on the shelf, so nobody has to wait for the next roast.
  await press(page, "I have one on the shelf");
  await expect(page.getByRole("button", { name: "I have one on the shelf" })).toHaveCount(0);
  await press(page, "That is right");
  await expect(page).toHaveURL(new RegExp(`${CEDAR}/problems$`));

  await missing("lee@example.com");
  await open(page, "I disagree");
  await page.getByLabel("What happened?").fill("Two bags were in the box.");
  await page.locator('input[type="file"]').setInputFiles(PHOTO);
  await expect(page.getByRole("button", { name: "Take photo 1 away" })).toBeVisible();
  await press(page, "Send");
  await expect(page.getByText("You disagreed", { exact: true })).toBeVisible();
});

test("somebody else’s address on an order, and a phone that was left behind", { tag: "@s39" }, async ({
  page,
  browser,
  given,
  stand,
}) => {
  const { number } = await given.order({
    email: "typo@example.com",
    name: "Lee Park",
    lines: [{ coffee: GUJI }],
  });
  const receipt = await given.mail("typo@example.com", "receipt");
  await page.goto(/href="[^"]*(\/receipt\/[^"]+\/not-me)"/.exec(receipt.html)?.[1] ?? "");
  await press(page, "Take my address off");
  await expect(page.getByText("Done. Your address is off this order.")).toBeVisible();
  await page.reload();
  await press(page, "Take my address off");
  await expect(page.getByText(/^This link was used before/)).toBeVisible();
  // The order itself goes on: somebody has paid for it.
  await workAs(page, given, stand.url, "ana", `/orders/${number}`);
  await expect(title(page)).toHaveText("Lee P.");

  await page.context().clearCookies();
  await given.signedIn(page.context(), stand.url, dana);
  const other = await browser.newContext();
  await given.signedIn(other, stand.url, dana);
  const phone = await other.newPage();
  await phone.goto(`${stand.url}/account`);
  await page.goto("/account");
  await press(page, "Sign out everywhere else");
  await expect(page.getByRole("button", { name: "Sign out everywhere else" })).toHaveCount(0);
  await phone.goto(`${stand.url}/account`);
  await expect(phone).toHaveURL(/\/signin/);
  await other.close();
});

test("a short address, once and for good", async ({ page, given, stand }) => {
  const ben = { email: "ben@example.com", name: "Ben Cole" };
  await given.ask("almostOpen", { listing: "halsted-street-coffee", ...ben });
  await given.signedIn(page.context(), stand.url, ben);
  await page.goto("/roaster/halsted-street-coffee/links");
  const field = page.getByLabel("Your short address");
  await field.fill("help");
  await press(page, /^Take “help” for good/);
  await expect(page.getByText("We need this word ourselves. Please choose another one.")).toBeVisible();
  await field.fill("bluedoor");
  await press(page, /^Take “bluedoor” for good/);
  await expect(page.getByText("Another shop has this one already.")).toBeVisible();
  await field.fill("halsted");
  await press(page, /^Take “halsted” for good/);
  await expect(field).toHaveCount(0);
  await expect(seen(page, /\/halsted/)).toBeVisible();
});

test("somebody who works at two shops chooses one", { tag: "@s71" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "theo", "/team");
  await page.getByLabel("Email", { exact: true }).fill("ana@bluedoorroasters.example");
  await press(page, "Send an invite");
  const mail = await given.mail("ana@bluedoorroasters.example", "team_invite");
  await workAs(page, given, stand.url, "ana", "");
  await page.goto(/href="[^"]*(\/join\/[^"]+)"/.exec(mail.html)?.[1]?.replaceAll("&amp;", "&") ?? "");
  await press(page, "Join");
  await expect(page).toHaveURL(new RegExp(`${CEDAR}$`));
  await page.goto("/roaster");
  await expect(title(page)).toHaveText("Which shop?");
  await see("9.8");
  await open(page, "Open Blue Door Roasters");
  await expect(page).toHaveURL(new RegExp(`${DOOR}$`));
});
