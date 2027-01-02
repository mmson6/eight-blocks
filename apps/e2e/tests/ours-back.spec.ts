import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { DOOR, GUJI, open, press, title, workAs } from "../src/shop";
import { DANA, expect, type Page, test } from "../src/test";

// What one of us answers, corrects and takes back (Web 10.9, 10.10, 10.13, 10.16, 10.17, 10.20, 10.22, 10.23).

const ANA = "ana@bluedoorroasters.example";
const HALSTED = "halsted-street-coffee";
const seen = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();
const sheetOf = (page: Page) => page.getByRole("dialog");
/** Every step of ours asks why. */
const because = async (page: Page, button: string, why = "A mistake of mine") => {
  await sheetOf(page).getByLabel("Why").fill(why);
  await sheetOf(page).getByRole("button", { name: button }).click();
  await expect(sheetOf(page)).toHaveCount(0);
};

test("a page that was taken down by mistake comes back", async ({ page, given, stand }) => {
  await workAsUs(page, given, stand.url, `/listings/${HALSTED}`);
  await press(page, "Remove this listing");
  await because(page, "Remove it");
  await expect(seen(page, /^Taken down today/)).toBeVisible();
  await press(page, "Put it back");
  await because(page, "Put it back");
  await expect(page.getByText(/^Taken down today/)).toHaveCount(0);
  // Somebody has to compare it with their website again, and then everybody sees it.
  const waits = await page.goto(`/chicago/roasters/${HALSTED}`);
  expect(waits?.status()).toBe(404);
  await page.goto(`/admin/listings/${HALSTED}`);
  await page.getByLabel(/^I compared it/).check();
  await press(page, "Save");
  await expect(
    page
      .getByText(/^Saved/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  const back = await page.goto(`/chicago/roasters/${HALSTED}`);
  expect(back?.status()).toBe(200);
});

test("an owner changes a name, one of us says no, and yes to the phone", async ({ page, given, stand }) => {
  await workAs(page, given, stand.url, "ana", "/page");
  await page.getByLabel("Name", { exact: true }).fill("Best Coffee in Town");
  await page.getByLabel("Phone for customers").fill("(773) 555-0111");
  await press(page, "Save");
  await expect(page.getByText("Saved. Your page has it now.")).toBeVisible();

  await workAsUs(page, given, stand.url, "/listings/blue-door");
  await expect(seen(page, "Best Coffee in Town")).toBeVisible();
  const change = (field: RegExp) => page.locator(".note").filter({ hasText: field });
  await change(/555-0111/)
    .getByRole("button", { name: "It is right" })
    .click();
  await expect(change(/555-0111/)).toHaveCount(0);
  await press(page, "Put the old one back");
  await sheetOf(page).getByLabel("What they read").fill("A name, please, and no praise.");
  await press(page, "Send the no");
  await expect(page.getByRole("button", { name: "Put the old one back" })).toHaveCount(0);
  expect((await given.mail(ANA, "change_answered")).text).toContain("A name, please, and no praise.");
  await page.goto("/chicago/roasters/blue-door");
  await expect(title(page)).toHaveText("Blue Door Roasters");
});

test("a roastery that we have already, and one that does not belong here", async ({ page, given, stand }) => {
  await given.ask("suggests", {
    name: "Halsted Street Coffee",
    address: "2202 N Halsted St, Chicago, IL 60614",
    person: "Nora Park",
    email: "nora@example.com",
  });
  await given.ask("suggests", {
    name: "Uncle Ray",
    address: "Des Plaines, IL",
    person: "Ray Hill",
    email: "ray@example.com",
  });
  await workAsUs(page, given, stand.url, "/listings?show=suggested");
  await open(page, /^Halsted Street Coffee/);
  await press(page, "Yes, tell them");
  await expect(title(page)).toHaveText("Halsted Street Coffee");
  expect((await given.mail("nora@example.com", "suggestion_answered")).text).toContain(
    "Halsted Street Coffee",
  );
  await page.goto("/admin/listings?show=suggested");
  await open(page, /^Uncle Ray/);
  await press(page, "It does not belong here");
  await sheetOf(page).getByLabel("What they read").fill("He roasts at home for his family.");
  await press(page, "Send the no");
  await expect(page.getByRole("link", { name: /^Uncle Ray/ })).toHaveCount(0);
  expect((await given.mail("ray@example.com", "suggestion_answered")).text).toContain("He roasts at home");
});

test("a new agreement and a letter about our terms are taken back in time", async ({
  page,
  given,
  stand,
}) => {
  await workAsUs(page, given, stand.url, "/fees");
  await press(page, "New version");
  await sheetOf(page)
    .locator('input[type="file"]')
    .setInputFiles({ name: "June.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 June") });
  await sheetOf(page).getByLabel("What is different").fill("Payouts come on Thursdays.");
  await press(page, "Save and write to the shops");
  await expect(seen(page, "New version from")).toBeVisible();
  await press(page, "Take it back");
  await because(page, "Take it back");
  await expect(page.getByText("New version from")).toHaveCount(0);

  await press(page, "Something changes");
  await sheetOf(page).getByLabel("What is different").fill("You can report a problem for 10 days, not 14.");
  await sheetOf(page).getByRole("button", { name: "Write to everybody" }).click();
  await expect(seen(page, "They change on")).toBeVisible();
  expect((await given.mail(ANA, "terms_change")).text).toContain("for 10 days, not 14");
  await press(page, "Take it back");
  await because(page, "Take it back");
  // Whoever had the first letter hears that nothing changes.
  await given.mail(ANA, "terms_stay");
  await page.goto("/terms");
  await expect(page.getByText(/^Something changes on/)).toHaveCount(0);
});

test("two accounts of one person become one, and an account is deleted", { tag: "@s4" }, async ({
  page,
  given,
  stand,
}) => {
  const other = "dana.old@example.com";
  const old = await given.order({ email: other, name: "Dana Kim", lines: [{ coffee: GUJI }] });
  await given.signedIn(page.context(), stand.url, { email: other, name: "Dana Kim" });
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await workAsUs(page, given, stand.url, "/customers");
  await page.getByLabel("Find a customer").fill(DANA);
  await page.getByRole("link", { name: `Dana Kim ${DANA}` }).click();
  await press(page, "Join with another account");
  await sheetOf(page).getByLabel("Email of the other account").fill("nobody@example.com");
  await sheetOf(page).getByLabel("Why").fill("She asked for it by email");
  await press(page, "Join them");
  await expect(page.getByText("There is no account with this address.")).toBeVisible();
  await sheetOf(page).getByLabel("Email of the other account").fill(other);
  await press(page, "Join them");
  await expect(sheetOf(page)).toHaveCount(0);
  await expect(seen(page, new RegExp(old.number.split("-").slice(0, 2).join("-")))).toBeVisible();

  await press(page, "Delete this account");
  await because(page, "Delete it", "She asked for it by email");
  await expect(page).toHaveURL(/\/admin\/customers$/);
});

test("what we typed for a shop is forgotten, and its page stays", async ({ page, given, stand }) => {
  await given.ask("typedIn", { listing: "kedzie-roasting-works" });
  await workAsUs(page, given, stand.url, "/roasteries/kedzie-roasting-works/prepare");
  await press(page, "Delete what we typed");
  await because(page, "Delete it", "They sell their machine");
  await expect(page).toHaveURL(/\/admin\/listings\/kedzie-roasting-works$/);
  const answer = await page.goto("/chicago/roasters/kedzie-roasting-works");
  expect(answer?.status()).toBe(200);
});

test("the rules of a city: a day with mail after all, another name, and nothing said before it opens", async ({
  page,
  given,
  stand,
}) => {
  await given.ask("secondCity", { state: "soon" });
  await workAsUs(page, given, stand.url, "/cities");
  const day = page.getByRole("button", { name: /^Take out Columbus Day/ });
  await day.first().click();
  await expect(day).toHaveCount(0);
  await page.getByRole("button", { name: "Edit Chicagoland" }).filter({ visible: true }).click();
  await sheetOf(page).getByLabel("Name").fill("Chicago and around");
  await press(page, "Save");
  await expect(sheetOf(page)).toHaveCount(0);
  await expect(seen(page, "Chicago and around")).toBeVisible();
  await press(page, "Do not show Milwaukee yet");
  await expect(page.getByRole("button", { name: "Say that Milwaukee opens soon" })).toBeVisible();
});

test("the oldest app that may order, and more rights for somebody of us", async ({ page, given, stand }) => {
  await workAsUs(page, given, stand.url, "/switches");
  await page.getByRole("textbox", { name: "Oldest app version that may order" }).fill("first");
  await press(page, "Save the version: Oldest app version that may order");
  await expect(page.getByText("A version like 1.0 or 1.4.2.")).toBeVisible();
  await page.getByRole("textbox", { name: "Oldest app version that may order" }).fill("1.2");
  await press(page, "Save the version: Oldest app version that may order");
  await expect(
    page.getByRole("button", { name: "Save the version: Oldest app version that may order" }),
  ).toBeDisabled();

  await page.getByRole("textbox", { name: "Oldest version of the app for roasteries" }).fill("1.1");
  await press(page, "Save the version: Oldest version of the app for roasteries");
  await expect(
    page.getByRole("button", { name: "Save the version: Oldest version of the app for roasteries" }),
  ).toBeDisabled();

  await page.goto("/admin/staff");
  await page.getByRole("button", { name: "Edit Jamie Cole" }).filter({ visible: true }).click();
  await sheetOf(page).getByLabel("Can do").selectOption({ label: "Everything" });
  await sheetOf(page).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Jamie Cole is saved.")).toBeVisible();
});

test("a shop sees one of us only where it said so", {
  annotation: only("We work in a shop only where its owner allowed it."),
}, async ({ page, given, stand }) => {
  // One of us opens the door of a shop, and finds no page there.
  await workAsUs(page, given, stand.url, "");
  await page.goto(`${DOOR}/coffees`);
  await expect(title(page)).toHaveText("There is no page here.");
});
