import { openLink } from "../src/letters";
import { workAsUs } from "../src/ours";
import { DOOR, GUJI, open, PINK, press, title, workAs } from "../src/shop";
import { addToBag, fillCard, payButton, GUJI as THE_GUJI } from "../src/shopping";
import { DANA, expect, test } from "../src/test";

// Emails that somebody gets once in a year, or never. Each is brought about here, and everything in it leads somewhere
// (docs/JOBS_AND_MESSAGES.md, part 3). It is Thursday, April 15, 2027.

const ANA = "ana@bluedoorroasters.example";
const SAM = "sam@fullertonstudio.example";
const HALSTED = "halsted-street-coffee";
const at8 = (day: string) => `${day}T13:05:00Z`;

test("a regular order: one is skipped, and then it waits", async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.order({ lines: [{ coffee: PINK }], ship: ["cedar-and-sons"], everyWeeks: 2 });
  const pink = { table: "product", where: { slug: "colombia-pink-bourbon" } };
  await given.ask("change", { ...pink, set: { sale_state: "sold_out" } });
  await given.clock({ to: "2027-04-28T13:01:00Z" });
  const skipped = await given.mail(DANA, "regular_skipped");
  expect(skipped.text).toContain("We never swap a coffee without asking");

  await given.ask("change", { ...pink, set: { sale_state: "season_over" } });
  await given.clock({ to: "2027-05-12T13:01:00Z" });
  const waits = await given.mail(DANA, "regular_waits");
  expect(waits.subject).toBe("Colombia Pink Bourbon is over");
  await openLink(page, waits, "Pick another coffee");
  await expect(title(page)).toHaveText("Change it");
  await expect(page.getByText("Colombia Pink Bourbon")).toHaveCount(0);
});

test("a regular order that was paused goes on by itself", async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const { regular } = await given.order({
    lines: [{ coffee: PINK }],
    ship: ["cedar-and-sons"],
    everyWeeks: 2,
  });
  await page.goto(`/orders/regular/${regular}`);
  await press(page, "Pause it");
  await page.getByRole("dialog").getByRole("button", { name: "Pause it" }).click();
  await expect(title(page)).toHaveText("Every two weeks, paused");
  await given.clock({ to: "2027-05-24T13:11:00Z" });
  const mail = await given.mail(DANA, "regular_goes_on");
  expect(mail.text).toContain("It goes on with the roast on Fri, May 28.");
});

test("a roaster is back, and a new one opens nearby", async ({ page, given, stand }) => {
  await given.ask("pause", { shop: "blue-door", until: "2027-04-16", why: "We are catching up." });
  await page.goto("/chicago/roasters/blue-door");
  await page.getByLabel("Email").fill("lea@example.com");
  await press(page, "Tell me when they are back");
  await expect(page.getByRole("heading", { name: "We will tell you." })).toBeVisible();

  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/account/emails");
  const openings = page.getByRole("switch", { name: /^Openings near you/ });
  await openings.click();
  await expect(openings).toBeChecked();
  await given.ask("openedAt", { shop: "north-branch", at: "2027-04-15T14:00:00Z" });
  await given.clock({ to: at8("2027-04-16") });
  expect((await given.mail("lea@example.com", "roaster_is_back")).subject).toContain("Blue Door");
  const near = await given.mail(DANA, "roaster_near_you");
  expect(near.subject).toBe("New near you: North Branch Roasting");
});

test("nobody could look at an address when it was typed: the question comes by email", async ({
  page,
  given,
  stand,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.ask("silent", { who: "labels", on: true });
  await given.order({
    lines: [{ coffee: GUJI }],
    ship: ["blue-door"],
    address: { street: "2718 W Palmer St", overruled: false },
  });
  await given.ask("silent", { who: "labels", on: false });
  await given.clock({ minutes: 11 });
  const mail = await given.mail(DANA, "address_question");
  expect(mail.text).toContain("Is the apartment missing?");
  await openLink(page, mail, "Look at the address");
  await page.getByLabel("Street address").fill("2718 W Palmer St, Apt 2");
  await press(page, "Save");
  await expect(page.getByText("2718 W Palmer St, Apt 2")).toBeVisible();
});

test("somebody presses “Pay”, closes the page, and then their bank says no", async ({ page, given }) => {
  await addToBag(page, THE_GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("lea@example.com");
  await page.getByLabel("Name for pickup").fill("Lea Novak");
  await fillCard(page, "4000000000009995");
  await given.ask("silent", { who: "their_answer", on: true });
  await payButton(page).click();
  await expect(page.getByRole("heading", { name: "We are checking your payment" })).toBeVisible();
  await page.goto("/how-it-works");
  await given.ask("silent", { who: "their_answer", on: false });
  await given.clock({ minutes: 3 });
  await given.clock({ minutes: 11 });
  const mail = await given.mail("lea@example.com", "not_paid");
  expect(mail.text).toContain("your bank said no to $19.33");
  await openLink(page, mail, "Back to your bag");
  await expect(page.getByText(THE_GUJI.name).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Check out" })).toBeVisible();
});

test("the mail measured three boxes, and they were bigger than their labels say", async ({
  page,
  given,
  stand,
}) => {
  const numbers: string[] = [];
  for (const name of ["lee", "max", "ina"]) {
    const { number } = await given.order({
      email: `${name}@example.com`,
      lines: [{ coffee: GUJI }],
      ship: ["blue-door"],
    });
    numbers.push(number);
  }
  for (const number of numbers) await given.until(number, "shipped");
  await given.clock({ to: "2027-04-22T15:00:00Z" });
  for (const number of numbers) {
    const size = { length: 12, width: 10, height: 6 };
    await given.ask("measured", { number, more: 90, size });
  }
  await workAs(page, given, stand.url, "ana");
  const mail = await given.mail(ANA, "boxes_measured");
  expect(mail.text).toContain("Label: 14 oz, 10 × 7 × 3 in. USPS: 12 × 10 × 6 in");
  await openLink(page, mail, "Open shipping labels");
  await expect(title(page)).toHaveText("Ship today");
});

test("the money of a week has not left by Friday evening", async ({ page, given, stand }) => {
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  await given.ask("change", {
    table: "switch",
    where: { key: "send_payouts" },
    set: { enabled: false },
  });
  await given.clock({ to: "2027-04-30T22:30:00Z" });
  await workAs(page, given, stand.url, "ana");
  const mail = await given.mail(ANA, "payout_late");
  expect(mail.subject).toBe("Your payout for Apr 19 to 25 is late");
  await openLink(page, mail, "Look at your payouts");
  await expect(title(page)).toHaveText("Payouts");
});

test("two people say that they are the owner, and only the license can settle it", async ({ given }) => {
  const lee = { email: "lee@example.com", name: "Lee Park" };
  await given.ask("claims", { listing: "blue-door", ...lee, how: "instagram" });
  // The message came from the shop's account. Now the owner is asked, and says nothing.
  await given.ask("claim", { listing: "blue-door" });
  await given.clock({ days: 3, minutes: 11 });
  await given.mail(lee.email, "claim_needs_license");
});

test("a page goes back that somebody should not have had", async ({ page, given, stand }) => {
  const eve = { email: "eve@example.com", name: "Eve Stone" };
  await given.ask("claims", { listing: HALSTED, ...eve, how: "license" });
  await given.ask("claim", { listing: HALSTED });
  await workAsUs(page, given, stand.url, `/roasteries/${HALSTED}`);
  await press(page, "Take the page back");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox").fill("The license you sent belongs to somebody else.");
  await sheet.getByRole("button", { name: "Take it back" }).click();
  const mail = await given.mail(eve.email, "page_taken_back");
  expect(mail.text).toContain("belongs to somebody else");
});

test("a shop that has left hears the last word from us", async ({ page, given, stand }) => {
  const { number } = await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await workAs(page, given, stand.url, "ana", "/leave");
  await press(page, "Give notice");
  await press(page, "Yes, give notice");
  await expect(page.getByText("You gave notice on Thu, Apr 15")).toBeVisible();
  await given.until(number, "handed_over");
  await given.clock({ to: "2027-05-15T15:00:00Z" });
  const last = await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await given.clock({ to: "2027-05-16T15:00:00Z" });
  await page.goto(DOOR);
  await expect(page.getByText("New orders have ended")).toBeVisible();
  await expect(page.getByText("Sat, May 15 was the last day.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take orders again" })).toHaveCount(0);
  await open(page, "What comes next");
  await expect(title(page)).toHaveText("Stop selling here");
  await expect(page.getByText("We finish what is paid, and then your last money comes.")).toBeVisible();

  await given.until(last.number, "handed_over");
  for (const to of ["2027-06-09", "2027-06-10", "2027-06-16", "2027-06-17", "2027-07-14", "2027-07-15"])
    await given.clock({ to: `${to}T15:00:00Z` });
  const mail = await given.mail(ANA, "goodbye");
  // Their numbers and statements stay theirs. Only the shop is closed.
  await openLink(page, mail, "Download everything");
  await expect(title(page)).toHaveText("Where your numbers come from");
  await expect(page.getByRole("link", { name: "Download everything" })).toBeVisible();
  await page.goto(DOOR);
  await expect(page.getByText("This shop is closed here")).toBeVisible();
  await expect(page.getByRole("button", { name: "Take orders again" })).toHaveCount(0);
  await page.goto(`${DOOR}/leave`);
  await expect(page.getByText("Everything is paid. Do you want to come back one day?")).toBeVisible();
});

test("a box that the mail had already: the first one comes all the same", async ({ page, given }) => {
  const { number } = await given.order({
    email: DANA,
    name: "Dana Kim",
    lines: [{ coffee: PINK }],
    ship: ["cedar-and-sons"],
  });
  await given.until(number, "label");
  await given.ask("stopBatch", {
    shop: "cedar-and-sons",
    coffee: "colombia-pink-bourbon",
    roastedOn: "2027-04-16",
    kind: "quality",
    message: "It came out too dark. Sorry!",
  });
  // They read that it stays in the shop, and want another one.
  const letter = await given.mail(DANA, "batch_not_right");
  expect(letter.text).toContain("stays in the shop");
  await openLink(page, letter, "New bag");
  await page.getByRole("button", { name: "A new bag" }).click();
  await expect(page.getByText(/You asked for a new bag/)).toBeVisible();
  // The mail had collected it before.
  await given.ask("box", { number, what: "scanned", note: "Left Chicago" });
  const mail = await given.mail(DANA, "left_all_the_same");
  expect(mail.subject).toBe("The first box comes all the same");
});

test("a business hears that nobody should drink a roast, and that its order comes another day", async ({
  page,
  given,
  stand,
}) => {
  await given.ask("wholesale");
  await given.signedIn(page.context(), stand.url, { email: SAM });
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "house-espresso",
    roastedOn: "2027-04-08",
    kind: "safety",
    message: "A piece of metal may be in one of the bags.",
  });
  const stopped = await given.mail(SAM, "business_stopped");
  expect(stopped.text).toContain("A piece of metal may be in one of the bags.");
  // Nothing was wrong. They have put the bags aside, so they hear it.
  await page.goto("/chicago/roasters/blue-door");
  await open(page, "What to do if you have one");
  await page.waitForURL(/\/stopped\//);
  await workAsUs(page, given, stand.url, `/problems/batch/${new URL(page.url()).pathname.split("/").at(-1)}`);
  await press(page, "Nothing was wrong, put it back on sale");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("How do we know?").fill("The metal was from a pen");
  await sheet.getByRole("button", { name: "Put it back on sale" }).click();
  await given.signedIn(page.context(), stand.url, { email: SAM });
  await openLink(page, await given.mail(SAM, "business_fine_again"), "See the order");
  await expect(title(page)).toBeVisible();

  // The roast of their next order is called off, so it goes into the one after it.
  await given.ask("change", {
    table: "roast",
    where: { roast_on: "2027-04-22" },
    set: { status: "cancelled", off_because: "called_off" },
  });
  await given.clock({ minutes: 11 });
  await given.mail(SAM, "business_moved");
});

test("a shop forgets to say that the coffee of its cafés went out", async ({ page, given, stand }) => {
  await given.ask("wholesale");
  await given.clock({ to: "2027-04-24T15:05:00Z" });
  await workAs(page, given, stand.url, "ana");
  const mail = await given.mail(ANA, "wholesale_forgotten");
  expect(mail.subject).toMatch(/^Did the coffee for \d businesses go out\?$/);
  await openLink(page, mail, "Say it now");
  const list = page.getByRole("list", { name: "For cafés and offices" });
  await expect(list.getByText(/Was due Fri, Apr 23\. Did it go out\?/).first()).toBeVisible();
  const corner = list.getByRole("listitem").filter({ hasText: "Corner Table Cafe" });
  await corner.getByRole("button", { name: /^It went out/ }).click();
  await expect(corner).toHaveCount(0);
});

test("a regular order of a business swaps nothing when its coffee is gone", async ({
  page,
  given,
  stand,
}) => {
  await given.ask("wholesale");
  await given.signedIn(page.context(), stand.url, { email: SAM });
  const house = { table: "product", where: { slug: "house-espresso" } };
  await given.ask("change", { ...house, set: { sale_state: "sold_out" } });
  await page.goto("/business/fullerton-studio/regular");
  const card = page.getByRole("region", { name: /^Every two weeks, on Thursday/ });
  await card.getByRole("button", { name: /^Skip next/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Skip it" }).click();
  await expect(card).not.toContainText("Next: roasts");
  await given.clock({ to: "2027-05-06T15:00:00Z" });
  const mail = await given.mail(SAM, "business_skipped");
  expect(mail.text).toContain("What is in your regular order is sold out at Blue Door.");
});

test("a business does not need the coffee for its event anymore", async ({ page, given, stand }) => {
  await given.ask("wholesale");
  await given.signedIn(page.context(), stand.url, { email: SAM });
  await page.goto("/business/fullerton-studio/event");
  await page.getByLabel("When do you need it").fill("2027-05-01");
  await page.getByLabel("How many people").fill("120");
  await press(page, "Ask Blue Door");
  await expect(page.getByText("It waits for their yes")).toBeVisible();
  await press(page, "Call it off");
  await page.getByRole("dialog").getByRole("button", { name: "Call it off" }).click();
  await workAs(page, given, stand.url, "ana", "/wholesale");
  const mail = await given.mail(ANA, "wholesale_not_any_more");
  expect(mail.subject).toContain("Fullerton Studio");
});
