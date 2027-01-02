import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { open, press, title, workAs } from "../src/shop";
import { expect, test } from "../src/test";

// Our own pages: every shop with how it does, and what we decide about one: its papers, our yes, its fees, a stop, an end,
// and a look at its numbers when the owner allows it (Web 10.7, 10.8, 18.6). It is Thursday, April 15, 2027.

const HALSTED = "halsted-street-coffee";
const MORGAN = "morgan@example.com";
const ANA = "ana@bluedoorroasters.example";

test("a shop that waits for us: first the license, then our yes", { tag: "@s95" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("almostOpen", { listing: HALSTED, email: MORGAN, name: "Morgan Lee" });
  await workAsUs(page, given, stand.url, "/roasteries", "jamie");
  await expect(page.getByRole("link", { name: "Waiting · 1" })).toBeVisible();
  await see("10.7");
  await page.getByRole("link", { name: "Check Halsted Street Coffee" }).locator("visible=true").click();
  await expect(title(page)).toHaveText("Halsted Street Coffee");
  await expect(page.getByText("They want to open Mon, Apr 19.")).toBeVisible();
  await expect(page.getByText("Before we can say yes: a license that holds on that day.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve and open Apr 19" })).toBeDisabled();
  await expect(page.getByText(/Morgan signed this: Early partner, Apr 19 to Oct 18/)).toBeVisible();
  // Whoever answers customers does not set fees.
  await expect(page.getByRole("button", { name: "Save plan" })).toHaveCount(0);
  await see("10.8");

  await page.getByLabel("Valid until").fill("2027-12-31");
  await press(page, "It is right");
  await expect(page.getByText("Valid until Dec 31, 2027")).toBeVisible();
  await press(page, "Approve and open Apr 19");
  await expect(page.getByText("Opens Mon, Apr 19")).toBeVisible();
  await expect(page.getByText(/License checked, holds until Dec 31, 2027/)).toBeVisible();
  await see("10.8");
  expect((await given.mail(MORGAN, "opening_is_set")).text).toContain("April 19");
});

test("something has to change before a shop opens, and the owner reads exactly this", {
  annotation: only("One of us writes what the owner reads, word for word."),
}, async ({ page, given, stand }) => {
  await given.ask("almostOpen", { listing: HALSTED, email: MORGAN, name: "Morgan Lee" });
  await workAsUs(page, given, stand.url, `/roasteries/${HALSTED}`);
  await press(page, "Not this one");
  const sheet = page.getByRole("dialog");
  // The words for what it often is are there. One of us only puts in what stands on this paper.
  await sheet.getByLabel("What is it?").selectOption({ label: "It is for another address" });
  const words = sheet.getByLabel("What they read");
  await expect(words).toHaveValue(/^The license is for another address than your page\./);
  await words.fill("The address on it is another one.");
  await expect(sheet.getByLabel("What is it?")).toHaveValue("-1");
  await sheet.getByRole("button", { name: "Send the no" }).click();
  await expect(page.getByText("We told them: “The address on it is another one.”")).toBeVisible();
  await press(page, "Ask for a change");
  await expect(page.getByText("Write what has to change. Morgan reads exactly this.")).toBeVisible();
  await page.getByLabel(/^Does something have to change/).fill("Please send the license of Halsted Street.");
  await press(page, "Ask for a change");
  await expect(page.getByText("Something has to change first")).toBeVisible();
  expect((await given.mail(MORGAN, "not_open_yet")).text).toContain("the license of Halsted Street");
});

test("a lower fee begins today, a higher one 30 days after our letter", async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/roasteries/blue-door");
  await expect(page.getByText("Now: Early partner.")).toBeVisible();
  await page.getByLabel("Plan", { exact: true }).selectOption({ label: "Trial, free: 0 / 0 / 0" });
  await page.getByLabel(/^Until/).fill("2027-04-28");
  await press(page, "Save plan");
  await expect(page.getByText(/Now: Trial, free, until Apr 28\. From Apr 29: Early partner\./)).toBeVisible();
  expect((await given.mail(ANA, "fee_changes")).subject).toBe("Your fees go down today");

  await page.getByLabel("Plan", { exact: true }).selectOption({ label: "Standard: 25 / 10 / 0" });
  // The first possible day stands there already.
  await expect(page.getByLabel("From")).toHaveValue("2027-05-15");
  await expect(page.getByText(/it begins May 15 at the earliest/)).toBeVisible();
  await page.getByLabel("From").fill("2027-05-01");
  await press(page, "Save plan");
  await expect(page.getByText(/It costs more, so it can begin on Sat, May 15 at the earliest/)).toBeVisible();
  await page.getByLabel("From").fill("2027-05-15");
  await press(page, "Save plan");
  await expect(page.getByText(/Fee plan set to Standard, from May 15/)).toBeVisible();
  await see("10.8");
});

test("we stop new orders, the owner reads why, and we let them go on", async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/roasteries/blue-door", "jamie");
  await press(page, "Stop new orders");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("What the owner reads").fill("Your phone does not answer. Please call us.");
  await see("10.8");
  await sheet.getByRole("button", { name: "Stop them" }).click();
  await expect(page.getByText("No new orders: stopped by us")).toBeVisible();
  await page.goto("/admin/roasteries?show=paused");
  await expect(page.getByText("Stopped by us").locator("visible=true").first()).toBeVisible();

  await workAs(page, given, stand.url, "ana");
  await expect(
    page.getByText(/We stopped them: “Your phone does not answer\. Please call us\.”/),
  ).toBeVisible();
  expect((await given.mail(ANA, "orders_held")).subject).toBe("We paused new orders for Blue Door Roasters");

  await workAsUs(page, given, stand.url, "/roasteries/blue-door", "jamie");
  await press(page, "Let orders go on");
  await sheet.getByLabel("Why").fill("She called");
  await sheet.getByRole("button", { name: "Open them" }).click();
  await expect(page.getByText("No new orders: stopped by us")).toBeHidden();
  expect((await given.mail(ANA, "orders_go_on")).subject).toBe("Blue Door Roasters takes orders again");
});

test("we end the work with a shop, with 30 days, and can still take it back", async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/roasteries/blue-door");
  await press(page, "Close this roastery");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText(/New orders end 30 days after our letter/)).toBeVisible();
  await sheet.getByLabel("What the owner reads").fill("Four of ten orders were late in March.");
  await see("10.8");
  await sheet.getByRole("button", { name: "Send our notice" }).click();
  await expect(page.getByText("We gave notice on Thu, Apr 15")).toBeVisible();
  await expect(page.getByText(/Last day for new orders: Sat, May 15/)).toBeVisible();

  await workAs(page, given, stand.url, "ana", "/leave");
  await expect(page.getByText("We stop working together on Sat, May 15")).toBeVisible();
  await expect(page.getByText("Four of ten orders were late in March.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Stay after all" })).toHaveCount(0);
  await see("9.6");

  await workAsUs(page, given, stand.url, "/roasteries/blue-door");
  await press(page, "Take our notice back");
  await sheet.getByLabel("Why").fill("They hired somebody");
  await sheet.getByRole("button", { name: "They stay" }).click();
  await expect(page.getByText("We gave notice on Thu, Apr 15")).toBeHidden();
  expect((await given.mail(ANA, "notice_taken_back")).subject).toBe(
    "Blue Door Roasters stays on Eight Blocks",
  );
});

test("somebody has a page that is not theirs, and we take it back", async ({ page, given, stand }) => {
  const eve = { email: "eve@example.com", name: "Eve Stone" };
  await given.ask("claims", { listing: HALSTED, ...eve, how: "license" });
  await given.ask("claim", { listing: HALSTED });
  await workAsUs(page, given, stand.url, `/roasteries/${HALSTED}`);
  await press(page, "Take the page back");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("What they read").fill("The license you sent belongs to somebody else.");
  await sheet.getByRole("button", { name: "Take it back" }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/listings/${HALSTED}$`));
  const mail = await given.mail(eve.email, "page_taken_back");
  expect(mail.subject).toBe("The page of Halsted Street Coffee is not yours anymore");
  expect(mail.text).toContain("The license you sent belongs to somebody else.");
});

test("an owner lets us look at the numbers until tonight", {
  annotation: only("We see the numbers of a shop only as long as its owner said."),
}, async ({ page, given, stand, see }) => {
  await workAsUs(page, given, stand.url, "/roasteries/blue-door/numbers");
  await expect(page.getByText("Nobody of us can see them right now.")).toBeVisible();
  await workAs(page, given, stand.url, "ana", "/review/sources");
  await page.getByLabel("Let one of us look at my numbers until tonight").check();
  await expect(page.getByText(/9:00 pm/).first()).toBeVisible();

  await workAsUs(page, given, stand.url, "/roasteries/blue-door");
  await expect(page.getByText("They let us look at their numbers")).toBeVisible();
  await see("10.8");
  await open(page, "Look");
  await expect(page.getByText(/You look at this as Eight Blocks, until/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to our pages" })).toBeVisible();
  await open(page, "Back to our pages");
  await expect(page.getByText(/Looked at its numbers/).first()).toBeVisible();
});
