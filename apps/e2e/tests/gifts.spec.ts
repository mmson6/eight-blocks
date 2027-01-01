import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { countPrints, DOOR, GUJI, open, press, title, workAs } from "../src/shop";
import { fillAddress, fillCard, payButton } from "../src/shopping";
import { DANA, expect, type Given, type Page, test } from "../src/test";

// Coffee for somebody else (Web 12.9 and 12.12, 5.53; docs/FLOWS.md, situation 38). Today is Thursday, April 15, 2027. Blue Door
// roasts on Tuesday, April 20, and orders for it close on Monday, 6:00 pm.

const MIN = "min@example.com";
const NOTE = "Happy housewarming. Drink it by mid May.";
const COFFEE = "/chicago/coffee/blue-door/ethiopia-guji-hambela";
const CLOSE = "2027-04-19T23:01:00Z";
const CLOSE_AFTER = "2027-04-26T23:01:00Z";
const EVANSTON = { street: "1417 Oak St", city: "Evanston", zip: "60201" };

const signIn = (page: Page, given: Given, url: string) =>
  given.signedIn(page.context(), url, { email: DANA, name: "Dana Kim" });
const numberOn = (page: Page) => page.url().split("/").at(-1) ?? "";
/** On her own phone. She has no account here. */
const asMin = async (page: Page, given: Given, template = "gift_ask") => {
  await page.context().clearCookies();
  await openLink(
    page,
    await given.mail(MIN, template),
    template === "gift_ask" ? "Choose" : "See where it is",
  );
};
const asked = async (given: Given, ask = MIN) =>
  given.order({ lines: [{ coffee: GUJI }], gift: { to: "Min Park", note: NOTE, ask } });

test("a gift whose friend says where it goes, from the page of the coffee to their door", {
  annotation: only("A whole gift, from the coffee to the door of the friend, who never sees a price."),
  tag: "@s38",
}, async ({ page, given, stand, see }) => {
  await signIn(page, given, stand.url);
  await page.goto(COFFEE);
  await open(page, "Send it as a gift");
  await expect(title(page)).toHaveText("Send it as a gift");
  await press(page, /^Continue/);
  await expect(page.getByText("Type the name of your friend.")).toBeVisible();
  await expect(page.getByText("Type their email, like name@example.com.")).toBeVisible();
  await page.getByLabel("Their name").fill("Min Park");
  await expect(page.getByText("We write to Min, who picks the address and the grind")).toBeVisible();
  await page.getByLabel("Their email").fill(MIN);
  await page.getByLabel("Your note").fill(NOTE);
  await expect(page.getByText("On a card in the box. 40 of 200 letters.")).toBeVisible();
  await expect(
    page.getByText(/If Min does not answer in time, the bag waits for the next roast\./),
  ).toBeVisible();
  await see("12.9");

  // Nothing about Min stands in the address, and going back loses nothing.
  await press(page, "Continue, $24.50");
  await expect(title(page)).toHaveText("Check out");
  expect(decodeURIComponent(page.url())).not.toMatch(/min|happy/i);
  await expect(page.getByText(/^Min says it\. We write to min@example\.com/)).toBeVisible();
  await see("12.9");
  await open(page, "Back to the gift");
  await expect(page.getByLabel("Their name")).toHaveValue("Min Park");
  await expect(page.getByLabel("Your note")).toHaveValue(NOTE);
  await press(page, /^Continue/);
  await expect(page.getByLabel("Street address")).toHaveCount(0);
  await fillCard(page);
  await payButton(page).click();
  await expect(title(page)).toHaveText("Thanks, Dana. We wrote to Min.");
  await open(page, "See the order");
  await expect(title(page)).toHaveText("We asked Min where it goes");
  const number = numberOn(page);
  await expect(
    page.getByText(/With an answer by Mon, Apr 19, 6:00 pm it goes in the roast of Tue, Apr 20\./),
  ).toBeVisible();
  await see("3.1");
  await page.goto("/orders");
  await expect(page.getByText("Waits for Min")).toBeVisible();

  // Min.
  const letter = await given.mail(MIN, "gift_ask");
  expect(letter.subject).toBe("Dana sent you coffee");
  expect(letter.text).not.toMatch(/\$\d/);
  await asMin(page, given);
  await expect(title(page)).toHaveText("Coffee is on its way to you, Min");
  await expect(page.getByText(`“${NOTE}”`)).toBeVisible();
  await expect(page.locator("main")).not.toContainText("$");
  await see("12.12");
  await press(page, "Send it here");
  await expect(page.getByText("Type the street and number.")).toBeVisible();
  await page.getByLabel("How do you make coffee?").selectOption("drip");
  await fillAddress(page, { street: "2718 W Palmer St" });
  await press(page, "Send it here");
  // The mail knows that this house has many doors.
  await press(page, "Add the apartment");
  await page.getByLabel("Apartment, suite, floor").fill("Apt 2");
  await press(page, "Send it here");
  await expect(title(page)).toHaveText("Thanks, Min. We know where it goes");
  await expect(page.getByText("It roasts Tue, Apr 20 and arrives Apr 23 to 24.")).toBeVisible();
  await see("12.12");
  await press(page, "Change it");
  await fillAddress(page, EVANSTON);
  await page.getByLabel("Apartment, suite, floor").fill("");
  await press(page, "Send it here");
  await expect(page.getByText(/1417 Oak St, Evanston 60201/)).toBeVisible();

  // Dana hears that it is settled, and not where Min lives.
  await signIn(page, given, stand.url);
  await openLink(page, await given.mail(DANA, "order_changed"), "See the order");
  await expect(title(page)).toHaveText("Roasts Tuesday, April 20");
  await expect(page.getByText("Evanston, IL")).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Oak");
  await expect(page.getByRole("link", { name: "Change this order" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cancel", exact: true })).toBeVisible();

  // The box goes out, and both hear it.
  await given.until(number, "shipped");
  await given.mail(DANA, "shipped");
  await asMin(page, given, "gift_shipped");
  await expect(title(page)).toHaveText(/^Arrives /);
  await expect(page.getByRole("link", { name: "Track with USPS" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change it" })).toHaveCount(0);
  await see("12.12");
  await workAsUs(page, given, stand.url, `/orders/${number}`);
  await expect(page.getByText("For Min Park. We asked min@example.com, who gave the address.")).toBeVisible();
});

test("a surprise: the giver types the address, and nobody writes to the friend", {
  annotation: only("Nobody writes to the friend."),
  tag: "@s38",
}, async ({ page, given, see, small }) => {
  await page.goto(COFFEE);
  await open(page, "Send it as a gift");
  await page.getByLabel("Their name").fill("Joon Lee");
  await page.getByText("I know the address").click();
  await expect(page.getByLabel("Their email")).toHaveCount(0);
  await page.getByLabel("How do they make coffee?").selectOption("french_press");
  // For the roast after the next one.
  await page.getByLabel("Roast it on").selectOption({ index: 1 });
  await expect(page.getByText("No prices in the box. We do not write to them.")).toBeVisible();
  await see("12.9");
  await press(page, /^Continue/);
  await expect(page.getByRole("heading", { name: "Where Joon lives" })).toBeVisible();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Your name").fill("Dana Kim");
  await fillCard(page);
  await fillAddress(page, { ...EVANSTON, state: "WI", zip: "53703" });
  await payButton(page).click();
  await expect(page.getByText("We do not ship to Wisconsin yet")).toBeVisible();
  await expect(page.getByRole("button", { name: "Pick up instead" })).toHaveCount(0);
  await fillAddress(page, EVANSTON);
  await payButton(page).click();
  await expect(title(page)).toHaveText("Thanks, Dana. It is in the next roast.");
  await expect(
    page.getByText(/^Your card goes in the box, and no price\. We write to you when Joon has it/),
  ).toBeVisible();
  await open(page, "See the order");
  await expect(title(page)).toHaveText("Roasts Tuesday, April 27");
  await expect(page.getByText("12 oz, French press")).toBeVisible();
  const number = numberOn(page);

  // They think better of the grind. A gift cannot be picked up.
  await open(page, "Change this order");
  await expect(page.getByText("Pick up, free")).toHaveCount(0);
  await page.getByLabel("Grind").selectOption("drip");
  await press(page, "Save");
  await expect(page.getByText("12 oz, drip")).toBeVisible();

  await given.until(number, "delivered");
  await page.reload();
  await expect(page.getByRole("link", { name: "Joon does not have it" })).toBeVisible();
  expect((await given.mail("dana@example.com", "delivered")).subject).toBe("Joon has your gift");
  expect(await given.mails("joon@example.com")).toEqual([]);
  if (!small) await see("3.4");
});

test("without an answer it waits, is asked once more, and after two weeks the money is back", {
  tag: "@s38",
}, async ({ page, given, stand, see }) => {
  await signIn(page, given, stand.url);
  const { number } = await asked(given);
  const first = await given.mail(MIN, "gift_ask");
  await given.clock({ to: CLOSE });
  await page.goto(`/orders/${number}`);
  await expect(
    page.getByText(/it goes in the roast of Tue, Apr 27\. Otherwise it waits for the next one\./),
  ).toBeVisible();
  await expect
    .poll(async () => (await given.mails(MIN)).map((m) => m.subject))
    .toEqual(["Your coffee from Dana still waits", "Dana sent you coffee"]);
  // Only the newest link works.
  await openLink(page, first, "Choose");
  await expect(title(page)).toHaveText("This link does not work anymore");
  await see("12.12");

  await given.clock({ to: CLOSE_AFTER });
  await given.clock({ days: 3 });
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText(/ is on its way back$/);
  await expect(page.getByText("Min did not answer")).toBeVisible();
  const over = await given.mail(DANA, "gift_over");
  expect(over.subject).toBe("Min did not answer, so your money is back");
  await asMin(page, given);
  await expect(title(page)).toHaveText("This one does not come anymore");
});

test("the email to the friend comes back: another one, or the address by hand", { tag: "@s38" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await signIn(page, given, stand.url);
  const { number } = await asked(given, "mni@example.com");
  const letter = (await given.mail("mni@example.com", "gift_ask")) as unknown as { id: string };
  await page.request.post(`${stand.api}/v1/shop/webhooks/mail`, {
    data: { kind: "came_back", ref: letter.id },
    headers: { "svix-id": "msg_1", "svix-timestamp": "1807799999", "svix-signature": "fake" },
  });
  await openLink(page, await given.mail(DANA, "gift_unreachable"), "Fix it");
  await expect(page.getByText("Our email to Min came back")).toBeVisible();
  await see("3.1");
  await press(page, "Write to Min again");
  const sheet = page.getByRole("dialog", { name: "Write to Min again" });
  await sheet.getByLabel("Their email").fill(MIN);
  await see("3.1");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText(`We wrote to ${MIN}.`)).toBeVisible();
  await expect(page.getByText("Our email to Min came back")).toHaveCount(0);
  await given.mail(MIN, "gift_ask");

  // Dana remembers where Min lives.
  await open(page, "I know the address");
  await expect(title(page)).toHaveText("Where Min lives");
  await fillAddress(page, EVANSTON);
  await see("3.18");
  await press(page, "Save");
  await expect(title(page)).toHaveText("Roasts Tuesday, April 20");
  await expect(page.getByText(/1417 Oak St, Evanston 60201/)).toBeVisible();
  await asMin(page, given);
  await expect(title(page)).toHaveText("It is all settled");
  await expect(page.locator("main")).not.toContainText("Oak");
  await expect(page.getByRole("button", { name: "Change it" })).toHaveCount(0);
  expect(number).toMatch(/^EB-/);
});

test("nobody should drink it, and it is with the friend", {
  annotation: only("The warning reaches the friend and the giver, each with their own words."),
  tag: ["@s38", "@s27"],
}, async ({ page, given, stand }) => {
  const { number } = await asked(given);
  await asMin(page, given);
  await page.getByLabel("How do you make coffee?").selectOption("drip");
  await fillAddress(page, EVANSTON);
  await press(page, "Send it here");
  await expect(title(page)).toHaveText("Thanks, Min. We know where it goes");
  await given.until(number, "delivered");
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "safety",
    message: "A piece of metal was in one of these bags.",
  });
  await openLink(page, await given.mail(MIN, "do_not_drink"), "Read more");
  await expect(title(page)).toHaveText("Do not drink Ethiopia Guji Hambela from April 20");
  // An older link says it, too.
  await asMin(page, given, "gift_shipped");
  await expect(title(page)).toHaveText("Please do not drink it");
  await expect(page.locator("main")).not.toContainText("$");

  await signIn(page, given, stand.url);
  await openLink(page, await given.mail(DANA, "do_not_drink"), "Read more");
  await expect(title(page)).toHaveText("Please tell Min not to drink it");
  await expect(page.getByText(/We wrote to Min, too, but a call from you is faster/)).toBeVisible();
  await press(page, "Send Min a new one instead");
  await expect(page.getByText("You asked for a new bag. It is on its way")).toBeVisible();
});

test("the shop: a place kept for a gift, the card for its box, and nothing with a price", async ({
  page,
  given,
  stand,
  see,
}) => {
  const waits = await asked(given);
  const known = await given.order({
    email: "lee@example.com",
    name: "Lee Park",
    lines: [{ coffee: GUJI }],
    gift: { to: "Joon Lee", note: "For the long nights." },
    address: { street: "1417 Oak St", city: "Evanston", postalCode: "60201" },
  });
  const prints = await countPrints(page);
  await workAs(page, given, stand.url, "ana", "/roasts/2027-04-20");
  await expect(page.getByText(/^A gift waits for an address: 1 Ethiopia Guji Hambela\./)).toBeVisible();
  await page.goto(`${DOOR}/orders`);
  await expect(page.getByText(/a gift without an address/i).filter({ visible: true })).toBeVisible();
  await page.goto(`${DOOR}/orders/${waits.number}`);
  await expect(page.getByText("A gift that waits for an address")).toBeVisible();
  await expect(page.getByRole("link", { name: "Print the sticker" })).toHaveCount(0);
  await see("7.8");
  await page.goto(`${DOOR}/orders/${known.number}`);
  await expect(page.getByRole("heading", { name: "A gift from Lee Park for Joon Lee" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Oak");
  await open(page, "Print the card");
  await expect(title(page)).toHaveText("The card for the box");
  await expect(page.getByText("For the long nights.").first()).toBeVisible();
  await see("7.8");
  await press(page, "Print 1 card");
  expect(await prints()).toBe(1);

  await given.until(known.number, "roasted");
  await workAs(page, given, stand.url, "mia", "/labels");
  await expect(page.getByText("This box is a gift")).toBeVisible();
  await open(page, "Print the card");
  await expect(title(page)).toHaveText("The card for the box");
  await page.goto(`${DOOR}/cards?order=${waits.number}`);
  await expect(page.getByText("This order is no gift, or nobody has said yet where it goes.")).toBeVisible();
});
