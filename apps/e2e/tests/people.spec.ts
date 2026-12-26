import { readFile } from "node:fs/promises";
import { everyLinkLeads, openLink } from "../src/letters";
import { workAsUs } from "../src/ours";
import { CEDAR, DOOR, press, TEAM, title, workAs } from "../src/shop";
import { DANA, expect, type Given, type Page, test } from "../src/test";

// Who buys at a shop, a few words to its followers, and its scorecard (Web 13.1 to 13.3; docs/PRODUCT.md, "A shop and its
// people", docs/PROBLEMS.md, "The scorecard"). Today is Thursday, April 15, 2027.

const ANA = TEAM.ana.email;
const at8 = (day: string) => `${day}T13:05:00Z`;
const GUJI = { shop: "blue-door", coffee: "ethiopia-guji-hambela" };
const row = (page: Page, name: string) => page.getByRole("row").filter({ hasText: name });

const follows = async (page: Page, given: Given, url: string) => {
  await given.signedIn(page.context(), url, { email: DANA, name: "Dana Kim" });
  await page.goto("/chicago/roasters/blue-door");
  await press(page, /^Follow/);
  await expect(page.getByRole("button", { name: /^Follow/ })).toHaveAttribute("aria-pressed", "true");
};

test("who buys here, and an address only for people the shop brought", async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/customers");
  await expect(page.getByText("Nobody has bought here yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Download yours" })).toHaveCount(0);

  const hana = { ...GUJI, email: "hana@example.com", name: "Hana Lindqvist", cameFrom: "roastery_qr" };
  for (const daysAgo of [60, 50, 40, 30, 20]) await given.ask("pastOrders", { ...hana, daysAgo });
  await given.ask("pastOrders", { ...GUJI, daysAgo: 5, email: "tomas@example.com", name: "Tomás García" });
  const iris = { ...GUJI, email: "iris@example.com", name: "Iris Dahl", cameFrom: "roastery_list" };
  await given.ask("pastOrders", { ...iris, daysAgo: 48 });
  await page.reload();
  await expect(row(page, "Hana L.")).toContainText("You, QR code");
  await expect(row(page, "Hana L.").getByRole("link", { name: "hana@example.com" })).toHaveAttribute(
    "href",
    "mailto:hana@example.com",
  );
  await expect(row(page, "Tomás G.")).not.toContainText("@");
  await see("13.1");

  const which = page.getByRole("navigation", { name: "Which customers" });
  await which.getByRole("link", { name: "Regulars, 1" }).click();
  await expect(row(page, "Tomás G.")).toHaveCount(0);
  await expect(row(page, "Hana L.")).toBeVisible();
  await which.getByRole("link", { name: "Not seen in 45 days, 1" }).click();
  await expect(row(page, "Iris D.")).toBeVisible();
  await expect(row(page, "Hana L.")).toHaveCount(0);

  // The file holds only the shop's own people.
  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download yours" }).click();
  const lines = (await readFile(await (await waiting).path(), "utf8")).trim().split("\r\n");
  expect(lines[0]).toContain("Name,Email,Came from,Orders");
  expect(lines[1]).toContain("Hana Lindqvist,hana@example.com,QR code,5");
  expect(lines).toHaveLength(3);

  await which.getByRole("link", { name: "From Hereabouts, 1" }).click();
  await page.getByRole("link", { name: "Message through us: Tomás G." }).click();
  await expect(title(page)).toHaveText(/Tomás/);

  // Who stands at the counter sees neither the page nor its line in the menu.
  await workAs(page, given, stand.url, "jamie", "/menu");
  await expect(page.getByRole("link", { name: /^Customers/ })).toHaveCount(0);
  await page.goto(`${DOOR}/customers`);
  await expect(title(page)).not.toHaveText("Customers");
});

test("a few words to followers: a test, taken back, and at eight the next morning", { tag: "@s33" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await workAs(page, given, stand.url, "ana", "/news");
  await expect(page.getByText("Nobody would get it yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to 0 followers" })).toBeDisabled();
  await follows(page, given, stand.url);

  await workAs(page, given, stand.url, "ana", "/news");
  await press(page, "Send to 1 follower");
  await expect(page.getByText("Write a line first.")).toBeVisible();
  const words = page.getByLabel("Your words");
  await words.fill("More of it on bluedoor.com");
  await press(page, "Send to 1 follower");
  await expect(page.getByText(/^Leave out web addresses/)).toBeVisible();
  await page.getByLabel("Coffee", { exact: true }).selectOption({ label: "Ethiopia Guji Hambela" });
  await words.fill("Same farm as last year, washed this time. Cleaner, more lemon.");
  const beside = page.locator("section").filter({ hasText: "What they get" });
  await expect(beside.getByRole("heading", { name: "A new coffee at Blue Door" })).toBeVisible();
  await expect(beside.getByText("Cleaner, more lemon.")).toBeVisible();
  await see("13.2");
  await press(page, "Send me a test");
  await expect(page.getByRole("status")).toContainText(`We sent a test to ${ANA}. Nobody else got it.`);
  expect((await seeMail("5.18", ANA, "shop_words")).subject).toBe("Test: A new coffee at Blue Door");

  await press(page, "Send to 1 follower");
  await expect(page.getByRole("status")).toContainText("It goes out tomorrow at 8:00 am.");
  const wrote = page.getByRole("list", { name: "What you wrote" });
  await expect(wrote).toContainText("A new coffee: Ethiopia Guji Hambela");
  await wrote.getByRole("button", { name: "Take it back" }).click();
  await expect(wrote).toHaveCount(0);
  await words.fill("Washed this time. Cleaner, more lemon.");
  await press(page, "Send to 1 follower");
  await expect(wrote).toContainText("Washed this time.");
  expect((await given.mails(DANA)).map((m) => m.template)).not.toContain("shop_words");

  await given.clock({ to: at8("2027-04-16") });
  const mail = await seeMail("5.18", DANA, "shop_words");
  expect(mail.subject).toBe("A new coffee at Blue Door");
  expect(mail.text).toContain("Washed this time.");
  await page.reload();
  await expect(wrote).toContainText("read by 1 follower at most");
  await expect(wrote.getByRole("button")).toHaveCount(0);

  // The second one in thirty days is the last one for now.
  await page.getByLabel("What is it about").selectOption({ label: "Closed days" });
  await expect(page.getByLabel("Coffee", { exact: true })).toHaveCount(0);
  await words.fill("We are closed for a week and back on Tuesday.");
  await press(page, "Send to 1 follower");
  await expect(page.getByText("You wrote twice in 30 days")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send to 1 follower" })).toBeDisabled();

  await page.context().clearCookies();
  await everyLinkLeads(page, mail);
  await openLink(page, mail, "See it");
  await expect(title(page)).toHaveText("Ethiopia Guji Hambela");
});

test("the scorecard: twenty orders first, a missed goal, and a storm nobody answers for", {
  tag: "@s76",
}, async ({ page, given, stand, see }) => {
  await given.ask("pastOrders", { ...GUJI, daysAgo: 8, count: 19 });
  await workAs(page, given, stand.url, "ana", "/scorecard");
  await expect(page.getByRole("heading", { name: "Not enough orders yet" })).toBeVisible();
  await expect(page.getByText("19 orders so far. Everything counts from 20 orders on.")).toBeVisible();

  await given.ask("pastOrders", { ...GUJI, daysAgo: 5, count: 20, late: 3, wrong: 1 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "One month under a goal" })).toBeVisible();
  await expect(page.getByText("92% ready on time, over 39 orders.")).toBeVisible();
  await expect(row(page, "Ready or shipped by the promised date")).toContainText("3 late orders: HB-");
  await expect(row(page, "Problems that were your mistake")).toContainText(
    "One alone never counts against you",
  );
  await see("13.3");
  await row(page, "Ready or shipped by the promised date").getByRole("link").first().click();
  await expect(title(page)).toHaveText(/^HB-|Rae/);

  // Two feet of snow. One of us says so, and the day is in no scorecard of the city.
  await workAsUs(page, given, stand.url, "/problems/quality");
  await expect(page.getByText("None in the last 90 days.")).toBeVisible();
  await press(page, "Leave a day out");
  const sheet = page.getByRole("dialog", { name: "Leave a day out" });
  await sheet.getByLabel("Day").fill("2026-12-24");
  await sheet.getByLabel("Why").fill("Two feet of snow, nobody could get to work");
  await sheet.getByRole("button", { name: "Leave it out" }).click();
  await expect(sheet.getByText("A day of the last 90, or of the next 7.")).toBeVisible();
  await sheet.getByLabel("Day").fill("2027-04-10");
  await sheet.getByRole("button", { name: "Leave it out" }).click();
  await expect(sheet).toBeHidden();
  const days = page.getByRole("list", { name: "Days no shop answers for" });
  await expect(days).toContainText("A storm, Chicago");
  await see("10.24");

  await workAs(page, given, stand.url, "ana", "/scorecard");
  await expect(page.getByRole("heading", { name: "Not enough orders yet" })).toBeVisible();
  await workAsUs(page, given, stand.url, "/problems/quality");
  await days.getByRole("button", { name: /^Count it again/ }).click();
  await expect(page.getByText("None in the last 90 days.")).toBeVisible();
});

test("a shop under a goal reads it once by email, and its menu says how it stands", async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("pastOrders", {
    shop: "cedar-and-sons",
    coffee: "colombia-pink-bourbon",
    daysAgo: 4,
    count: 24,
    late: 2,
    cancelled: 2,
  });
  await given.clock({ to: "2027-04-16T13:10:00Z" });
  const mail = await given.mail(TEAM.theo.email, "scorecard");
  expect(mail.subject).toBe("Two goals of your scorecard are missed");
  expect(mail.text).toContain("Orders you cancelled: 8.3%. The goal is 2.5% or less.");
  await workAs(page, given, stand.url, "theo", "/menu");
  await expect(page.getByRole("link", { name: "Scorecard One month under a goal" })).toBeVisible();
  await openLink(page, mail, "See your scorecard");
  await expect(page).toHaveURL(new RegExp(`${CEDAR}/scorecard$`));
  await expect(page.getByText("Nothing changes by itself. One of us calls you.")).toBeVisible();
  await see("13.3");
  await page.getByRole("link", { name: /^HB-/ }).first().click();
  await expect(title(page)).not.toHaveText("Scorecard");
});
