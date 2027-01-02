import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { DOOR, GUJI, open, press, TEAM, title, workAs } from "../src/shop";
import { DANA, expect, isSound, type Page, test } from "../src/test";

// At the counter, from both sides at once (docs/FLOWS.md, situations 113 to 122). It is Wednesday, April 21, 2027, and Blue Door is open.

const dana = { email: DANA, name: "Dana Kim", lines: [{ coffee: GUJI }] };
const lee = { email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] };
const WEDNESDAY = "2027-04-21T15:09:00Z"; // 10:09 am

const counter = (page: Page) => page.getByRole("region", { name: "At the counter" });

test("“I am here” rings in the shop, somebody has seen it, and hands it over", {
  tag: ["@s113", "@s114"],
}, async ({ page, given, stand, see, browser, browserName }) => {
  const { number } = await given.order(dana);
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  const shop = await browser.newPage({ baseURL: stand.url });
  // The machines of GitHub have no speaker. Only Firefox waits until there is one.
  if (browserName === "firefox")
    await shop.addInitScript(() => {
      Object.defineProperty(AudioContext.prototype, "state", { get: () => "running" });
    });
  await given.signedIn(shop.context(), stand.url, TEAM.jamie);
  await shop.goto(DOOR);
  await shop.getByRole("button", { name: "Click here, so that it can ring" }).click();
  await expect(counter(shop)).toBeHidden();

  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}`);
  await see("3.2");
  await press(page, "I am here");
  await expect(title(page)).toHaveText("We told Blue Door.");
  await expect(page.getByText("Dana Kim", { exact: true })).toBeVisible();
  await see("3.44");

  await expect(counter(shop).getByText("Dana K.")).toBeVisible({ timeout: 15_000 });
  await expect(counter(shop).getByText("Ethiopia Guji Hambela, 12 oz, whole bean")).toBeVisible();
  await counter(shop).getByRole("button", { name: "One minute" }).click();
  await expect(title(page)).toHaveText("They saw it.", { timeout: 15_000 });
  await counter(shop).getByRole("button", { name: "Nobody is here" }).click();
  await expect(title(page)).toHaveText("They looked for you.", { timeout: 15_000 });
  await press(page, "I am here");
  await expect(title(page)).toHaveText("We told Blue Door.");
  await counter(shop).getByRole("button", { name: "Hand over" }).click();
  await expect(counter(shop).getByText("Handed over to Dana K.")).toBeVisible();
  await expect(title(page)).toHaveText("Enjoy it, Dana.", { timeout: 15_000 });
  await counter(shop).getByRole("button", { name: "Undo, wrong person" }).click();
  await expect(counter(shop).getByText("Handed over to Dana K.")).toBeHidden();
  await shop.close();
});

test("two orders in a shop that asks for the code every time: the code of one of them is enough", {
  annotation: only("A wrong code hands nothing over, and one right code hands over both."),
  tag: ["@s113", "@s115"],
}, async ({ page, given, stand }) => {
  const [one, two] = [await given.order(dana), await given.order(dana)];
  for (const { number } of [one, two]) await given.until(number, "ready");
  await given.ask("change", {
    table: "roastery",
    where: { slug: "blue-door" },
    set: { pickup_proof: "code" },
  });
  await given.ask("change", {
    table: "orders",
    where: { number: two.number },
    set: { pickup_code: "4071" },
  });
  await given.clock({ to: WEDNESDAY });
  const her = await page.context().browser()?.newPage({ baseURL: stand.url });
  if (!her) throw new Error("No second browser");
  await given.signedIn(her.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await her.goto(`/orders/${one.number}`);
  await press(her, "I am here");
  await workAs(page, given, stand.url, "jamie");
  await counter(page).getByRole("button", { name: "Hand over both" }).click();
  await expect(page.getByText("Dana has two orders. The code of one of them is enough.")).toBeVisible();
  await isSound(page);
  await page.getByLabel("Character 1").pressSequentially("0000");
  await expect(page.getByText("That is not the code for any of these orders.")).toBeVisible();
  await page.getByLabel("Character 1").pressSequentially("4071");
  await expect(counter(page).getByText("Handed over to Dana K.")).toBeVisible();
  await expect(title(her)).toHaveText("Enjoy it, Dana.", { timeout: 15_000 });
  await her.close();
});

test("no page can ring: say your name, and “I have my coffee”", { tag: "@s114" }, async ({
  page,
  given,
  stand,
}) => {
  const { number } = await given.order(dana);
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}`);
  await press(page, "I am here");
  await expect(title(page)).toHaveText("Say your name.");
  await press(page, "I have my coffee");
  await expect(title(page)).toHaveText("Enjoy it, Dana.");
  await press(page, "That was a mistake");
  await expect(title(page)).toHaveText("Are you at the counter?");
  await press(page, "I have my coffee");
  await open(page, "Back to my order");
  await expect(page.getByRole("button", { name: "I do not have it yet" })).toBeVisible();
  // The shop sees who said it.
  await workAs(page, given, stand.url, "jamie", `/orders/${number}`);
  await expect(page.getByText("Dana said that they have it").first()).toBeVisible();
});

test("a friend picks it up with a page of their own", { tag: "@s115" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order(dana);
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  await page.goto(`/orders/${number}`);
  await open(page, "A friend picks it up");
  await expect(title(page)).toHaveText("Who picks it up?");
  await page.getByLabel("Their email").fill("min@example.com");
  await press(page, "Send");
  await expect(page.getByText("min@example.com has a link")).toBeVisible();
  await see("3.45");
  const mail = await given.mail("min@example.com", "friend_picks_up");
  await open(page, "Back to my order");
  await expect(page.getByRole("button", { name: "I am here" })).toBeHidden();

  await page.context().clearCookies();
  await openLink(page, mail, "Open the page for the pickup");
  await expect(page.getByText("Pick up for")).toBeVisible();
  await expect(page.getByText("Dana Kim", { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText("$");
  await see("3.46");
  await press(page, "I am here");
  await expect(title(page)).toHaveText("Say your name.");
  const link = page.url();

  await workAs(page, given, stand.url, "jamie", `/orders/${number}`);
  await press(page, "Hand over");
  await page.getByRole("dialog").getByRole("button", { name: "Hand over" }).click();
  await expect(title(page)).toHaveText("Handed over");
  await page.context().clearCookies();
  await page.goto(link);
  await expect(title(page)).toHaveText("It is picked up");
});

test("the friend cannot come after all", { tag: "@s115" }, async ({ page, given, stand }) => {
  const { number } = await given.order(dana);
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  await page.goto(`/orders/${number}/friend`);
  await page.getByLabel("Their email").fill("min@example.com");
  await press(page, "Send");
  await expect(page.getByText("min@example.com has a link")).toBeVisible();
  const mail = await given.mail("min@example.com", "friend_picks_up");
  await press(page, "I pick it up myself");
  await expect(page.getByText("min@example.com has a link")).toBeHidden();
  await open(page, "Back to my order");
  await expect(page.getByRole("button", { name: "I am here" })).toBeVisible();
  await page.context().clearCookies();
  await openLink(page, mail, "Open the page for the pickup");
  await expect(title(page)).toHaveText("This link has ended");
});

test("the count before closing", { tag: "@s122" }, async ({ page, given, stand, see }) => {
  const { number } = await given.order(dana);
  await given.order(lee);
  await given.until(number, "ready");
  await given.clock({ to: "2027-04-21T19:20:00Z" }); // 2:20 pm, and the door closes at 3:00
  await workAs(page, given, stand.url, "jamie");
  await expect(page.getByRole("heading", { name: "Before you close: is the shelf right?" })).toBeVisible();
  await see("7.26");
  await press(page, "That is right");
  await expect(page.getByRole("heading", { name: "Before you close: is the shelf right?" })).toBeHidden();
});

test("a bag is torn, one is forgotten, and one is nowhere", { tag: "@s123" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order(dana);
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  await workAs(page, given, stand.url, "jamie", `/orders/${number}`);
  await press(page, "Something is wrong with the bag");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: "It is open or torn" }).check();
  await see("7.29");
  await sheet.getByRole("button", { name: "I gave Dana another bag" }).click();
  await expect(page.getByText("Another bag, because the first one was open")).toBeVisible();

  await press(page, "Hand over");
  await page.getByRole("dialog").getByRole("button", { name: "Hand over" }).click();
  await expect(title(page)).toHaveText("Handed over");
  await page.goto(`${DOOR}/orders/${number}`);
  await press(page, "The bag is still here");
  await page.getByRole("dialog").getByRole("button", { name: "Dana forgot it" }).click();
  await expect(page.getByText("They forgot it here")).toBeVisible();
  await expect(page.getByText("Waiting for pickup")).toBeVisible();

  await press(page, "Something is wrong with the bag");
  await page.getByRole("dialog").getByRole("button", { name: "There is no other bag" }).click();
  await expect(page.getByText("Nobody could find the bag")).toBeVisible();
  await expect(page.getByText("We asked Dana what to do")).toBeVisible();
  await given.mail(DANA, "cannot_make");
});

test("a closed door: the shop hears it, and opens in five minutes", { tag: "@s118" }, async ({
  page,
  given,
  stand,
  see,
  browser,
}) => {
  const { number } = await given.order(dana);
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}`);
  await press(page, "The shop is closed");
  await expect(title(page)).toHaveText("Closed, or not ready?");

  const shop = await browser.newPage({ baseURL: stand.url });
  await given.signedIn(shop.context(), stand.url, TEAM.jamie);
  await shop.goto(DOOR);
  await expect(shop.getByText("Dana stands at your door.")).toBeVisible();
  await shop.getByRole("button", { name: "We open in 5 minutes" }).click();
  await expect(shop.getByText(/Dana reads that you open at 10:1\d am/)).toBeVisible();
  await shop.close();
  await expect(page.getByText("Blue Door opens in a moment")).toBeVisible({ timeout: 15_000 });
  await workAs(page, given, stand.url, "jamie");
  await see("7.25");
});

test("a bag from the shelf, bought by somebody who stands in the shop", { tag: "@s119" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  // Thursday, April 15: that is when a bag of it stands on the shelf.
  await given.clock({ to: "2027-04-15T15:09:00Z" });
  await given.order({ email: DANA, name: "Dana Kim", lines: [{ coffee: "blue-door/honduras-marcala" }] });
  await workAs(page, given, stand.url, "jamie");
  await expect(page.getByRole("heading", { name: "A ready bag was sold" })).toBeVisible();
  await see("7.24");
  await page.getByRole("button", { name: "On the shelf, Dana K." }).click();
  await expect(page.getByRole("heading", { name: "A ready bag was sold" })).toBeHidden();
  await expect(page.getByText("Pickups waiting").first()).toBeVisible();
});

test("a bag from the shelf in an order that still waits for a roast is kept until then", {
  annotation: only(
    "A bag that is set aside can no longer change, and goes back on sale when the order is cancelled.",
  ),
  tag: ["@s119", "@s16", "@s121"],
}, async ({ page, given, stand }) => {
  await given.clock({ to: "2027-04-15T15:09:00Z" });
  const { number } = await given.order({
    email: DANA,
    name: "Dana Kim",
    lines: [
      { coffee: "blue-door/honduras-marcala", from: "shelf" },
      { coffee: "blue-door/ethiopia-guji-hambela" },
    ],
  });
  await workAs(page, given, stand.url, "jamie");
  await expect(page.getByRole("heading", { name: "A ready bag was sold" })).toBeVisible();
  // Once, although it stands in the list of the day as well.
  await expect(page.getByText(/Keep it\. The rest is roasted on Tuesday/)).toHaveCount(1);
  await page.getByRole("button", { name: "It is set aside, Dana K." }).first().click();
  await expect(page.getByRole("heading", { name: "A ready bag was sold" })).toBeHidden();
  await expect(page.getByRole("heading", { name: "Ready bags that were sold" })).toBeHidden();

  // It is ground, and her name stands on it. The other bag can still change, and she can still cancel.
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}/change`);
  await expect(title(page)).toHaveText("Change your order");
  await expect(
    page.getByText(
      /^Your Honduras Marcala, whole bean, is set aside already, with the name Dana Kim on it\./,
    ),
  ).toBeVisible();
  await expect(page.getByLabel("Grind of Honduras Marcala")).toHaveCount(0);
  await expect(page.getByLabel("Name for pickup")).toHaveCount(0);
  await page.getByLabel("Grind of Ethiopia Guji Hambela").selectOption({ label: "Drip" });
  await isSound(page);
  await press(page, "Save");
  await expect(title(page)).not.toHaveText("Change your order");
  await page.goto(`/orders/${number}?cancel=1`);
  await press(page, /^Cancel and refund/);
  await expect(title(page)).toContainText("is on its way back");

  await workAs(page, given, stand.url, "jamie");
  await expect(page.getByRole("heading", { name: "Take these off the shelf" })).toBeVisible();
  await page.getByRole("button", { name: "Sell it again, Dana K." }).click();
  // What it says then stands there only until the list comes anew.
  await expect(page.getByRole("heading", { name: "Take these off the shelf" })).toBeHidden();
});

test("closed early today, and noon on another day", { tag: "@s117" }, async ({ page, given, stand, see }) => {
  const { number } = await given.order(dana);
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  await workAs(page, given, stand.url, "jamie");
  await open(page, "Other hours today");
  await expect(title(page)).toHaveText("Other hours on one day");
  await expect(page.getByText("One person has a bag here, and we tell them.")).toBeVisible();
  await page.getByLabel("It closes at", { exact: true }).selectOption({ label: "1:00 pm" });
  await page.getByLabel("Your customers see").fill("The power is out. See you tomorrow!");
  await see("8.26");
  await press(page, "Close at 1:00 pm today");
  await expect(title(page)).toHaveText("Wednesday, Apr 21");
  await given.mail(DANA, "other_hours");

  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Come by until 1:00 pm today");
  await expect(page.getByText("Blue Door says: “The power is out. See you tomorrow!”")).toBeVisible();

  await workAs(page, given, stand.url, "ana", "/days/other");
  // What is set for that day already comes late, and what she has chosen in the meantime stays.
  await page.route(
    "**/other-days/2027-04-25",
    async (route) => {
      await expect(page.getByRole("button", { name: "Close on Sunday" })).toBeVisible();
      await route.fallback();
    },
    { times: 1 },
  );
  await page.getByLabel("Which day?").fill("2027-04-25");
  const set = page.waitForResponse("**/other-days/2027-04-25");
  await page.getByRole("radio", { name: /Closed all day/ }).check();
  await set;
  await press(page, "Close on Sunday");
  await expect(title(page)).toHaveText("Roast days");
  await open(page, "Change Sun, Apr 25");
  await press(page, "As usual after all");
  await expect(page.getByRole("link", { name: "Change Sun, Apr 25" })).toBeHidden();
});

test("bags are late: the shop says when, and the customer reads it", { tag: "@s116" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order(dana);
  await given.until(number, "roasted");
  // They had promised ten o'clock.
  await given.clock({ to: "2027-04-21T16:20:00Z" });
  await workAs(page, given, stand.url, "ana");
  await expect(page.getByText("One order is late")).toBeVisible();
  await expect(page.getByText("Not yet? Tell them when.")).toBeVisible();
  await see("7.28");
  await press(page, "12:30 pm today");
  await expect(page.getByText("One order is late")).toBeHidden();
  await given.mail(DANA, "new_time");

  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}`);
  await expect(page.getByText("Blue Door needs a little longer")).toBeVisible();
  await expect(title(page)).toHaveText("Ready Wed, Apr 21, 12:30 pm");
  await see("3.47");
});

test("a bag that belongs to nobody anymore", { tag: "@s121" }, async ({ page, given, stand, see }) => {
  const { number } = await given.order(dana);
  await given.until(number, "expired");
  await workAs(page, given, stand.url, "jamie");
  await given.clock({ days: 9 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Take these off the shelf" })).toBeVisible();
  await see("7.27");
  await page.getByRole("button", { name: "Off the shelf, Dana K." }).click();
  await expect(page.getByRole("heading", { name: "Take these off the shelf" })).toBeHidden();
});

test("a name in other letters gets one that the counter can read", { tag: "@s120" }, async ({
  page,
  given,
  stand,
}) => {
  const jihoon = { email: "jihoon@example.com", name: "박지훈" };
  const { number } = await given.order({ ...jihoon, lines: [{ coffee: GUJI }] });
  await given.signedIn(page.context(), stand.url, jihoon);
  await page.goto(`/orders/${number}`);
  await page.getByLabel("How may they call you out?").fill("Jihoon Park");
  await press(page, "Save");
  await expect(page.getByLabel("How may they call you out?")).toBeHidden();
  await given.until(number, "ready");
  await given.clock({ to: WEDNESDAY });
  await page.goto(`/orders/${number}/counter`);
  await expect(page.getByText("Jihoon Park", { exact: true })).toBeVisible();
  await expect(page.getByText("박지훈")).toBeVisible();
  await workAs(page, given, stand.url, "jamie", `/orders/${number}`);
  await expect(page.getByText("They write it 박지훈. On the bag stands Jihoon P.")).toBeVisible();
});

test("an insult in the place of a name: the number of the order stands there", { tag: "@s120" }, async ({
  page,
  given,
  stand,
}) => {
  const rude = { email: "max@example.com", name: "Your Mother" };
  const { number } = await given.order({ ...rude, lines: [{ coffee: GUJI }] });
  await workAs(page, given, stand.url, "jamie", `/orders/${number}`);
  await expect(page.getByText("Your Mother").first()).toBeVisible();
  await press(page, "Hide this name");
  await press(page, "Yes, hide it");
  await expect(page.getByRole("button", { name: "Hide this name" })).toBeHidden();
  await expect(page.getByText(/Your M/)).toHaveCount(0);
});
