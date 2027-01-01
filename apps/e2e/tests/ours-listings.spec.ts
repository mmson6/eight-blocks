import path from "node:path";
import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { open, press, title } from "../src/shop";
import { expect, test } from "../src/test";

// Our own pages: the directory, one listing with everybody who wants something about it, a list from a file, and whom to
// call next (Web 10.9 to 10.12, email 5.40). It is Thursday, April 15, 2027.

const PHOTO = path.resolve(import.meta.dirname, "../../../assets/demo/counter.jpg");
const LIST = path.resolve(import.meta.dirname, "../../../data/chicagoland_roasteries_2026-11-12.csv");
const HALSTED = "halsted-street-coffee";

test("somebody says that a page is theirs, and one of us compares the license", {
  annotation: only("From the license that they sent to the page that is theirs."),
  tag: "@s95",
}, async ({ page, given, stand, see }) => {
  await given.ask("claims", {
    listing: HALSTED,
    email: "morgan@example.com",
    name: "Morgan Lee",
    how: "license",
  });
  await workAsUs(page, given, stand.url, "/listings", "jamie");
  await expect(page.getByRole("link", { name: "Claims · 1" })).toBeVisible();
  await see("10.9");
  await page.getByRole("link", { name: "Check Halsted Street Coffee" }).locator("visible=true").click();
  await expect(title(page)).toHaveText("Halsted Street Coffee");
  await expect(page.getByText("Morgan Lee says this is theirs")).toBeVisible();
  await expect(page.getByText(/They sent a license, number 2901177/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open the license" })).toBeVisible();
  await see("10.10");
  await press(page, "Yes, it is theirs");
  await expect(page.getByText("The owner says what stands here.")).toBeVisible();
  await expect(page.getByText("They have their page, and do not take orders")).toBeVisible();
  await see("10.10");
  expect((await given.mail("morgan@example.com", "page_is_yours")).subject).toBe(
    "Halsted Street Coffee is yours now",
  );
});

test("a no to a claim says why", { annotation: only("No reason, no no.") }, async ({
  page,
  given,
  stand,
}) => {
  await given.ask("claims", {
    listing: HALSTED,
    email: "eve@example.com",
    name: "Eve Stone",
    how: "instagram",
  });
  await workAsUs(page, given, stand.url, `/listings/${HALSTED}`);
  await expect(page.getByText(/They write “\d{4}” to us from the Instagram of the shop/)).toBeVisible();
  await page.getByRole("button", { name: "No", exact: true }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Send the no" }).click();
  await expect(sheet.getByText("Write what they read.")).toBeVisible();
  await sheet.getByLabel("What they read").fill("No message came from the Instagram of the shop.");
  await sheet.getByRole("button", { name: "Send the no" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("Eve Stone says this is theirs")).toBeHidden();
  expect((await given.mail("eve@example.com", "claim_refused")).text).toContain(
    "No message came from the Instagram",
  );
});

test("one of us corrects a page, puts the day on it, and goes on to the next one", {
  annotation: only("Hours that nobody can read are not saved, and whoever told us gets an answer."),
}, async ({ page, given, stand, see }) => {
  await given.ask("pageIsWrong", {
    listing: "kedzie-roasting-works",
    kind: "facts",
    body: "They close at three now.",
    email: "lou@example.com",
  });
  await given.ask("pageIsWrong", {
    listing: "kedzie-roasting-works",
    kind: "old_price",
    body: "A bag is $21 now.",
    email: "kim@example.com",
  });
  await workAsUs(page, given, stand.url, "/listings/kedzie-roasting-works");
  await expect(page.getByText("“They close at three now.”")).toBeVisible();
  await see("10.10");

  const hours = page.getByLabel("Hours");
  await hours.fill("Mon-Fri whenever we wake up");
  await press(page, "Save");
  await expect(page.getByText(/^We cannot read these hours: “/)).toBeVisible();
  await hours.fill("Mon-Fri 7am-3pm; Sat 8-2");
  await page.getByLabel("Phone").fill("773 555 0190");
  await page.getByLabel("I compared it with their website today").check();
  await press(page, "Save");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByText("Checked Apr 15, by us")).toBeVisible();
  // They come back in our own words.
  await page.reload();
  await expect(hours).toHaveValue("Mon to Fri, 7:00 am to 3:00 pm\nSat, 8:00 am to 2:00 pm");
  await expect(page.getByLabel("Phone")).toHaveValue("(773) 555-0190");

  // One tap, and they hear it. Or we write a line of our own.
  const price = page.locator(".note").filter({ hasText: "“A bag is $21 now.”" });
  await price.getByRole("button", { name: "It is right now" }).click();
  await expect(price).toBeHidden();
  expect((await given.mail("kim@example.com", "letter_answered")).text).toContain("the page is right now");
  await press(page, "Answer them too");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("What they read").fill("Thank you. It is right now.");
  await sheet.getByRole("button", { name: "Send, and close it" }).click();
  await expect(page.getByText("“They close at three now.”")).toBeHidden();
  expect((await given.mail("lou@example.com", "letter_answered")).text).toContain("It is right now.");

  await press(page, "Save, and the next one");
  await expect(title(page)).not.toHaveText("Kedzie Roasting Works");
  await page.goto("/chicago/roasters/kedzie-roasting-works");
  await expect(page.getByText("Mon to Fri, 7:00 am to 3:00 pm")).toBeVisible();
  await expect(page.getByText("Public information, checked Apr 15, 2027.")).toBeVisible();
});

test("a roastery that wants no page has none, and whoever asked hears it", { tag: "@s54" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const slug = "wolf-point-roasters";
  await given.ask("pageIsWrong", {
    listing: slug,
    kind: "remove_my_page",
    email: "owner@wolf-point.example",
  });
  await workAsUs(page, given, stand.url, "/listings?show=remove");
  await page.getByRole("link", { name: "Open Wolf Point Roasters" }).locator("visible=true").click();
  await expect(page.getByText("Somebody asks for this page to go")).toBeVisible();
  await press(page, "Remove this listing");
  const sheet = page.getByRole("dialog");
  // Whoever asked stands there already.
  await expect(sheet.getByLabel(/^Whom do we tell/)).toHaveValue("owner@wolf-point.example");
  await sheet.getByLabel("Why").fill("The owner asked for it");
  await see("10.10");
  await sheet.getByRole("button", { name: "Remove it" }).click();
  await expect(page.getByText(/^Taken down today/)).toBeVisible();
  await given.mail("owner@wolf-point.example", "page_removed");
  const gone = await page.goto(`/chicago/roasters/${slug}`);
  expect(gone?.status()).toBe(404);
  await page.goto("/admin/listings?show=down");
  await expect(
    page.getByRole("link", { name: "Open Wolf Point Roasters" }).locator("visible=true"),
  ).toBeVisible();
});

test("a roastery that somebody missed gets a page, and they hear it", { tag: "@s55" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("suggests", {
    name: "Milk Money Roasters",
    address: "1919 W North Ave, Chicago, IL 60622",
    web: "milkmoney.example",
    person: "Nora Park",
    email: "nora@milkmoney.example",
  });
  await workAsUs(page, given, stand.url, "/listings?show=suggested");
  await see("10.9");
  await open(page, /^Milk Money Roasters/);
  await expect(page.getByText("Nora Park did not find Milk Money Roasters")).toBeVisible();
  await expect(page.getByLabel("Street")).toHaveValue("1919 W North Ave");
  await expect(page.getByLabel("ZIP code")).toHaveValue("60622");
  await see("10.10");
  await page.getByLabel("I compared it with their website today").check();
  await press(page, "Add it");
  await expect(title(page)).toHaveText("Milk Money Roasters");
  await expect(page.getByText("Nora Park, nora@milkmoney.example")).toBeVisible();
  const mail = await given.mail("nora@milkmoney.example", "suggestion_answered");
  expect(mail.subject).toBe("Milk Money Roasters has a page on Eight Blocks");
  // The same one a second time is stopped before it stands there twice.
  await page.goto("/admin/listings/new");
  await page.getByLabel("Name", { exact: true }).fill("Milk Money Coffee");
  await press(page, "Add it");
  await expect(page.getByText("We have Milk Money Roasters already")).toBeVisible();
});

test("our own list comes in as drafts, and a photo says where it is from", { tag: "@s95" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/listings/import");
  await page.locator("input[type=file]").setInputFiles(LIST);
  await expect(page.getByText("123 lines: 123 new.")).toBeVisible();
  await see("10.9");
  await press(page, "Bring in 123 listings");
  await expect(page.getByText("123 listings brought in")).toBeVisible();
  await open(page, "Start with the first one");
  await expect(page.getByRole("link", { name: /^Needs checking · \d+/ })).toBeVisible();
  await page
    .getByRole("link", { name: /^Open / })
    .locator("visible=true")
    .first()
    .click();
  await expect(page.getByText("Not public yet. Compare it with their website, and it is.")).toBeVisible();

  await page.locator("input[type=file]").setInputFiles(PHOTO);
  await expect(page.getByText("We took it", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("figure")).toHaveCount(1);
  await page.getByRole("button", { name: "They gave it" }).click();
  await page.locator("input[type=file]").setInputFiles(PHOTO);
  await expect(page.getByText("Who said yes, and when?")).toBeVisible();
  await page.getByRole("button", { name: "Take photo 1 away" }).click();
  await expect(page.getByRole("figure")).toHaveCount(0);
});

test("whom to call next, and an email that one of us sends", { tag: "@s94" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const slug = "kedzie-roasting-works";
  await given.ask("looked", { listing: slug, viewed: 29, website: 8, nearby: 11, asked: 3 });
  await given.ask("looked", { listing: HALSTED, viewed: 37, website: 12 });
  // Somebody who looks at the page and goes on to a roaster that sells here.
  await page.goto(`/chicago/roasters/${slug}`);
  const goesOn = page.waitForRequest((r) => r.url().endsWith("/events") && r.method() === "POST");
  await page
    .getByRole("link", { name: /Blue Door|Cedar|North Branch/ })
    .locator("visible=true")
    .first()
    .click();
  await goesOn;

  await given.clock({ to: "2027-05-03T15:00:00Z" });
  await workAsUs(page, given, stand.url, "/activity");
  const first = page.getByRole("link", { name: /^Draft email to/ }).locator("visible=true");
  await expect(first.first()).toHaveAccessibleName("Draft email to Kedzie Roasting Works");
  await see("10.11");
  const file = page.waitForEvent("download");
  await open(page, "CSV");
  expect((await file).suggestedFilename()).toBe("listing-activity-30-days-2027-05-03.csv");

  await first.first().click();
  await expect(title(page)).toHaveText("Write to Kedzie Roasting Works");
  await expect(page.getByLabel("Subject")).toHaveValue(/people looked at your page last month/);
  await expect(page.getByLabel("Message")).toHaveValue(/Not for you\? Answer “no”/);
  await expect(page.getByText("Left of $22, their customer")).toBeVisible();
  await see("10.12");
  await press(page, "Mark as sent");
  await expect(title(page)).toHaveText("Listing activity");
  await expect(page.getByText(/Email, May 3/).locator("visible=true")).toBeVisible();
});
