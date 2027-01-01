import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { CEDAR, PINK as PINK_COFFEE, press, TEAM, title, workAs } from "../src/shop";
import { addToBag, fillAddress, fillCard, GUJI, PINK } from "../src/shopping";
import { DANA, expect, type Given, type Page, test } from "../src/test";

// The same coffee again and again (Web 12.6 and 12.7, 5.49 to 5.51; docs/FLOWS.md, situation 37). Today is Thursday, April 15,
// 2027. Cedar & Sons roasts on Fridays, and orders close on Thursday at 6:00 pm.

const COFFEE = `/chicago/coffee/${PINK.shop}/${PINK.coffee}`;
/** Eight in the morning of the day before orders close, in Chicago. */
const DAY_BEFORE = "2027-04-28T13:01:00Z";
const CLOSED = "2027-04-29T23:01:00Z";
/** A card whose bank says yes now and no later. */
const FAILS_LATER = "4000000000000341";

const startButton = (page: Page) => page.getByRole("button", { name: /^Start it and pay \$/ });
const row = (page: Page, day: string) => page.getByRole("listitem").filter({ hasText: day });

/** Dana gets two bags of Pink Bourbon every two weeks, and the first ones are paid. Returns the page of it. */
async function regular(page: Page, given: Given, url: string, o: { card?: string } = {}): Promise<string> {
  await given.signedIn(page.context(), url, { email: DANA, name: "Dana Kim" });
  const { regular: id } = await given.order({
    lines: [{ coffee: PINK_COFFEE, quantity: 2 }],
    ship: ["cedar-and-sons"],
    everyWeeks: 2,
    ...o,
  });
  return `/orders/regular/${id}`;
}

test("send it regularly: the days and the price first, then the first one is paid", { tag: "@s37" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  // Something else lies in the bag, and stays there.
  await addToBag(page, GUJI);
  await page.goto(COFFEE);
  await page
    .getByRole("group", { name: `How many: ${PINK.name}` })
    .first()
    .getByRole("button", { name: "One more" })
    .click();
  await press(page, "Send it regularly");
  const sheet = page.getByRole("dialog", { name: "Send it regularly" });
  await expect(sheet.getByRole("radio", { name: "Every two weeks" })).toBeChecked();
  await expect(sheet.getByText("First one roasts Fri, Apr 16")).toBeVisible();
  await expect(sheet.getByText("Then Fri, Apr 30 and Fri, May 14.")).toBeVisible();
  await expect(sheet.getByText("2 bags for $42.00, shipping $5.50.")).toBeVisible();
  await expect(sheet.getByText(/It goes on until you stop\./)).toBeVisible();
  await see("12.6");
  await sheet.getByRole("radio", { name: "Every week" }).check();
  await expect(sheet.getByText("Then Fri, Apr 23 and Fri, Apr 30.")).toBeVisible();
  await sheet.getByRole("radio", { name: "Every two weeks" }).check();
  await expect(sheet.getByText("Then Fri, Apr 30 and Fri, May 14.")).toBeVisible();
  await sheet.getByRole("link", { name: "Check out, $47.50 each time" }).click();

  await expect(title(page)).toHaveText("Every two weeks");
  await expect(page.getByText(/^\$47\.50 plus tax, charged to this card every two weeks/)).toBeVisible();
  await expect(page.getByText("Save for next time")).toHaveCount(0);
  await fillAddress(page);
  await expect(page.getByText("We keep this address for the next ones.")).toBeVisible();
  await fillCard(page, "4242424242426411");
  await see("12.6");
  await startButton(page).click();

  await expect(title(page)).toContainText("Thanks, Dana.");
  await expect(page.getByRole("heading", { name: "Every two weeks from now on" })).toBeVisible();
  const mail = await given.mail(DANA, "regular_started");
  expect(mail.subject).toBe("Colombia Pink Bourbon, every two weeks");
  expect(mail.text).toContain("$47.50 plus tax, charged to this card every two weeks");

  await page.getByRole("link", { name: "See my regular order" }).click();
  await expect(title(page)).toHaveText("Every two weeks");
  await expect(row(page, "Fri, Apr 30")).toContainText("Change until Thu, Apr 29, 6:00 pm");
  await expect(row(page, "Visa ending 6411")).toContainText("Next charge: $47.50 plus tax");
  await expect(row(page, "To 2718 W Palmer St")).toContainText("2 bags for $42.00, shipping $5.50");
  await see("12.7");
  await page.goto("/bag");
  await expect(page.getByText(GUJI.name)).toBeVisible();
  await expect(page.getByText(PINK.name)).toHaveCount(0);

  // The same once more would be a mistake.
  await page.goto(COFFEE);
  await press(page, "Send it regularly");
  await page.getByRole("link", { name: /^Check out, / }).click();
  await startButton(page).click();
  await expect(page.getByText("You get this coffee regularly already")).toBeVisible();
  await page.getByRole("link", { name: "See it", exact: true }).click();
  await expect(title(page)).toHaveText("Every two weeks");
});

test("without an account it asks to sign in first, and goes on where they were", {
  annotation: only("Signing in loses nothing of a regular order."),
}, async ({ page, given }) => {
  await page.goto(COFFEE);
  await press(page, "Send it regularly");
  const sheet = page.getByRole("dialog", { name: "Send it regularly" });
  await expect(sheet.getByText(/You sign in first/)).toBeVisible();
  await sheet.getByText("Pickup", { exact: true }).click();
  await sheet.getByRole("link", { name: "Check out, $21.00 each time" }).click();
  await page.getByLabel("Email").fill(DANA);
  await press(page, "Email me a code");
  const code = (await given.mail(DANA, "sign_in_code")).subject.replace(/\D/g, "");
  await page.getByLabel("Code").fill(code);
  await expect(title(page)).toHaveText("Every two weeks");
  await expect(page.getByText("Say this name at the counter.")).toBeVisible();
  await expect(page.getByLabel("Street address")).toHaveCount(0);
  await expect(page.getByText(/1 bag for \$21\.00, picked up/)).toBeVisible();
});

test("the next ones: skip, take it after all, another card, another coffee", { tag: "@s37" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await page.goto(await regular(page, given, stand.url));
  await row(page, "Fri, May 14").getByRole("button", { name: /^Skip/ }).click();
  await expect(row(page, "Fri, May 14")).toContainText("Skipped");
  await row(page, "Fri, May 14").getByRole("button", { name: /^Undo/ }).click();
  await expect(row(page, "Fri, May 14").getByRole("button", { name: /^Skip/ })).toBeVisible();
  await row(page, "Fri, Apr 30").getByRole("button", { name: /^Skip/ }).click();
  await expect(row(page, "Fri, Apr 30")).toContainText("Skipped");
  // Its roast is more than four weeks away, so its hour is not known yet.
  await expect(row(page, "Visa ending")).toContainText("$47.50 plus tax each time");
  await see("12.7");
  await row(page, "Fri, Apr 30").getByRole("button", { name: /^Undo/ }).click();
  await expect(row(page, "Fri, Apr 30")).toContainText("Change until");

  await press(page, "Use another");
  const cards = page.getByRole("dialog", { name: "Use another card" });
  await fillCard(page, "4000000000000002");
  await cards.getByRole("button", { name: "Use this card" }).click();
  await expect(cards.getByRole("alert")).toContainText("Your bank declined this card.");
  await fillCard(page, "4242424242424242");
  await see("12.7");
  await cards.getByRole("button", { name: "Use this card" }).click();
  await expect(row(page, "Visa ending 4242")).toBeVisible();

  await page.getByRole("link", { name: "Change coffee, grind, or how often" }).click();
  await expect(page.getByRole("button", { name: "Save, $47.50 each time" })).toBeVisible();
  await page.getByLabel("Coffee").selectOption({ label: "Costa Rica Tarrazú" });
  await page.getByLabel("Grind").selectOption({ label: "Espresso" });
  await page.getByRole("button", { name: "One fewer" }).click();
  await page.getByRole("radio", { name: "Every four weeks" }).check();
  await page.getByText("Pickup", { exact: true }).click();
  const save = page.getByRole("button", { name: /^Save, \$\d+\.\d\d each time$/ });
  await expect(save).toBeEnabled();
  await expect(page.getByText(/plus tax, every four weeks/)).toBeVisible();
  await see("12.7");
  await save.click();
  await expect(title(page)).toHaveText("Every four weeks");
  await expect(page.getByText(/Costa Rica Tarrazú, 1 bag of 12 oz, espresso/)).toBeVisible();
  await expect(row(page, "Pick it up at Cedar & Sons Coffee")).toBeVisible();
});

test("the day before: an email with the exact amount, one is skipped from it, and one is charged", {
  annotation: only(
    "The amount in the email is the one that is charged, and a link in it skips nothing by itself.",
  ),
  tag: "@s37",
}, async ({ page, given, stand, see }) => {
  const here = await regular(page, given, stand.url);
  await given.clock({ to: DAY_BEFORE });
  const mail = await given.mail(DANA, "regular_soon");
  expect(mail.text).toMatch(/\$48\.\d\d on Thursday evening\./);
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(here);
  const charge = row(page, "Visa ending");
  await expect(charge).toContainText(/Next charge: \$48\.\d\d, Thu, Apr 29, 6:00 pm/);
  await page.goto(`${here}?look=skip`);
  const sheet = page.getByRole("dialog", { name: "Skip Fri, Apr 30?" });
  await expect(sheet.getByText(/Your bank lets the \$48\.\d\d go\./)).toBeVisible();
  await see("12.7");
  // Opened by a link in an email, so nothing has happened yet.
  await sheet.getByRole("button", { name: "Keep it" }).click();
  await expect(row(page, "Fri, Apr 30").getByRole("button", { name: /^Skip/ })).toBeVisible();
  await given.clock({ to: CLOSED });
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/orders");
  await expect(page.getByText("Roasts Fri, Apr 30")).toBeVisible();
  const receipts = (await given.mails(DANA)).filter((m) => m.template === "receipt");
  expect(receipts).toHaveLength(2);
});

test("a card that does not work: another one in time, and the coffee keeps its place", {
  tag: "@s37",
}, async ({ page, given, stand, see }) => {
  const here = await regular(page, given, stand.url, { card: FAILS_LATER });
  await given.clock({ to: DAY_BEFORE });
  const mail = await given.mail(DANA, "regular_no_card");
  const link = /https?:\/\/[^"\s]*?(\/orders\/regular\/[^"\s]*look=card[^"\s]*)/.exec(mail.html)?.[1] ?? "";
  expect(link).toContain(here);
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(link);
  const cards = page.getByRole("dialog", { name: "Use another card" });
  await cards.getByRole("button", { name: "Close" }).click();
  await expect(row(page, "Fri, Apr 30")).toContainText(
    "Visa ending 0341 did not work. Use another one until Thu, Apr 29, 6:00 pm",
  );
  await see("12.7");
  await press(page, "Use another");
  await cards.getByRole("radio", { name: /^Visa ending 0341/ }).check();
  await cards.getByRole("button", { name: "Use this card" }).click();
  await expect(cards.getByRole("alert")).toContainText("Your bank said no to this card, too.");
  await cards.getByRole("radio", { name: "Another card" }).check();
  await fillCard(page, "4000002760003184");
  await cards.getByRole("button", { name: "Use this card" }).click();
  // This bank asks its owner before the card is kept.
  await page
    .getByRole("dialog", { name: "Your bank" })
    .getByRole("button", { name: "Yes, it is me" })
    .click();
  await expect(row(page, "Visa ending 3184")).toContainText("Next charge: $48.");
  await expect(row(page, "Fri, Apr 30")).toContainText("Change until");
});

test("pause it, turn it on again, and stop it with one more tap", { tag: "@s37" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await page.goto(await regular(page, given, stand.url));
  await press(page, "Pause it");
  const pause = page.getByRole("dialog", { name: "Pause it" });
  await expect(pause.getByText("Goes on with the roast on Fri, May 28")).toBeVisible();
  await see("12.7");
  await pause.getByRole("radio", { name: /^Eight weeks/ }).check();
  await pause.getByRole("button", { name: "Pause it" }).click();
  await expect(title(page)).toHaveText("Every two weeks, paused");
  await expect(page.getByText("Paused until Fri, Jun 25")).toBeVisible();
  await see("12.7");
  await page.goto("/orders");
  await expect(page.getByText("Paused until Fri, Jun 25.")).toBeVisible();
  await page.getByRole("link", { name: "Change Colombia Pink Bourbon" }).click();
  await press(page, "Turn it on now");
  await expect(title(page)).toHaveText("Every two weeks");
  await expect(row(page, "Fri, Apr 30")).toBeVisible();
  await press(page, "Stop it");
  const stop = page.getByRole("dialog", { name: "Stop it for good?" });
  await expect(
    stop.getByText(/^Nothing more is charged after this\. Your order EB-\d+ still comes\.$/),
  ).toBeVisible();
  await stop.getByRole("button", { name: "Stop it" }).click();
  await expect(title(page)).toHaveText("Every two weeks, stopped");
  await expect(page.getByText("It has stopped")).toBeVisible();
  await see("12.7");
  await given.mail(DANA, "regular_stopped");
  await page.goto("/orders");
  await expect(page.getByRole("heading", { name: "Every two weeks" })).toHaveCount(0);
});

test("a pause is over, and then the coffee is sold out: a letter about each", { tag: "@s37" }, async ({
  page,
  given,
  stand,
}) => {
  await page.goto(await regular(page, given, stand.url));
  await press(page, "Pause it");
  await page.getByRole("dialog").getByRole("button", { name: "Pause it" }).click();
  await expect(title(page)).toHaveText("Every two weeks, paused");
  await given.clock({ to: "2027-05-24T13:11:00Z" });
  const again = await given.mail(DANA, "regular_goes_on");
  expect(again.subject).toBe("Your Colombia Pink Bourbon starts again");
  await openLink(page, again, "Pause it longer, or stop");
  await expect(title(page)).toHaveText("Every two weeks");
  await expect(row(page, "Fri, May 28")).toBeVisible();
  const pink = { table: "product", where: { slug: PINK.coffee } };
  await given.ask("change", { ...pink, set: { sale_state: "sold_out" } });
  await given.clock({ to: "2027-05-26T13:01:00Z" });
  const without = await given.mail(DANA, "regular_skipped");
  expect(without.subject).toBe("No Colombia Pink Bourbon this time");
  await openLink(page, without, "See my regular order");
  await expect(row(page, "Fri, Jun 11")).toBeVisible();
});

test("it stands on the first page and on the order, and cancelling one keeps the others", {
  annotation: only("The way from one order to the regular one, which is stopped somewhere else."),
}, async ({ page, given, stand }) => {
  await regular(page, given, stand.url);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Every two weeks" })).toBeVisible();
  await expect(
    page.getByText("Next one roasts Fri, Apr 30. We write to you the day before we charge."),
  ).toBeVisible();
  await page.getByRole("link", { name: "View order" }).click();
  await expect(page.getByRole("link", { name: "Every two weeks" })).toBeVisible();
  await press(page, "Cancel");
  const sheet = page.getByRole("dialog", { name: "Cancel this order?" });
  await expect(sheet.getByText("Only this one. The next ones keep coming until you stop it.")).toBeVisible();
  await sheet.getByRole("link", { name: "stop it" }).click();
  await expect(page.getByRole("dialog", { name: "Stop it for good?" })).toBeVisible();
});

test("the address and the card of a regular order stay, and a card can be added", {
  annotation: only(
    "Nobody removes a card or an address that a regular order needs. Without Stripe the page is still there.",
  ),
}, async ({ page, given, stand, see }) => {
  await regular(page, given, stand.url, { card: "4242424242426411" });
  await page.goto("/account/addresses");
  await page.getByRole("button", { name: "Remove Visa ending 6411" }).click();
  await expect(page.getByText(/A regular order is paid with this card\./)).toBeVisible();
  await page.getByRole("link", { name: /^Edit 2718 W Palmer St/ }).click();
  await press(page, "Delete it");
  await expect(page.getByText(/A regular order goes to this address\./)).toBeVisible();
  await page.goto("/account/addresses");
  await press(page, "Add a card");
  const sheet = page.getByRole("dialog", { name: "Add a card" });
  await fillCard(page, "4242424242424242");
  await see("4.4");
  await sheet.getByRole("button", { name: "Keep this card" }).click();
  await expect(page.getByText("Visa ending 4242")).toBeVisible();
  // Stripe does not answer: the addresses are there all the same.
  await given.ask("silent", { who: "payments", on: true });
  await page.reload();
  await expect(page.getByText(/Stripe does not answer right now/)).toBeVisible();
  await expect(page.getByText(/2718 W Palmer St/)).toBeVisible();
  await given.ask("silent", { who: "payments", on: false });
});

test("the shop stops mailing: it waits, and goes on as a pickup", { tag: "@s37" }, async ({
  page,
  given,
  stand,
}) => {
  const here = await regular(page, given, stand.url);
  // The owner reads whom it touches, before it counts.
  await workAs(page, given, stand.url, "theo", "/pickup");
  await page.getByRole("switch", { name: /^Ship within/ }).click();
  await expect(page.getByText(/^One person gets coffee by mail regularly\./)).toBeVisible();
  await press(page, "Save");
  await expect(page.getByText("Saved. Your page has it now.")).toBeVisible();

  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(here);
  await expect(page.getByText("Cedar & Sons does not mail coffee anymore")).toBeVisible();
  await expect(row(page, "Fri, Apr 30")).toContainText("Only if you pick it up");
  await given.clock({ to: DAY_BEFORE });
  const waits = await given.mail(DANA, "regular_waits");
  await openLink(page, waits, "Pick it up instead");
  await expect(page.getByText("From now on you pick it up there.")).toBeVisible();
  await press(page, /^Save, \$42\.00 each time$/);
  await expect(page.getByText("Cedar & Sons does not mail coffee anymore")).toHaveCount(0);
  await expect(row(page, "Fri, Apr 30")).toContainText("Change until Thu, Apr 29, 6:00 pm");
});

test("the shop sees what regular orders bring before they are charged", {
  annotation: only("Orders that are not charged yet stand in the plan of the roast."),
}, async ({ page, given, stand, see }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const { number } = await given.order({
    lines: [{ coffee: PINK_COFFEE, quantity: 2 }],
    ship: ["cedar-and-sons"],
    everyWeeks: 2,
  });
  await workAs(page, given, stand.url, "theo", "/roasts/2027-04-30");
  await expect(
    page.getByText(
      "Regular orders add 2 bags when orders close Thu, Apr 29, 6:00 pm: 2 Colombia Pink Bourbon.",
    ),
  ).toBeVisible();
  await see("7.3");
  await page.goto(`${CEDAR}/orders/${number}`);
  await expect(page.getByText(/every two weeks/)).toBeVisible();
  expect(TEAM.theo.email).toContain("cedar");
});
