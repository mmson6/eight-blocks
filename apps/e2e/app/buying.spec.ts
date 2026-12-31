import type { Phone } from "../src/app";
import { expect, test } from "../src/app";
import { DANA } from "../src/test";

// The bag and paying (App 4.1 to 4.29).

const GUJI = "/coffee/blue-door/ethiopia-guji-hambela";
const MARCALA = "/coffee/blue-door/honduras-marcala";
const PINK = "/coffee/cedar-and-sons/colombia-pink-bourbon";
const GUATEMALA = "/coffee/north-branch/guatemala-huehuetenango";

async function take(phone: Phone, ...coffees: readonly string[]): Promise<void> {
  for (const coffee of coffees) {
    await phone.open(coffee);
    await phone.press(/^Add, /);
    await expect(phone.text("Added to your bag")).toBeVisible();
  }
}
/** A guest at the checkout who has said who they are. */
async function asGuest(phone: Phone, email = DANA): Promise<void> {
  await phone.open("/checkout");
  // The bag is looked at once more, because the first order at a shop costs less.
  const isKnown = phone.page.waitForResponse(
    (r) => r.url().endsWith("/v1/shop/bag") && Boolean(r.request().postData()?.includes(email)),
  );
  await phone.type("Email", email);
  await phone.type("Name", "Dana Kim");
  await isKnown;
}
/** Holds the answer of the server until somebody has looked. */
async function hold(phone: Phone, path: string): Promise<() => void> {
  let isOver = false;
  await phone.page.route(path, async (route) => {
    await expect.poll(() => isOver, { timeout: 30_000 }).toBe(true);
    await route.continue();
  });
  return () => {
    isOver = true;
  };
}

test("the bag: more of one, another size, away with it, and back again", async ({ phone }) => {
  await take(phone, GUJI, PINK);
  await phone.open("/bag");
  const bag = phone.sheet("Your bag");
  await expect(bag).toBeVisible();
  await expect(phone.text("Before tax")).toBeVisible();
  await phone.see("4.1");

  await phone.press("One more: Ethiopia Guji Hambela");
  await expect(phone.text("$44.00")).toBeVisible();
  await phone.press(/^12 oz, .*Change Ethiopia Guji Hambela$/);
  await expect(phone.sheet("Change")).toBeVisible();
  await phone.see("4.5");
  await phone.pick(/^2 lb/);
  await phone.press("Save");
  await expect(phone.button(/^2 lb, .*Change Ethiopia Guji Hambela$/)).toBeVisible();

  // Pushed to the left, and there is the red one.
  const pink = phone.button("Colombia Pink Bourbon");
  await pink.evaluate((e) => e.scrollIntoView({ block: "center" }));
  const line = await pink.boundingBox();
  if (!line) throw new Error("There is no Pink Bourbon in the bag");
  await phone.page.mouse.move(300, line.y + 10);
  await phone.page.mouse.down();
  await phone.page.mouse.move(180, line.y + 12, { steps: 12 });
  await phone.page.mouse.up();
  await phone.see("4.2");
  await phone.press("Remove Colombia Pink Bourbon");
  await expect(phone.text("Pink Bourbon removed")).toBeVisible();
  await phone.see("4.3");
  await phone.press("Undo");
  await expect(phone.button("Colombia Pink Bourbon")).toBeVisible();
});

test("an empty bag shows what is ready today", async ({ phone }) => {
  await phone.open("/bag");
  await expect(phone.text("Nothing in here yet.")).toBeVisible();
  await expect(phone.text("These are roasted and ready today.")).toBeVisible();
  await phone.see("4.4");
});

test("pick up or ship, one trip or two, and a roaster that does not ship", async ({ phone, given }) => {
  await given.ask("change", { table: "roastery", where: { slug: "north-branch" }, set: { ships: false } });
  await take(phone, MARCALA, GUJI);
  await phone.open("/bag");
  await phone.press(/^Pick up from Wed, Apr 21/);
  await expect(phone.sheet("Blue Door Roasters")).toBeVisible();
  await phone.see("4.24");
  await phone.pick(/^Two trips/);
  await phone.press("Continue");
  await expect(phone.button(/^Pick up today/)).toBeVisible();
  await expect(phone.button(/^Pick up from Wed, Apr 21/)).toBeVisible();

  await take(phone, PINK, GUATEMALA);
  await phone.open("/bag");
  await phone.press(/Cedar & Sons, /);
  await phone.pick(/^Ship home/);
  await phone.see("4.6");
  await phone.press("Continue");
  await expect(phone.button(/^Ship home, by /)).toBeVisible();
  await phone.press(/North Branch, /);
  await expect(phone.text("North Branch does not ship yet.")).toBeVisible();
  await phone.see("4.26");
});

test("a guest pays by card, corrects the email, and keeps it in an account", async ({ phone, given }) => {
  await take(phone, GUJI);
  // They said yes to notices when they began.
  await phone.open("/bag?notices=yes");
  await phone.press("Check out");
  await expect(phone.title("Check out")).toBeVisible();
  await phone.press("Continue to payment");
  await expect(phone.text("Type the name you will give at the counter.")).toBeVisible();
  await phone.type("Email", "dnaa@example.com");
  await phone.see("4.9");
  await phone.type("Name", "Dana Kim");
  // What was wrong goes as soon as somebody changes it.
  await expect(phone.text(/^Type (your email|the name)/)).toHaveCount(0);
  await phone.press("Continue to payment");
  await expect(phone.text("Add a card")).toBeVisible();
  await phone.see("4.10");
  await phone.press("Add a card");
  await phone.type("Number", "4242424242426411");
  await phone.see("4.11");
  // Without an account their phone hears about this payment, and about nothing else.
  const isKept = phone.page.waitForResponse(
    (r) => r.request().method() === "PUT" && /\/checkouts\/[^/]+\/phone$/.test(r.url()),
  );
  await phone.press("Save card");
  await expect(phone.title("You are in the next roast.")).toBeVisible();
  expect((await isKept).ok()).toBe(true);
  await expect(phone.text("Pick up from Wed, 10:00 am")).toBeVisible();
  await phone.see("4.22");

  await phone.press("Not right? Correct it");
  await phone.type("Email", DANA);
  await phone.press("Send it there");
  await expect(phone.text(`Receipt sent to ${DANA}`)).toBeVisible();
  await given.mail(DANA, "receipt");
  await phone.press("Keep it in an account");
  await phone.signInWithCode(DANA, "Dana Kim");
  await expect(phone.title("Orders")).toBeVisible();
  await expect(phone.button(/Guji/)).toBeVisible();
  // The bag is empty now.
  await phone.open("/bag");
  await expect(phone.text("Nothing in here yet.")).toBeVisible();
});

test("somebody with an account pays with points and a kept card, while the bank thinks", async ({
  phone,
  given,
}) => {
  await phone.signIn();
  await given.ask("points", { email: DANA, points: 400 });
  await given.order({ lines: [{ coffee: "blue-door/brazil-cerrado" }] });
  await take(phone, GUJI);
  await phone.open("/checkout");
  await expect(phone.button(/^Pay \$/)).toBeVisible();
  await phone.see("4.7");
  await phone.page.getByRole("switch", { name: /^Use 400 points/ }).click();
  await expect(phone.text("$8.00 off")).toBeVisible();
  await phone.see("4.8");
  const go = await hold(phone, "**/v1/shop/checkouts/*/confirm");
  await phone.press(/^How to pay/);
  await phone.card("4242424242426411");
  await phone.press(/^Pay \$/);
  await expect(phone.text("Do not close the app")).toBeVisible();
  await phone.see("4.17");
  go();
  await expect(phone.title("You are in the next roast.")).toBeVisible();
  await phone.see("4.21");
  await phone.press("Add the date to my calendar");
  await expect(phone.text("In your calendar")).toBeVisible();
  await phone.press("Done");
  await expect(phone.title("Today")).toBeVisible();
});

test("Apple Pay from the bag is one press", async ({ phone }) => {
  await phone.signIn();
  await take(phone, GUJI);
  await phone.open("/bag");
  await phone.press(phone.by("Pay with Apple Pay", "Pay with Google Pay"));
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("two roasters, and two dates for the calendar", async ({ phone }) => {
  await phone.signIn();
  await take(phone, GUJI, PINK);
  await phone.open("/bag");
  await phone.press(phone.by("Pay with Apple Pay", "Pay with Google Pay"));
  await phone.press("Add the dates to my calendar");
  const sheet = phone.sheet("Add to my calendar");
  await phone.press("Add: Pick up Pink Bourbon", sheet);
  await expect(phone.button("Added: Pick up Pink Bourbon", sheet)).toBeVisible();
  await expect(phone.button("Add: Pick up Guji Hambela", sheet)).toBeVisible();
});

test("a box: where it goes, what USPS thinks of it, and a state that we do not ship to", async ({
  phone,
}) => {
  await phone.signIn();
  await take(phone, PINK);
  await phone.open("/bag");
  await phone.press(/Cedar & Sons, /);
  await phone.pick(/^Ship home/);
  await phone.press("Continue");
  await phone.open("/checkout");
  await phone.press(/^Where to ship/);
  await expect(phone.sheet("Ship to")).toBeVisible();
  await phone.press("Add an address");
  await phone.type("Street", "100 Main St");
  await phone.type("City", "Gary");
  await phone.type("State", "IN");
  await phone.type("ZIP", "46402");
  await phone.see("4.14");
  await phone.press("Save");
  await expect(phone.text("We do not ship to Indiana yet")).toBeVisible();
  await phone.see("4.15");
  await phone.press("Change address");
  await phone.type("Street", "2718 W Palmer St");
  await phone.type("City", "Chicago");
  await phone.type("State", "IL");
  await phone.type("ZIP", "60647");
  await phone.press("Save");
  await expect(phone.sheet("Is something missing?")).toBeVisible();
  await phone.see("4.27");
  await phone.press("Add the apartment");
  await phone.type("Apartment", "Apt 2");
  await phone.press("Save");
  await expect(phone.title("Check out")).toBeVisible();
  await phone.press(/^Ship to/);
  await expect(phone.sheet("Ship to")).toBeVisible();
  await phone.see("4.13");
  await phone.press("Close");
  await phone.press(/^How to pay/);
  await phone.card("4242424242426411");
  await phone.press(/^Pay \$/);
  await expect(phone.text(/^Arrives /)).toBeVisible();
});

test("the bank says no, and another card works", async ({ phone }) => {
  await take(phone, GUJI);
  await asGuest(phone);
  await phone.press("Continue to payment");
  await phone.card("4000000000000002");
  await expect(phone.text("Your bank said no")).toBeVisible();
  await expect(phone.text(/^You have not been charged, and your bag is still here\./)).toBeVisible();
  await phone.see("4.18");
  await phone.press("Use another");
  await phone.card("4242424242426411");
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("the bank asks whether it is them", async ({ phone }) => {
  await take(phone, GUJI);
  await asGuest(phone);
  await phone.press("Continue to payment");
  await phone.card("4000002500003155");
  await expect(phone.button("Continue to my bank")).toBeVisible();
  await phone.see("4.28");
  await phone.press("Continue to my bank");
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("the total is higher than on the button, so it is asked first", async ({ phone, given }) => {
  // Somebody at home has paid with the same card.
  await given.order({
    email: "min@example.com",
    card: "4242424242426411",
    lines: [{ coffee: "blue-door/brazil-cerrado" }],
  });
  await take(phone, GUJI);
  await asGuest(phone);
  await phone.press("Continue to payment");
  await phone.card("4242424242426411");
  await expect(phone.text(/^Your new total is \$/)).toBeVisible();
  await expect(phone.text(/^This card has bought from Blue Door before/)).toBeVisible();
  await phone.see("4.19");
  await phone.press(/^Pay \$/, phone.page.getByRole("alertdialog"));
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("the page stays while somebody types their email, also when nobody answers", async ({
  phone,
  given,
}) => {
  await take(phone, GUJI);
  await phone.open("/checkout");
  await expect(phone.text(/^\$2[0-9]\.[0-9]{2}$/).first()).toBeVisible();
  await given.down(true);
  await phone.type("Email", DANA);
  await phone.type("Name", "Dana Kim");
  await phone.page.waitForTimeout(3500);
  await expect(phone.page.getByLabel("Email", { exact: true })).toHaveValue(DANA);
  await given.down(false);
  await phone.press("Continue to payment");
  await phone.card("4242424242426411");
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("the roast closes while somebody checks out", async ({ phone }) => {
  await take(phone, PINK);
  await asGuest(phone);
  // Friday's roast closes on Thursday at six.
  await phone.clock({ to: "2027-04-15T23:05:00Z" });
  await phone.press("Continue to payment");
  await phone.card("4242424242426411");
  await expect(phone.sheet("Friday’s roast is closed")).toBeVisible();
  await phone.see("4.20");
  await phone.press("Continue");
  await expect(phone.title("Check out")).toBeVisible();
  await phone.press(/^Pay \$/);
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("the signal drops while the card is charged: nobody pays twice", async ({ phone, given }) => {
  await take(phone, GUJI);
  await asGuest(phone);
  await given.ask("silent", { who: "their_answer", on: true });
  await phone.press("Continue to payment");
  await phone.card("4242424242426411");
  await expect(phone.text("We are checking your payment")).toBeVisible();
  await phone.see("4.29");
  await given.ask("silent", { who: "their_answer", on: false });
  // It asks by itself, and nobody has to press "Check now".
  await phone.clock({ minutes: 3 });
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});

test("a bag that waited says what is different", async ({ phone, given }) => {
  await take(phone, MARCALA, GUJI);
  // The orders for Tuesday are closed, and somebody else took the last ready bags.
  await given.order({
    email: "early@example.com",
    lines: [{ coffee: "blue-door/honduras-marcala", quantity: 4 }],
  });
  await phone.clock({ to: "2027-04-20T15:00:00Z" });
  await phone.open("/bag");
  await expect(phone.button("Empty the bag")).toBeVisible();
  await phone.see("4.25");
});
