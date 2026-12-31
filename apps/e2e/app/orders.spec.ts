import { codeIn, expect, test } from "../src/app";
import { DANA } from "../src/test";

// What happens to an order after it is paid (App 5.1 to 5.34, 5.43, 5.45, 8.37).

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const pickup = { lines: [{ coffee: GUJI }] };
const box = { lines: [{ coffee: PINK, quantity: 2, grind: "drip" }], ship: ["cedar-and-sons"] };

test("the first page of orders, before and after the first one", async ({ phone, given }) => {
  await phone.signIn();
  await phone.open("/orders");
  await expect(phone.text("Nothing ordered yet.")).toBeVisible();
  await phone.see("5.2");
  await given.order(pickup);
  await given.order(box);
  const old = await given.order({ lines: [{ coffee: "blue-door/honduras-marcala" }] });
  await given.until(old.number, "handed_over");
  await phone.tellTime();
  await phone.open("/orders");
  await expect(phone.text("Earlier")).toBeVisible();
  await expect(phone.button(/Pick up from Wed/)).toBeVisible();
  await phone.see("5.1");

  await phone.hold(/Pick up from Wed/);
  await expect(phone.page.getByRole("menuitem", { name: "Receipt" })).toBeVisible();
  await phone.see("5.3");
  await phone.choose("Receipt");
  await expect(phone.title("Receipt")).toBeVisible();
  await expect(phone.text("Sales tax")).toBeVisible();
  await phone.see("5.18");
  await phone.press("Back");
  await phone.press("Buy Honduras Marcala again");
  await expect(phone.sheet("Your bag")).toBeVisible();
});

test("older orders, as far back as somebody wants to look, and none is missing when one more is over", async ({
  phone,
  given,
}) => {
  await phone.signIn();
  const cancel = async (number: string) => {
    const gone = await phone.page.context().request.post(`${phone.url}/v1/shop/orders/${number}/cancel`, {
      headers: { "x-app": "ios 1.1.0", "idempotency-key": crypto.randomUUID() },
    });
    expect(gone.ok(), await gone.text()).toBe(true);
  };
  const numbers: string[] = [];
  for (let n = 0; n < 13; n++) numbers.push((await given.order(pickup)).number);
  const [last = "", ...others] = numbers.reverse();
  for (const number of others) await cancel(number);
  await phone.tellTime();
  await phone.open("/orders");
  const name = /^Guji Hambela.*cancelled/i;
  const earlier = phone.page
    .getByRole("button", { name })
    .or(phone.page.getByRole("link", { name }))
    .filter({ visible: true });
  await expect(earlier).toHaveCount(10);
  await phone.press("Show older orders");
  await expect(earlier).toHaveCount(12);
  await expect(phone.button("Show older orders")).toHaveCount(0);

  // One more is over, on another phone. The first page has a new end, and the one before it stands on the second.
  await cancel(last);
  await phone.page.clock.runFor(20_000);
  await phone.tab("Shop");
  await phone.tab("Orders");
  await expect(earlier).toHaveCount(13);
  await phone.isSound();
});

test("waiting, changed, cancelled, and where the money is", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await phone.open(`/order/${number}`);
  await expect(phone.text("In the next roast")).toBeVisible();
  await expect(phone.text("Roasts Tuesday")).toBeVisible();
  await phone.see("5.4");

  await phone.press(/^Change this order/);
  await expect(phone.title("Change this order")).toBeVisible();
  await phone.see("5.30");
  await phone.press(/^Grind/);
  await phone.choose("Drip");
  await phone.press("Save");
  await expect(phone.text("Changed")).toBeVisible();

  await phone.press(/^Ask us/);
  await phone.type("Your message", "Can my neighbor pick it up?");
  await phone.see("5.27");
  await phone.press("Send");
  await expect(phone.text("Can my neighbor pick it up?")).toBeVisible();
  await phone.press("Back");

  await phone.press("Cancel order");
  await expect(phone.sheet("Cancel your Guji Hambela?")).toBeVisible();
  await phone.see("5.19");
  await phone.press("Cancel and refund");
  await expect(phone.text("Cancelled. Where is my refund?")).toBeVisible();
  await phone.see("5.20");
  await phone.press(/^Guji Hambela/);
  await expect(phone.title("$19.33 is on its way back")).toBeVisible();
  await phone.see("5.34");
  await given.mail(DANA, "order_cancelled");
});

test("a ready bag that is set aside already stays as it is, and the other one can change", async ({
  phone,
  given,
}) => {
  await phone.signIn();
  // Thursday, April 15: that is when a bag of it stands on the shelf.
  await given.clock({ to: "2027-04-15T15:09:00Z" });
  await phone.tellTime();
  const { number } = await given.order({
    lines: [{ coffee: "blue-door/honduras-marcala", from: "shelf" }, { coffee: GUJI }],
  });
  await phone.open(`/change/${number}`);
  await expect(phone.button(/^Grind of Honduras Marcala/)).toBeVisible();
  await expect(phone.page.getByRole("textbox", { name: "Name for pickup" })).toBeVisible();
  await given.ask("setsAside", { number });
  await phone.open(`/change/${number}`);
  await expect(
    phone.text(/^Your Honduras Marcala, whole bean, is set aside already, with the name Dana Kim on it\./),
  ).toBeVisible();
  await expect(phone.button(/^Grind of Honduras Marcala/)).toHaveCount(0);
  await expect(phone.page.getByRole("textbox", { name: "Name for pickup" })).toHaveCount(0);
  await phone.isSound();
  await phone.press(/^Grind of Ethiopia Guji Hambela/);
  await phone.choose("Drip");
  await phone.press("Save");
  await expect(phone.text("Changed")).toBeVisible();
});

test("roasted, ready, the counter, a friend, and picked up", async ({ phone, given }) => {
  await phone.signIn();
  await given.ask("change", {
    table: "roastery",
    where: { slug: "blue-door" },
    set: { pickup_note: "At the end of the bar. No need to stand in line." },
  });
  const { number } = await given.order(pickup);
  await given.until(number, "roasted");
  await phone.tellTime();
  await phone.open(`/order/${number}`);
  await expect(phone.text("Ready tomorrow")).toBeVisible();
  await phone.see("5.5");

  await given.until(number, "ready");
  await phone.clock({ to: "2027-04-21T15:00:00Z" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Come by until 3:00 pm.")).toBeVisible();
  // In the words of the shop. And whoever is new there would ring it up once more.
  await expect(phone.text("At the end of the bar.")).toBeVisible();
  await expect(phone.text("No need to stand in line. It is paid.")).toBeVisible();
  await phone.see("5.6");
  // The same as a card in the wallet of the phone (5.10). It says who, where and when, and never “today”.
  await phone.press(phone.by("Add to Apple Wallet", "Add to Google Wallet"));
  const taken = () => phone.page.evaluate(() => (window as { inWallet?: string }).inWallet ?? "");
  await expect.poll(taken).not.toBe("");
  const card = await taken();
  if (phone.os === "android") expect(card).toMatch(/^https:\/\/pay\.google\.com\/gp\/v\/save\//);
  else
    expect(JSON.parse(Buffer.from(card, "base64").toString("utf8")).card).toMatchObject({
      about: "Pick up at Blue Door",
      when: { says: "Ready" },
      name: { says: "Dana Kim" },
      rows: [{ label: "Wed, Apr 21", says: "8:00 am to 3:00 pm" }, { label: "Kept until" }],
    });
  await phone.press(/^A friend picks it up/);
  await expect(phone.sheet("Send a friend")).toBeVisible();
  await phone.see("5.9");
  await phone.press("Close");

  await phone.press("I am here");
  // No screen of this shop can ring at this minute, so the phone does not say that it did.
  await expect(phone.title("Say your name.")).toBeVisible();
  await expect(phone.text(`Paid. ${number}`)).toBeVisible();
  await expect(phone.text(/^At the end of the bar\. No need to stand in line\./)).toBeVisible();
  await phone.see("5.7");
  await phone.press("They want a code");
  await expect(phone.page.getByLabel(/^Pickup code/)).toBeVisible();
  await phone.see("5.8");
  // They press their button, and it stands here by itself.
  await given.clock({ to: "2027-04-21T15:42:00Z" });
  await given.ask("handOver", { number });
  await phone.tellTime();
  await expect(phone.text("Enjoy it, Dana.")).toBeVisible({ timeout: 25_000 });
  await phone.see("5.14");

  await phone.clock({ days: 7 });
  await phone.open(`/order/${number}`);
  await phone.press(/^Would you buy it again/);
  await expect(phone.text("Would you buy it again?")).toBeVisible();
  await phone.see("5.28");
  await phone.press("Yes");
  await expect(phone.title("Kept")).toBeVisible();
  await phone.see("5.29");
});

test("not for them: what was off", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await phone.clock({ days: 7 });
  await phone.open(`/order/${number}`);
  await phone.press(/^Would you buy it again/);
  await phone.press("Not for me");
  await expect(phone.title("What was off?")).toBeVisible();
  await phone.pick("Too light");
  await phone.see("5.43");
  await phone.press("Send");
  await expect(phone.text("Thank you. We keep it in mind")).toBeVisible();
});

test("nobody pressed “Ready”, and the page says so", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "roasted");
  await phone.clock({ to: "2027-04-21T15:30:00Z" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Not ready yet")).toBeVisible();
  await phone.see("5.45");
  await phone.clock({ to: "2027-04-22T15:30:00Z" });
  await phone.open(`/order/${number}`);
  await phone.press("All my money back, $19.33");
  await expect(phone.title("$19.33 is on its way back")).toBeVisible();
});

test("the last day, and nobody came for it", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await phone.clock({ to: "2027-04-28T15:00:00Z" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Last day")).toBeVisible();
  await phone.see("5.12");
  await phone.clock({ to: "2027-04-28T21:00:00Z" });
  await phone.clock({ to: "2027-04-29T15:00:00Z" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("It was not picked up.")).toBeVisible();
  await phone.see("5.13");

  // Shipped once for the postage.
  await phone.press("Ship it, $5.50");
  await expect(phone.title("Ship it instead")).toBeVisible();
  await phone.type("Street", "2718 W Palmer St");
  await phone.type("Apartment", "Apt 2");
  await phone.type("City", "Chicago");
  await phone.type("State", "IL");
  await phone.type("ZIP", "60647");
  await phone.press(/^How to pay/);
  await phone.card("4242424242426411");
  await phone.see("5.11");
  await phone.press("Pay $5.50 and ship");
  await expect(phone.text("2718 W Palmer St, Apt 2")).toBeVisible();
});

test("too late to cancel, and what is still possible", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await phone.open(`/order/${number}`);
  await phone.press("Cancel order");
  await expect(phone.sheet("Cancel your Guji Hambela?")).toBeVisible();
  await phone.clock({ to: "2027-04-19T23:01:00Z" });
  await phone.press("Cancel and refund");
  await expect(phone.sheet("The roast is already planned")).toBeVisible();
  await phone.see("5.21");
});

test("in a box: on its way, and at the door", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await phone.tellTime();
  await phone.open(`/order/${number}`);
  await expect(phone.text("Arrives Monday")).toBeVisible();
  await expect(phone.text(/^Left Chicago, Fri/)).toBeVisible();
  await phone.see("5.15");
  await given.ask("box", { number, what: "delivered", note: "Left at the front door" });
  await phone.open(`/order/${number}`);
  await phone.page.reload();
  await expect(phone.text("Two bags at your door.")).toBeVisible();
  await phone.see("5.17");
});

test("the box is late, and then it is too late", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await phone.clock({ to: "2027-04-21T15:00:00Z" });
  await given.ask("box", { number, what: "late", expectedOn: "2027-04-22" });
  await phone.open(`/order/${number}`);
  // Promised until Tuesday, and USPS says Thursday now.
  await expect(phone.text("Two days late")).toBeVisible();
  await phone.see("5.16");
  await phone.clock({ to: "2027-04-23T15:00:00Z" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Your box is late.")).toBeVisible();
  await phone.pick(/^Two new bags/);
  await phone.press("Continue");
  await expect(phone.text("Two new bags are on their way")).toBeVisible();
});

test("the roaster is late with a box: no page names a day that is over, and nobody blames the mail", async ({
  phone,
  given,
}) => {
  await phone.signIn();
  const { number } = await given.order(box);
  await given.until(number, "roasted");
  // It should have left on Friday, and it is Monday.
  await phone.clock({ to: "2027-04-19T17:00:00Z" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("It has not left yet.")).toBeVisible();
  await expect(phone.text(/should have given it to the mail by now. We asked them/)).toBeVisible();
  await expect(phone.text(/Apr (19|20)/)).toHaveCount(0);
  await phone.look(`/order/${number}`);

  await given.until(number, "shipped");
  await phone.tellTime();
  await phone.open(`/order/${number}`);
  await phone.page.reload();
  await expect(phone.text("Two days late")).toBeVisible();
  await expect(phone.text("Now Thursday")).toBeVisible();
  await expect(phone.text(/^We had said/)).toBeVisible();
  await expect(phone.text(/^Cedar & Sons gave it to the mail later than planned\./)).toBeVisible();
  await phone.look(`/order/${number}`);
});

test("the box comes back, and goes out again", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "returning", note: "The address is not complete" });
  await phone.tellTime();
  await phone.open(`/order/${number}`);
  await expect(phone.text("Your box is going back.")).toBeVisible();
  await phone.see("5.32");
  await phone.pick(/^Fix the address, \$5\.50/);
  await phone.press("Continue");
  await expect(phone.title("Where should we send it?")).toBeVisible();
  await phone.type("Street", "1500 N Wells St");
  await phone.type("Apartment", "Apt 4");
  await phone.type("City", "Chicago");
  await phone.type("State", "IL");
  await phone.type("ZIP", "60610");
  await phone.press(/^How to pay/);
  await phone.card("4242424242426411");
  await phone.press("Pay $5.50 and ship");
  await expect(phone.text(/sends it out again the day it is there/)).toBeVisible();
});

test("the box comes back to a roaster without a counter: again, or the money for the coffee", async ({
  phone,
  given,
}) => {
  await phone.signIn();
  await given.ask("onlySends", { shop: "cedar-and-sons" });
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "returning", note: "The address is not complete" });
  await phone.open(`/order/${number}`);
  await expect(phone.text(/^No answer until two days after it is back\? Then \$/)).toBeVisible();
  await expect(phone.text(/^Pick it up in/)).toHaveCount(0);
  await phone.pick(/^\$\d+\.\d\d back/);
  await phone.press("Continue");
  await expect(phone.title(/^\$\d+\.\d\d is on its way back$/)).toBeVisible();
});

test("the roast moves, and saying nothing is a yes", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.ask("moveRoast", { shop: "blue-door", on: "2027-04-20", to: "2027-04-22", reason: "repair" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Now Thursday")).toBeVisible();
  await phone.see("5.31");
  await phone.press("That works");
  await expect(phone.text("In the next roast")).toBeVisible();
});

test("the roaster cannot make it", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.ask("cannotMake", { number, reason: "green_late" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("It will miss Tuesday’s roast.")).toBeVisible();
  await phone.see("5.22");
  await phone.pick(/^Wait for the next roast/);
  await phone.press("Confirm");
  await expect(phone.text("In the next roast")).toBeVisible();
});

test("the door is closed, and it comes by mail for free", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await phone.clock({ to: "2027-04-21T16:00:00Z" });
  await phone.open(`/order/${number}`);
  await phone.press(/^The shop is closed/);
  await expect(phone.text("Sorry, this is not on you.")).toBeVisible();
  await phone.see("5.33");
  await phone.pick(/^Ship it to me, free/);
  await phone.press("Send");
  await expect(phone.text("Free, Blue Door pays it")).toBeVisible();
});

test("a guest opens the order from the email, and finds it again with a code", async ({ phone, given }) => {
  const { number } = await given.order({ ...pickup, email: "guest@example.com", name: "Lee Park" });
  const mail = await given.mail("guest@example.com", "receipt");
  const token = /\/receipt\/([\w-]+)/.exec(mail.text)?.[1] ?? "";
  expect(token).not.toBe("");
  await phone.open(`/open-receipt?token=${token}`);
  await expect(phone.text("In the next roast")).toBeVisible();
  expect(phone.page.url()).toContain(number);

  await phone.open("/open-receipt?token=not-a-link-of-ours");
  await expect(phone.title("This link is old")).toBeVisible();
  await phone.see("10.9");
  await phone.press("Find my order");
  await expect(phone.title("Find your order")).toBeVisible();
  await phone.type("Email", "guest@example.com");
  await phone.see("8.37");
  await phone.press("Email me a code");
  await expect(phone.title("Enter the code")).toBeVisible();
  await phone.page.getByLabel("Code").fill(codeIn(await given.mail("guest@example.com", "sign_in_code")));
  await expect(phone.title("What should the roaster call out?")).toBeVisible();
  await phone.type("Name", "Lee Park");
  await phone.press("Done");
  await expect(phone.title("Orders")).toBeVisible();
  await expect(phone.button(/Guji Hambela/)).toBeVisible();
});
