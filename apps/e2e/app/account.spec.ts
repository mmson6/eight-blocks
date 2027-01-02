import { codeIn, expect, test } from "../src/app";
import { only } from "../src/lists";
import { DANA } from "../src/test";

// The account (App 8.1 to 8.23 and 8.32 to 8.36).

const HOME = { street: "2718 W Palmer St", unit: "Apt 2", zip: "60647" };

test("the account, points and whom somebody follows", async ({ phone, given }) => {
  await phone.signIn();
  await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await given.ask("points", { email: DANA, points: 184 });
  await phone.open("/you");
  await expect(phone.title("Dana Kim")).toBeVisible();
  await phone.see("8.1");

  await phone.press(/^184 points/);
  await expect(phone.text("16 more for $4.00")).toBeVisible();
  await expect(phone.text("Yours when you have the coffee")).toBeVisible();
  await phone.see("8.5");
  await phone.press("How points work");
  await expect(phone.text("Every $1 of coffee")).toBeVisible();
  await phone.see("8.6");

  // Buying from a roaster follows it.
  await phone.open("/following");
  await expect(phone.text("Blue Door Roasters")).toBeVisible();
  await phone.see("8.7");
  await phone.press("What to hear about Blue Door Roasters");
  const sheet = phone.sheet("Blue Door Roasters");
  await phone.see("3.13");
  await sheet.getByRole("switch", { name: "New coffee" }).click();
  await expect(sheet.getByRole("switch", { name: "New coffee" })).not.toBeChecked();
  await expect
    .poll(async () => (await phone.page.request.get("/v1/shop/me/following")).json())
    .toMatchObject({ shops: [{ slug: "blue-door", about: { roastDays: true, newCoffee: false } }] });
  await phone.press("Stop following", sheet);
  await expect(phone.text("Nobody yet.")).toBeVisible();
});

test("without an account the page says what one is good for", async ({ phone }) => {
  await phone.open("/you");
  await expect(phone.text("Keep your orders in one place.")).toBeVisible();
  await phone.see("8.2");
  await phone.open("/points");
  await expect(phone.text("Sign in to see this.")).toBeVisible();
  await phone.see("10.8");
  await phone.press("Sign in or join");
  await phone.signInWithCode("new@example.com", "Ana Lopez");
  await expect(phone.title("0 points")).toBeVisible();
});

test("another name, and another email with the code that went there", async ({ phone, given }) => {
  await phone.signIn();
  await phone.open("/details");
  await phone.see("8.3");
  await phone.type("Name", "Dana K. Kim");
  await phone.press("Save");
  await expect(phone.title("Dana K. Kim")).toBeVisible();
  await phone.press("Name and email");
  await phone.press(/^Email/);
  await phone.type("Email", DANA);
  await phone.press("Send the code");
  await expect(phone.text("That is your email already.")).toBeVisible();
  await phone.see("8.4");
  await phone.type("Email", "dana.k@example.com");
  await phone.press("Send the code");
  await expect(phone.text("Sent to dana.k@example.com")).toBeVisible();
  const mail = await given.mails("dana.k@example.com");
  await phone.page.getByLabel("Code").fill(codeIn(mail[0] as (typeof mail)[number]));
  await expect(phone.title("Name and email")).toBeVisible();
  await expect(phone.text("dana.k@example.com")).toBeVisible();
  // The old address hears about it, and can take it back.
  await given.mail(DANA, "email_changed");
});

test("what somebody likes: the three questions, and an answer that changes", async ({ phone }) => {
  await phone.signIn();
  await phone.open("/my-taste");
  await phone.press("Answer the questions");
  await phone.pick(/^Fruity and bright/);
  await phone.pick(/^Pour-over or drip/);
  await phone.pick(/^About a week/);
  await expect(phone.title("My taste")).toBeVisible();
  await expect(phone.text("Learned from your answers")).toBeVisible();
  await phone.see("8.8");
  await phone.press(/^You brew/);
  await phone.choose("Espresso");
  await expect(phone.button(/^You brew.*Espresso/)).toBeVisible();
});

test("a link for a friend", async ({ phone }) => {
  await phone.signIn();
  await phone.open("/invite");
  await expect(phone.text("You both get 150 points.")).toBeVisible();
  await phone.see("8.9");
});

test("addresses: the first one, what the mail thinks of it, another one, and away with it", async ({
  phone,
}) => {
  await phone.signIn();
  await phone.open("/addresses");
  await expect(phone.text("None yet.")).toBeVisible();
  await phone.press("Add an address");
  await phone.type("Street", HOME.street);
  await phone.type("City", "Chicago");
  await phone.type("State", "IL");
  await phone.type("ZIP", HOME.zip);
  await phone.see("8.13");
  await phone.press("Save");
  // USPS knows the building and misses the apartment.
  await expect(phone.sheet("Is something missing?")).toBeVisible();
  await phone.press("Add the apartment");
  await phone.type("Apartment", HOME.unit);
  await phone.press("Save");
  await expect(phone.text("2718 W Palmer St, Apt 2, 60647")).toBeVisible();
  await phone.see("8.12");
  await phone.press(/^Dana Kim/);
  await phone.press("Remove");
  await phone.press("Remove", phone.page.getByRole("alertdialog"));
  await expect(phone.text("None yet.")).toBeVisible();
});

test("cards: kept without paying, one the bank refuses, and one that goes", async ({ phone }) => {
  await phone.signIn();
  await phone.open("/cards");
  await expect(phone.text("None yet.")).toBeVisible();
  await phone.press("Add a card");
  await phone.card("4000000000000002");
  await expect(phone.text(/^Nothing was charged\./)).toBeVisible();
  await phone.press("Add a card");
  await phone.card("4242424242426411");
  await expect(phone.page.getByLabel(/^Visa 6411, until/)).toBeVisible();
  await phone.see("8.14");
  await phone.press("Remove Visa 6411");
  await expect(phone.text("Remove Visa 6411?")).toBeVisible();
  await phone.see("8.15");
  await phone.press("Remove", phone.page.getByRole("alertdialog"));
  await expect(phone.text("None yet.")).toBeVisible();
});

test("settings: the look, brewing, ways to sign in, privacy and a copy", async ({ phone, given }) => {
  await phone.signIn();
  await phone.open("/settings");
  await phone.see("8.16");
  await phone.press(/^Look/);
  await phone.see("8.19");
  await phone.pick("Dark");
  await expect(phone.page.getByRole("radio", { name: "Dark" })).toBeChecked();
  await phone.see("8.19");
  await phone.press("Back");
  await phone.press(/^Brewing/);
  await phone.pick("Ounces");
  await phone.pick("°C");
  await phone.see("8.20");
  await phone.press("Back");
  await expect(phone.button(/^Brewing.*Ounces, °C/)).toBeVisible();

  await phone.press("Sign-in");
  await expect(phone.text(DANA)).toBeVisible();
  await phone.page.getByRole("switch", { name: /^Ask for .* to open$/ }).click();
  await phone.see("8.21");
  await phone.press("Back");
  await phone.press("Privacy");
  await phone.see("8.22");
  await phone.page.getByRole("switch", { name: "Suggestions from my orders" }).click();
  await expect(phone.page.getByRole("switch", { name: "Suggestions from my orders" })).not.toBeChecked();
  await phone.press("Get a copy of my data");
  await phone.press("Send it");
  // In very large letters a long email may go on below, after its "@".
  await expect(phone.text(/^On its way to dana@\u200B?example\.com\./)).toBeVisible();
  await phone.see("8.23");
  await given.mail(DANA, "copy_of_data");
});

test("the phone asks who it is before anybody sees the app", {
  annotation: only("the lock of the app, also over a question that stood open"),
}, async ({ phone }) => {
  await phone.signIn();
  await phone.open("/sign-in-ways");
  await phone.page.getByRole("switch", { name: /^Ask for .* to open$/ }).click();
  await phone.page.addInitScript(() => Object.assign(window, { itsMe: false }));
  await phone.page.goto("/");
  const open = phone.button(phone.by("Open with Face ID", "Open with your fingerprint"));
  await expect(open).toBeVisible();
  await phone.press(/^Open with/);
  await expect(open).toBeVisible();
  const itsMe = async () => {
    await phone.page.evaluate(() => Object.assign(window, { itsMe: true }));
    await phone.press(/^Open with/);
    await expect(open).toHaveCount(0);
  };
  await itsMe();
  await expect(phone.title("Today")).toBeVisible();

  // A question that stood open when they went to another app is not seen before, either. After that it is still there.
  await phone.page.goto("/settings");
  await expect(open).toBeVisible();
  await itsMe();
  await phone.press("Sign out");
  const question = phone.page.getByRole("alertdialog");
  await expect(question).toBeVisible();
  const look = (at: "hidden" | "visible") =>
    phone.page.evaluate((state) => {
      Object.assign(window, { itsMe: false });
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
      document.dispatchEvent(new Event("visibilitychange"));
    }, at);
  await look("hidden");
  await expect(question).toHaveCount(0);
  await phone.clock({ minutes: 2 });
  await look("visible");
  await expect(open).toBeVisible();
  await expect(question).toHaveCount(0);
  await itsMe();
  await expect(question).toBeVisible();
});

test("signing out leaves nothing of the person on the phone", async ({ phone }) => {
  await phone.signIn();
  await phone.open("/settings");
  // Something that the phone still wanted to say.
  await phone.page.evaluate(() => Object.assign(window, { reminders: [{ id: "cold-brew" }] }));
  await phone.press("Sign out");
  await expect(phone.text("Sign out?")).toBeVisible();
  await phone.see("8.32");
  const question = phone.page.getByRole("alertdialog");
  await phone.page.mouse.click(12, 300);
  if (phone.os === "android") {
    await expect(question).toHaveCount(0);
    await phone.press("Sign out");
  }
  await phone.press("Sign out", question);
  await expect(phone.title("Today")).toBeVisible();
  const kept = await phone.page.evaluate(() => Object.values(localStorage).join(" "));
  expect(kept).not.toContain(DANA);
  expect(kept).not.toContain("Dana");
  expect(await phone.page.evaluate(() => (window as { reminders?: unknown }).reminders)).toEqual([]);
  await phone.open("/you");
  await expect(phone.text("Keep your orders in one place.")).toBeVisible();
});

test("deleting the account: what goes, why, and once more", async ({ phone, given }) => {
  await phone.signIn();
  await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await given.ask("points", { email: DANA, points: 184 });
  await phone.open("/privacy-settings");
  await phone.press("Delete my account");
  await expect(phone.text("1 order is on the way")).toBeVisible();
  await expect(phone.text("184 points go away")).toBeVisible();
  await phone.see("8.33");
  await phone.press("Continue");
  await phone.pick("Too many notices");
  await phone.see("8.34");
  await phone.press("Continue");
  await expect(phone.text("Delete your account?")).toBeVisible();
  await phone.see("8.35");
  await phone.press("Delete", phone.page.getByRole("alertdialog"));
  await expect(phone.text("Your account is deleted.")).toBeVisible();
  await phone.see("8.36");
  await phone.press("Close");
  await expect(phone.title("Today")).toBeVisible();
  await phone.open("/you");
  await expect(phone.text("Keep your orders in one place.")).toBeVisible();
});
