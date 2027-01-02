import { readFile } from "node:fs/promises";
import { only } from "../src/lists";
import { linkIn, press, TEAM, title } from "../src/shop";
import { addToBag, fillAddress, fillCard, GUJI, PINK, payButton } from "../src/shopping";
import { DANA, expect, type Page, test } from "../src/test";

// What somebody keeps in their account, changes, takes along, and how they leave (Web 4.3 to 4.10, 5.23, 5.25, 5.44).

const open = (page: Page, name: string | RegExp) =>
  page.getByRole("link", { name }).filter({ visible: true }).first().click();

test("keeps an address and a card, and types neither again", {
  annotation: only("The second order needs two taps, with the address and the card of the first one."),
  tag: "@s43",
}, async ({ page, given, stand, see }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await addToBag(page, PINK);
  await press(page, "Ship");
  await open(page, "Check out");
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Dana Kim");
  await fillAddress(page, { street: "1200 W Addison St", zip: "60613" });
  await expect(page.getByLabel("Keep this address for next time")).toBeChecked();
  await fillCard(page, "4242424242426411");
  await page.getByLabel("Save for next time").check();
  await payButton(page).click();
  await expect(title(page)).toContainText("Thanks, Dana.");

  await page.goto("/account/addresses");
  await expect(page.getByText("1200 W Addison St, Chicago, IL 60613")).toBeVisible();
  await expect(page.getByText("Visa ending 6411")).toBeVisible();
  await expect(page.getByText("Expires 08/29")).toBeVisible();
  await see("4.4");
  await open(page, "Edit 1200 W Addison St");
  await expect(title(page)).toHaveText("Change this address");
  await press(page, "Add an apartment number");
  await page.getByLabel("Apartment, suite, floor").fill("Apt 3");
  await press(page, "Save");
  await expect(page.getByText("1200 W Addison St, Apt 3, Chicago, IL 60613")).toBeVisible();

  // The next bag needs two taps: "Check out" and "Pay".
  await addToBag(page, PINK);
  await press(page, "Ship");
  await open(page, "Check out");
  await expect(page.getByRole("radio", { name: /1200 W Addison St, Apt 3/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Visa ending 6411" })).toBeChecked();
  await expect(page.getByLabel("Street address")).toHaveCount(0);
  await payButton(page).click();
  await expect(title(page)).toContainText("Thanks, Dana.");

  await page.goto("/account/addresses");
  await press(page, "Remove Visa ending 6411");
  await expect(page.getByText(/None yet\. Tick “Save for next time”/)).toBeVisible();
});

test("somebody who was here before sees their own coffee first", { tag: "@s3" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  for (const coffee of ["blue-door/ethiopia-guji-hambela", "cedar-and-sons/colombia-pink-bourbon"]) {
    const { orders } = await given.order({ lines: [{ coffee }] });
    await given.until(orders[0]?.number ?? "", "handed_over");
  }
  await page.goto("/");
  await expect(title(page)).toHaveText("Welcome back, Dana.");
  await expect(page.getByRole("heading", { name: "Buy again" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Buy again, / })).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Your next roasts" })).toBeVisible();
  await see("1.2");
});

test("adds an address, and the mail asks about the apartment", { tag: "@s43" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account/addresses");
  await open(page, "Add an address");
  await expect(title(page)).toHaveText("Add an address");
  await press(page, "Save");
  await expect(page.getByText("Type the street and number.")).toBeVisible();
  await fillAddress(page, { street: "2718 W Palmer St" });
  await see("4.9");
  await press(page, "Save");
  await expect(page.getByText("Is the apartment missing?")).toBeVisible();
  await press(page, "It is a house, use it");
  await expect(page.getByText("2718 W Palmer St, Chicago, IL 60647")).toBeVisible();
  await open(page, "Edit 2718 W Palmer St");
  await press(page, "Delete it");
  await expect(page.getByText(/None yet\. An address you keep/)).toBeVisible();
});

test("a new name, a new email, and the old address takes it back", { tag: "@s43" }, async ({
  page,
  browser,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account");
  await see("4.3");
  await page.getByLabel("Name").fill("Dana K. Kim");
  await press(page, "Save");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.getByLabel("Email", { exact: true }).fill("dana.new@example.com");
  await press(page, "Save");
  await expect(page.getByRole("heading", { name: "Check dana.new@example.com" })).toBeVisible();
  const code = (await given.mail("dana.new@example.com", "new_email_code")).subject.replace(/\D/g, "");
  await page.getByLabel("Code", { exact: true }).fill(code === "111111" ? "222222" : "111111");
  await press(page, "Use this address");
  await expect(page.getByText("That code is not right. You have 4 more tries.")).toBeVisible();
  await page.getByLabel("Code", { exact: true }).fill(code);
  await press(page, "Use this address");
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue("dana.new@example.com");

  // The old mailbox hears about it, on another computer. Opening the link alone changes nothing.
  const mail = await given.mail(DANA, "email_changed");
  const other = await browser.newPage();
  await other.goto(stand.url + linkIn(mail.html, "email-back"));
  await expect(title(other)).toHaveText("Change it back?");
  await press(other, "Change it back");
  await expect(title(other)).toHaveText("Your old email is back.");
  await other.close();
  await page.goto("/account");
  await expect(title(page)).toHaveText("Sign in or join");
});

test("which emails, which roasters", { tag: "@s33" }, async ({ page, given, stand, see }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account/following");
  await expect(page.getByText("You follow nobody yet.")).toBeVisible();
  await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await page.reload();
  await expect(page.getByText(/Roasts Tuesday, order by Mon, 6:00 pm/)).toBeVisible();
  await expect(page.getByText("1 order")).toBeVisible();
  await see("4.6");
  await press(page, "Following Blue Door Roasters");
  await expect(page.getByRole("button", { name: "Follow Blue Door Roasters", exact: true })).toBeVisible();

  await page.goto("/account/emails");
  const openings = page.getByRole("switch", { name: "Openings near you" });
  await expect(openings).not.toBeChecked();
  // On a slow line the second switch is pressed while the first is still on its way. Both count.
  await page.route("**/v1/shop/me/emails/*", async (route) => {
    await new Promise((later) => setTimeout(later, 400));
    await route.continue();
  });
  const saved = page.waitForResponse((r) => r.url().endsWith("/emails/roast_days"));
  await openings.click();
  await page.getByRole("switch", { name: "Roast days" }).click();
  await saved;
  await page.reload();
  await expect(openings).toBeChecked();
  await expect(page.getByRole("switch", { name: "Roast days" })).not.toBeChecked();
  await see("4.5");
  await given.ask("openedAt", { shop: "north-branch", at: "2027-04-15T14:00:00Z" });
  await given.clock({ to: "2027-04-16T13:05:00Z" });
  const opening = await given.mail(DANA, "roaster_near_you");
  expect(opening.subject).toBe("New near you: North Branch Roasting");
});

test("takes a copy of everything along", async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await page.goto("/account");
  await press(page, "Send me a copy");
  await expect(page.getByText(`On its way to ${DANA}.`)).toBeVisible();
  const mail = await given.mail(DANA, "copy_of_data");
  const waiting = page.waitForEvent("download");
  await page.goto(linkIn(mail.html, "account/copy")).catch(() => undefined);
  const file = await waiting;
  expect(file.suggestedFilename()).toBe("your-eightblocks-data.zip");
  const bytes = await readFile(await file.path());
  expect(bytes.includes("orders.csv")).toBe(true);
});

test("a sign-in somewhere else, and everybody is out", {
  annotation: only("Signing everyone out reaches the other device."),
  tag: "@s42",
}, async ({ page, browser, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account");
  await expect(page.getByRole("button", { name: "Sign out everywhere else" })).toHaveCount(0);

  const context = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1",
  });
  const phone = await context.newPage();
  await phone.goto(`${stand.url}/signin?next=/account`);
  await phone.getByLabel("Email").fill(DANA);
  await phone.getByRole("button", { name: "Email me a code" }).click();
  const code = (await given.mail(DANA, "sign_in_code")).subject.replace(/\D/g, "");
  await phone.getByLabel("Code").fill(code);
  await expect(phone).toHaveURL(/\/account$/);
  const mail = await given.mail(DANA, "new_sign_in");
  expect(mail.text).toContain("Safari on iPhone");

  await page.reload();
  await expect(page.getByRole("button", { name: "Sign out everywhere else" })).toBeVisible();
  await page.goto(linkIn(mail.html, "sign-everyone-out"));
  await expect(title(page)).toHaveText("Sign everyone out?");
  await press(page, "Sign everyone out");
  await expect(title(page)).toHaveText("Everybody is out.");
  await phone.goto(`${stand.url}/account`);
  await expect(phone).toHaveURL(/\/signin/);
  await context.close();
});

test("deletes the account while an order is on its way", { tag: "@s44" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const { number } = await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await page.goto("/account");
  await open(page, "Delete my account");
  await expect(title(page)).toHaveText("Delete your account?");
  await expect(page.getByText(/You have 1 order on the way\. It still arrives\./)).toBeVisible();
  await see("4.7");
  await page.getByRole("radio", { name: "Too many emails" }).check();
  await press(page, "Delete my account");
  await expect(title(page)).toHaveText("Your account is deleted.");
  await page.goto("/account");
  await expect(title(page)).toHaveText("Sign in or join");

  await given.until(number, "handed_over");
  await given.clock({ days: 15 });
  await given.mail(DANA, "account_deleted");
});

test("deletes the account while we look at a report", {
  annotation: only("The answer and the money of an open report still come after the account is gone."),
  tag: "@s44",
}, async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const { number } = await given.order({
    lines: [{ coffee: "cedar-and-sons/colombia-pink-bourbon", quantity: 2 }],
    ship: ["cedar-and-sons"],
  });
  await given.until(number, "delivered");
  await given.ask("report", { number, kind: "not_here", wants: "refund", answers: { looked: "yes" } });
  await page.goto("/account/delete");
  await expect(
    page.getByText(/You have 1 order that is not finished\. Your coffee, our answers/),
  ).toBeVisible();
  await press(page, "Delete my account");
  await expect(title(page)).toHaveText("Your account is deleted.");
  // The answer still comes, and the money.
  await given.ask("weDecide", { number, does: "refund", pays: "platform" });
  await given.mail(DANA, "refund");
});

test("the only owner of a shop cannot leave it alone", {
  annotation: only("A shop never loses its last owner."),
}, async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, TEAM.ana);
  await page.goto("/account/delete");
  await expect(title(page)).toHaveText("Blue Door Roasters needs an owner");
  await expect(page.getByRole("button", { name: "Delete my account" })).toHaveCount(0);
});

test("Google knows an address that has an account here", { tag: "@s4" }, async ({ page, see }) => {
  await page.goto("/signin?next=%2Forders&with=google&error=account_not_linked");
  await expect(title(page)).toHaveText("We know you already");
  await see("4.10");
  await press(page, "Email me a code");
  await expect(title(page)).toHaveText("Sign in or join");
  await page.goto("/signin?with=google&error=access_denied");
  await expect(page.getByText("Google did not sign you in")).toBeVisible();
});

test("the first-order discount went to this card before", { tag: "@s13" }, async ({ page, given, see }) => {
  await given.order({
    email: "sam@example.com",
    name: "Sam Lee",
    card: "4242424242424242",
    lines: [{ coffee: "blue-door/rwanda-nyamasheke" }],
  } as never);
  await addToBag(page, GUJI);
  await open(page, "Check out");
  await page.getByLabel("Email").fill(DANA);
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page);
  await payButton(page).click();
  await expect(page.getByText("Your new total is $22.33")).toBeVisible();
  await expect(page.getByText(/This card has ordered from Blue Door Roasters before/)).toBeVisible();
  await see("2.5");
  await payButton(page).click();
  await expect(title(page)).toContainText("Thanks, Dana.");
});

test("signs out, and hears it when that did not work", {
  annotation: only("Nobody believes that they are signed out while they are not."),
  tag: "@s42",
}, async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account");
  // On a computer that is not theirs, nobody may believe that they are out when they are not.
  await page.route("**/v1/auth/sign-out", (route) => route.abort());
  await press(page, "Sign out");
  const again = page.getByRole("button", { name: "You are still signed in. Try again" });
  await expect(again).toBeVisible();
  await page.unroute("**/v1/auth/sign-out");
  await again.click();
  await expect(page).toHaveURL(`${stand.url}/`);
  await page.goto("/account");
  await expect(page).toHaveURL(/\/signin/);
});
