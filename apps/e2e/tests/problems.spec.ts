import path from "node:path";
import { fillAddress } from "../src/shopping";
import { DANA, expect, type Page, test } from "../src/test";

// The 23 things that go wrong with an order (docs/PROBLEMS.md), on the pages of the customer.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");
const pickup = { lines: [{ coffee: GUJI }] };
const box = { lines: [{ coffee: PINK, grind: "drip" }], ship: ["cedar-and-sons"] };

const title = (page: Page) => page.getByRole("heading", { level: 1 });
const open = (page: Page, name: string) => page.getByRole("link", { name, exact: true }).click();
async function photo(page: Page) {
  await page.locator('input[type="file"]').setInputFiles(PHOTO);
  await expect(page.getByRole("img", { name: "What you sent, 1" })).toBeVisible();
}

test.beforeEach(async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
});

test("the wrong grind: a photo, and a new bag comes", { tag: "@s25" }, async ({
  page,
  given,
  see,
  seeMail,
}) => {
  const { number } = await given.order(box);
  await given.until(number, "delivered");
  await page.goto(`/orders/${number}`);
  await open(page, "Something is wrong");
  await expect(title(page)).toHaveText("What went wrong?");
  await see("3.11");
  await open(page, "Wrong coffee or grind");
  await expect(title(page)).toHaveText("The wrong coffee or grind");
  await expect(page.getByRole("button", { name: "Send" })).toBeDisabled();
  await page.getByLabel("What did you get?").fill("The label says whole bean. I ordered it ground for drip.");
  await photo(page);
  await see("3.12");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(title(page)).toHaveText("Sorted. A new bag is coming.");
  await expect(page.getByText("Nothing to pay")).toBeVisible();
  await see("3.13");
  await seeMail("5.22", DANA, "problem_solved");
  await seeMail("5.15", "theo@cedarandsons.example", "shop_problem");
  await open(page, "Open the new order");
  await expect(page.getByText("This is your new bag")).toBeVisible();
});

test("it says delivered, but it is not here", { tag: "@s24" }, async ({ page, given, see, seeMail }) => {
  const { number } = await given.order({
    ...box,
    lines: [{ coffee: PINK, grind: "drip", quantity: 2 }],
  });
  await given.until(number, "delivered");
  await page.goto(`/orders/${number}`);
  await open(page, "It is not here");
  await expect(title(page)).toHaveText("Let us find it");
  await expect(page.getByText("USPS says: left at the front door")).toBeVisible();
  await page.getByRole("checkbox", { name: "A neighbor or the front desk" }).check();
  await see("3.23");
  await page.getByRole("button", { name: "I looked. It is not here" }).click();
  await expect(title(page)).toHaveText("A person is looking at it");
  await see("3.26");
  await seeMail("5.41", DANA, "report_got");
  await page.getByRole("button", { name: "It turned up" }).click();
  await expect(title(page)).toHaveText(/^Delivered/);
});

test("not their taste: a tip, a refund, and only once", { tag: "@s30" }, async ({
  page,
  given,
  see,
  seeMail,
}) => {
  const { number } = await given.order(box);
  await given.until(number, "delivered");
  await page.goto(`/orders/${number}/problem`);
  await open(page, "I do not like how it tastes");
  await expect(title(page)).toHaveText("Not your taste?");
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(page.getByText("Please say what was off. One tap is enough.")).toBeVisible();
  await page.getByRole("button", { name: "Too sour" }).click();
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(title(page)).toHaveText("Too sour? Try this once");
  await see("3.30");
  await open(page, "It is still not for me");
  await expect(page.getByRole("button", { name: "Refund $18.32" })).toBeVisible();
  await see("3.24");
  await page.getByRole("button", { name: "Refund $18.32" }).click();
  await expect(title(page)).toHaveText("$18.32 is on its way back");
  await expect(page.getByRole("heading", { name: "Rounder, from your roasters" })).toBeVisible();
  await see("3.25");
  await seeMail("5.8", DANA, "refund");

  const next = await given.order({ lines: [{ coffee: "blue-door/rwanda-nyamasheke" }] });
  await given.until(next.number, "handed_over");
  await page.goto(`/orders/${next.number}/problem/taste`);
  await expect(page.getByText(/we did that on/)).toBeVisible();
  await page.getByRole("button", { name: "Too bitter" }).click();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(title(page)).toHaveText("We cannot refund this one");
  await seeMail("5.42", DANA, "said_no");
  await open(page, "Ask us to look again");
  await expect(title(page)).toHaveText("Ask us to look again");
  await see("3.16");
  await page.getByLabel("Why should we change it?").fill("The bag smelled stale when I opened it.");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(title(page)).toHaveText("We look at it again");
});

test("something is off with the beans", { tag: "@s26" }, async ({ page, given, see }) => {
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await page.goto(`/orders/${number}/problem`);
  await open(page, "It tastes burnt, stale, or strange");
  await expect(title(page)).toHaveText("What is off?");
  await expect(page.getByText("It is at its best from Apr 27.")).toBeVisible();
  await see("3.29");
  await page.getByRole("radio", { name: /^Refund \$19\.33/ }).check();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(title(page)).toHaveText("$19.33 is on its way back");
});

test("something is in the bag: nobody else drinks it", { tag: "@s27" }, async ({ page, given, see }) => {
  const { number } = await given.order(pickup);
  await given.order({ ...pickup, email: "other@example.com", name: "Other Person" });
  await given.until(number, "handed_over");
  await page.goto(`/orders/${number}/problem/beans`);
  await page.getByRole("radio", { name: /^A strange smell/ }).check();
  await page.getByRole("button", { name: "Go on" }).click();
  await expect(title(page)).toHaveText("Please stop drinking it");
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(page.getByText("Please tell us whether somebody felt ill.")).toBeVisible();
  await page.getByRole("button", { name: "No", exact: true }).click();
  await page.getByRole("button", { name: "Something is in it" }).click();
  await page.getByLabel("What did you find?").fill("A small piece of metal.");
  await page.getByLabel("Your phone number").fill("(773) 555-0118");
  await see("3.31");
  await page.getByRole("button", { name: "Send now" }).click();
  await expect(title(page)).toHaveText("We call you today");
  const alarms = await given.ask<unknown[]>("alarms");
  expect(alarms.length).toBeGreaterThan(0);
});

test("at the counter: the door is closed, and it is shipped for free", { tag: "@s21" }, async ({
  page,
  given,
  see,
}) => {
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await given.clock({ to: "2027-04-21T16:00:00Z" });
  await page.goto(`/orders/${number}`);
  await page.getByRole("button", { name: "The shop is closed" }).click();
  await expect(title(page)).toHaveText("Closed, or not ready?");
  await expect(page.getByText(/until Fri, Apr 30/)).toBeVisible();
  await see("3.21");
  await page.getByRole("radio", { name: /^Ship it to me, free/ }).check();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(title(page)).toHaveText("Where should we send it?");
  await expect(page.getByText("Free, Blue Door pays it")).toBeVisible();
  await fillAddress(page);
  await page.getByRole("button", { name: "Ship it to me" }).click();
  await expect(page.getByText("2718 W Palmer St, Apt 2, Chicago 60647")).toBeVisible();
});

test("at the counter: they cannot find the bag, and then they do", { tag: "@s28" }, async ({
  page,
  given,
  see,
  seeMail,
}) => {
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await given.clock({ to: "2027-04-21T15:41:00Z" });
  await page.goto(`/orders/${number}/problem/counter`);
  await page.getByRole("radio", { name: /^They could not find my bag/ }).check();
  await see("3.32");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(title(page)).toHaveText("They could not find your bag");
  await expect(page.getByText("We asked Blue Door on their screen.")).toBeVisible();
  await seeMail("5.57", "ana@bluedoorroasters.example", "shop_question");
  await given.clock({ minutes: 3 });
  await given.ask("shopAnswers", {
    number,
    answer: "still_here",
    note: "Found it. It was on the shelf for Thursday. Jamie has it at the counter.",
  });
  // The line appears by itself, nobody loads the page again.
  await expect(page.getByText("Found it. It was on the shelf for Thursday.")).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText("Solved in three minutes")).toBeVisible();
  await seeMail("5.66", DANA, "bag_found");
  await see("3.35");
  await page.getByRole("button", { name: "Yes" }).click();
  await expect(page.getByText("Thank you. Good to know.")).toBeVisible();
  await page.getByLabel("Write to us").fill("Got it. Thank you!");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Got it. Thank you!")).toBeVisible();
});

test("“picked up”, but that was not them", async ({ page, given }) => {
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await page.goto(`/orders/${number}`);
  await open(page, "That was not me");
  await expect(page.getByRole("radio", { name: /^It says “picked up”/ })).toBeChecked();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(title(page)).toHaveText("We asked Blue Door");
  await given.ask("shopAnswers", { number, answer: "mixed_up" });
  await page.reload();
  await expect(title(page)).toHaveText("Sorted. A new bag is coming.");
});

test("something about the payment", { tag: "@s29" }, async ({ page, given, see }) => {
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await page.goto(`/orders/${number}/problem`);
  await open(page, "Charged twice, or no refund yet");
  await expect(title(page)).toHaveText("You were charged once");
  await expect(page.getByText("$19.33, paid")).toBeVisible();
  await expect(page.getByText("Taken off")).toBeVisible();
  await see("3.33");
  await page.getByRole("button", { name: "Something is still wrong" }).click();
  await expect(title(page)).toHaveText("A person is looking at it");
});

test("a roast is stopped: please do not drink it", { tag: ["@s27", "@s97"] }, async ({
  page,
  given,
  see,
  seeMail,
}) => {
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await given.clock({ days: 1 });
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "safety",
    message: "Something went wrong in this batch, and Blue Door found out today.",
  });
  await seeMail("5.58", DANA, "do_not_drink");
  await page.goto(`/orders/${number}`);
  await open(page, "Read what to do");
  await expect(title(page)).toHaveText("Please do not drink your Ethiopia Guji Hambela");
  await see("3.34");
  await open(page, "What everybody can read");
  await expect(title(page)).toHaveText("Do not drink Ethiopia Guji Hambela from April 20");
  await see("3.36");
  await page.goBack();
  await page.getByRole("button", { name: "Send me a new one instead" }).click();
  await expect(page.getByText("You asked for a new bag. It is on its way")).toBeVisible();
});

test("a roast came out too dark: the money back", async ({ page, given, seeMail }) => {
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await given.clock({ days: 1 });
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "quality",
    message: "This batch came out too dark, and yours may be from it. Sorry! Ana",
  });
  await seeMail("5.73", DANA, "batch_not_right");
  await page.goto(`/orders/${number}`);
  await open(page, "Choose a new bag or your money back");
  await expect(title(page)).toHaveText("Your Ethiopia Guji Hambela did not turn out right");
  await page.getByRole("button", { name: "$19.33 back" }).click();
  await expect(page.getByText(/\$19\.33 goes back to Visa ending \d+, in 5 to 10 days/)).toBeVisible();
});

test("a ready bag did not turn out right: nobody goes there for it", { tag: "@s27" }, async ({
  page,
  given,
  seeMail,
}) => {
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "quality",
    message: "This batch came out too dark, and yours may be from it. Sorry! Ana",
  });
  const mail = await seeMail("5.73", DANA, "batch_not_right");
  expect(mail.text).toContain("The bag stays in the shop.");
  await page.goto("/");
  await expect(page.getByText("Something changed with your Ethiopia Guji Hambela.")).toBeVisible();
  await page.goto(`/orders/${number}`);
  await expect(page.getByText("This bag stays in the shop")).toBeVisible();
  await expect(page.getByText(/Come by/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "I am here" })).toHaveCount(0);
  await page.getByRole("link", { name: "Choose", exact: true }).click();
  await expect(title(page)).toHaveText("Your Ethiopia Guji Hambela did not turn out right");
  await expect(page.getByText("It stays in the shop")).toBeVisible();
});

test("nobody should drink it, and their money for it is back already", { tag: "@s27" }, async ({
  page,
  given,
  seeMail,
}) => {
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await given.ask("report", { number, kind: "burnt_or_stale", wants: "refund" });
  await given.clock({ days: 1 });
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "safety",
    message: "Something went wrong in this batch, and Blue Door found out today.",
  });
  const mail = await seeMail("5.58", DANA, "do_not_drink");
  expect(mail.text).toContain("You have had it back already");
  await page.goto(`/orders/${number}`);
  await open(page, "Read what to do");
  await expect(title(page)).toHaveText("Please do not drink your Ethiopia Guji Hambela");
  await expect(page.getByText("You have had it back already, so there is nothing to choose")).toBeVisible();
  await expect(page.getByRole("button", { name: /back$|new one instead/ })).toHaveCount(0);
});
