import { fillAddress, fillCard } from "../src/shopping";
import { DANA, expect, type Page, test } from "../src/test";

// Situations 6 to 28 of docs/FLOWS.md: what happens to an order after it is paid, on the pages of the customer.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const pickup = { lines: [{ coffee: GUJI }] };
const box = { lines: [{ coffee: PINK, quantity: 2, grind: "drip" }], ship: ["cedar-and-sons"] };

const title = (page: Page) => page.getByRole("heading", { level: 1 });

test.beforeEach(async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
});

test("the first page of orders, before and after the first one", { tag: "@s35" }, async ({
  page,
  given,
  see,
}) => {
  await page.goto("/orders");
  await expect(title(page)).toHaveText("No orders yet");
  await see("3.8");

  await given.order({ lines: [...pickup.lines, ...box.lines], ship: box.ship });
  await page.reload();
  await expect(title(page)).toHaveText("Your orders");
  await expect(page.getByText("Colombia Pink Bourbon, 2 bags")).toBeVisible();
  await see("3.7");
  await page.getByRole("link", { name: /^View EB-1001-A/ }).click();
  await expect(title(page)).toHaveText("Roasts Tuesday, April 20");
  await expect(page.getByText("Part of one payment of $64.46 on Visa ending")).toBeVisible();
  await see("3.1");
  await page.getByRole("link", { name: "Receipt" }).click();
  await expect(title(page)).toHaveText("Receipt");
  await expect(page.getByText("Paid $64.46")).toBeVisible();
  await see("3.5");
  await page.getByRole("button", { name: "Email it again" }).click();
  await expect(page.getByText("It is on its way.")).toBeVisible();
  await expect
    .poll(async () => (await given.mails(DANA)).filter((m) => m.template === "receipt").length)
    .toBe(2);
});

test("an order is changed, and then cancelled in time", { tag: "@s16" }, async ({
  page,
  given,
  see,
  seeMail,
}) => {
  const { number } = await given.order(pickup);
  await page.goto(`/orders/${number}`);
  await page.getByRole("link", { name: "Change this order" }).click();
  await expect(title(page)).toHaveText("Change your order");
  await see("3.18");
  await page.getByLabel("Grind").selectOption("drip");
  await page.getByLabel("Name for pickup").fill("Min Kim");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(title(page)).toHaveText("Roasts Tuesday, April 20");
  await expect(page.getByText("12 oz, drip")).toBeVisible();
  expect((await seeMail("5.45", DANA, "order_changed")).text).toContain("Min Kim");

  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByRole("dialog", { name: "Cancel this order?" })).toBeVisible();
  await see("3.9");
  await page.getByRole("button", { name: "Cancel and refund $19.33" }).click();
  await expect(title(page)).toHaveText("$19.33 is on its way back");
  await expect(page.getByText("You cancelled")).toBeVisible();
  await expect(page.getByText("By Sun, Apr 25. Your bank decides the day")).toBeVisible();
  await see("3.22");
  expect((await seeMail("5.16", DANA, "order_cancelled")).text).toContain("$19.33");
});

test("too late to cancel, so it is shipped after all", { tag: "@s17" }, async ({ page, given, see }) => {
  const { number } = await given.order(pickup);
  await given.until(number, "roasted");
  await page.goto(`/orders/${number}?cancel=1`);
  await expect(title(page)).toHaveText("Ready tomorrow, April 21");
  await expect(page.getByText("Roasted this morning")).toBeVisible();
  await see("3.40");

  // The button is gone. Somebody who has the old page open still gets an answer.
  await given.clock({ to: "2027-04-19T22:59:00Z" });
  await page.goto("/orders");
  await given.clock({ to: "2027-04-20T16:00:00Z" });
  await page.goto(`/orders/${number}`);
  await page.getByRole("link", { name: "Ship it instead, $5.50" }).click();
  await expect(title(page)).toHaveText("Where should we send it?");
  await expect(page.getByText("Blue Door ships it tomorrow.")).toBeVisible();
  await fillAddress(page);
  await fillCard(page);
  await see("3.39");
  await page.getByRole("button", { name: "Pay $5.50 and ship" }).click();
  await expect(page.getByText("2718 W Palmer St, Apt 2, Chicago 60647")).toBeVisible();
  const mail = await given.mail(DANA, "order_changed");
  expect(mail.subject).toBe("Your Blue Door order comes by mail");
  expect(mail.text).toContain("$5.50");
});

test("the roast has begun while the page was open", { tag: "@s17" }, async ({ page, given, see }) => {
  const { number } = await given.order(pickup);
  await page.goto(`/orders/${number}`);
  await given.clock({ to: "2027-04-19T23:01:00Z" });
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Cancel and refund $19.33" }).click();
  await expect(page.getByRole("dialog", { name: "The roast is already planned" })).toBeVisible();
  await expect(page.getByText("Orders closed Mon, Apr 19, 6:00 pm.")).toBeVisible();
  await see("3.10");
  await page.getByRole("link", { name: "A friend will pick it up" }).click();
  await expect(title(page)).toHaveText("Dana Kim");
});

test("ready, the code, a friend, and picked up", { tag: ["@s20", "@s21"] }, async ({
  page,
  given,
  see,
  seeMail,
}) => {
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await seeMail("5.3", DANA, "just_roasted");
  expect((await seeMail("5.4", DANA, "ready")).subject).toContain("ready");
  await given.clock({ to: "2027-04-21T15:00:00Z" });
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Come by until 3:00 pm today");
  await expect(page.getByText("At the counter, say your name: Dana Kim.")).toBeVisible();
  await see("3.2");
  // The same as a card for the wallet of the phone (App 5.10), for people who never install our app.
  const name =
    { computer: "Google", android: "Google", iphone: "Apple" }[test.info().project.name] ?? "Google";
  const wallet = page.getByRole(name === "Apple" ? "link" : "button", { name: `Add to ${name} Wallet` });
  await expect(wallet).toBeVisible();
  // Both are there for every browser. A page shows the button that fits the phone.
  const file = await page.request.get(`/orders/${number}/wallet`);
  expect(file.headers()["content-type"]).toBe("application/vnd.apple.pkpass");
  expect(JSON.parse(await file.text()).card).toMatchObject({
    about: "Pick up at Blue Door",
    when: { says: "Ready" },
  });
  const forGoogle = await page.request.post(`/v1/shop/orders/${number}/google-pass`);
  expect((await forGoogle.json()).opens).toContain("https://pay.google.com/gp/v/save/");
  if (name === "Apple") {
    await expect(wallet).toHaveAttribute("href", `/orders/${number}/wallet`);
  } else {
    // The test answers in Google's place. A page that nobody answers fails a moment later, and can cut off the next one.
    await page.route("https://pay.google.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<title>Google Wallet</title>" }),
    );
    await wallet.click();
    await page.waitForURL("https://pay.google.com/gp/v/save/pretend.**");
    await page.goto(`/orders/${number}`);
  }

  await page.getByRole("link", { name: "Show my code" }).click();
  await expect(title(page)).toHaveText("Dana Kim");
  await expect(page.getByText("Pickup code", { exact: true })).toBeVisible();
  await see("3.6");
  await page.getByRole("link", { name: "A friend picks it up" }).click();
  await page.getByLabel("Their email").fill("min@example.com");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByText("We sent the way there and the code to min@example.com.")).toBeVisible();
  const friend = await seeMail("5.37", "min@example.com", "friend_picks_up");
  expect(friend.text).toContain("2451 N Milwaukee Ave");
  expect(friend.text).not.toContain("$");

  await given.clock({ to: "2027-04-21T15:42:00Z" });
  await given.ask("handOver", { number });
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("You picked it up at 10:42 am");
  await see("3.41");
  await seeMail("5.5", DANA, "picked_up");

  // The same coffee once more, with one tap.
  await page.getByRole("button", { name: "Buy again" }).click();
  await expect(page.getByRole("heading", { name: "Your bag" })).toBeVisible();
  await expect(page.getByText("Ethiopia Guji Hambela").first()).toBeVisible();

  await given.clock({ days: 7 });
  await page.goto(`/orders/${number}`);
  await page.getByRole("link", { name: "Answer" }).click();
  await expect(title(page)).toHaveText("Would you buy this again?");
  await see("3.14");
  await page.getByRole("button", { name: "Not really" }).click();
  await expect(title(page)).toHaveText("What was off?");
  await page.getByRole("button", { name: "Too light" }).click();
  await see("3.38");
  await page.getByRole("button", { name: "Send" }).click();
  // Whoever has an account sees it among what they have tried.
  await expect(page).toHaveURL("/account/notes");
  await page.goto(`/orders/${number}`);
  await expect(page.getByRole("link", { name: "Answer" })).toHaveCount(0);
});

test("nobody presses “Ready”, and the page says so", { tag: ["@s19", "@s67"] }, async ({
  page,
  given,
  see,
}) => {
  const { number } = await given.order(pickup);
  await given.until(number, "roasted");
  await given.clock({ to: "2027-04-21T15:30:00Z" });
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("It is not ready yet");
  await expect(page.getByText("Blue Door planned it for today, 10:00 am.")).toBeVisible();
  await expect(page.getByText(/you choose: wait, or all your money back/)).toBeVisible();
  await see("3.43");

  await given.clock({ to: "2027-04-22T15:30:00Z" });
  await page.reload();
  await expect(page.getByRole("button", { name: "I wait for it" })).toBeVisible();
  await see("3.43");
  await page.getByRole("button", { name: "All my money back, $19.33" }).click();
  await expect(title(page)).toHaveText("$19.33 is on its way back");
  expect((await given.mail(DANA, "refund")).text).toContain("$19.33");
});

test("nobody came for it", { tag: ["@s22", "@s68"] }, async ({ page, given, see, seeMail }) => {
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await given.clock({ to: "2027-04-26T15:00:00Z" });
  await seeMail("5.6", DANA, "still_waiting");
  await given.clock({ to: "2027-04-28T15:00:00Z" });
  await seeMail("5.36", DANA, "last_day");
  await given.clock({ to: "2027-04-28T21:00:00Z" });
  await given.clock({ to: "2027-04-29T15:00:00Z" });
  await seeMail("5.78", "ana@bluedoorroasters.example", "nobody_came");
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("It is still yours until May 5");
  await expect(page.getByRole("link", { name: "Ship it to me, $5.50" })).toBeVisible();
  await see("3.42");
  await given.clock({ days: 8 });
  await page.reload();
  await expect(title(page)).toHaveText("The bag is gone");
});

test("in a box: on its way, and delivered", { tag: "@s23" }, async ({ page, given, see, seeMail }) => {
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Arrives Monday, April 19");
  await expect(page.getByText("Left Chicago on Fri, Apr 16")).toBeVisible();
  await expect(page.getByRole("link", { name: "Track with USPS" })).toHaveAttribute(
    "href",
    /tools\.usps\.com/,
  );
  await see("3.3");
  await seeMail("5.7", DANA, "shipped");

  await given.ask("box", { number, what: "delivered", note: "Left at the front door" });
  await page.reload();
  await expect(title(page)).toHaveText(/^Delivered (today|Friday)/);
  await expect(page.getByText("Left at the front door.")).toBeVisible();
  await see("3.4");
  await seeMail("5.46", DANA, "delivered");
});

test("the roast moves, and saying nothing is a yes", { tag: "@s18" }, async ({
  page,
  given,
  see,
  seeMail,
}) => {
  const { number } = await given.order(pickup);
  await given.ask("moveRoast", { shop: "blue-door", on: "2027-04-20", to: "2027-04-22", reason: "repair" });
  expect((await seeMail("5.38", DANA, "roast_moved")).text).toContain("Their roaster is being repaired.");
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Now roasts Thursday, April 22");
  await expect(page.getByText("You do not have to do anything.")).toBeVisible();
  await see("3.19");
  await page.getByRole("button", { name: "That works" }).click();
  await expect(title(page)).toHaveText("Roasts Thursday, April 22");
});

test("the roast moves, and they take the money", async ({ page, given }) => {
  const { number } = await given.order(pickup);
  await given.ask("moveRoast", { shop: "blue-door", on: "2027-04-20", to: "2027-04-22", reason: "repair" });
  // The button of the email opens the question. Nothing happens before they press here.
  await page.goto(`/orders/${number}?answer=refund`);
  await expect(page.getByRole("dialog", { name: "Take your money back?" })).toBeVisible();
  await page.getByRole("dialog").getByRole("button", { name: "Refund $19.33" }).click();
  await expect(title(page)).toHaveText("$19.33 is on its way back");
});

test("the roaster cannot make it", { tag: "@s18" }, async ({ page, given, see, seeMail }) => {
  const { number } = await given.order(pickup);
  await given.ask("cannotMake", { number, reason: "green_late" });
  await seeMail("5.17", DANA, "cannot_make");
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Your Ethiopia Guji Hambela will miss Tuesday’s roast");
  await expect(page.getByText("The $1.00 difference is on us.")).toBeVisible();
  await see("3.15");
  await page.getByRole("radio", { name: /^Wait for the next roast/ }).check();
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(title(page)).toHaveText("Roasts Tuesday, April 27");
});

test("the box comes back, and goes out again", { tag: "@s24" }, async ({ page, given, see, seeMail }) => {
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "returning", note: "The address is not complete" });
  await seeMail("5.48", DANA, "box_back");
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Your box is going back");
  await expect(page.getByText("USPS says: The address is not complete.")).toBeVisible();
  await see("3.20");
  await page.getByRole("radio", { name: /^Fix the address and send it again, \$5\.50/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(title(page)).toHaveText("Where should we send it?");
  await page.getByLabel("Street address").fill("1500 N Wells St, Apt 4");
  await page.getByLabel("ZIP").fill("60610");
  await fillCard(page);
  await page.getByRole("button", { name: "Pay $5.50 and ship" }).click();
  await expect(page.getByText("Cedar & Sons sends it out again the day it is there.")).toBeVisible();
  await given.ask("box", { number, what: "returned" });
  await page.reload();
  await expect(page.getByText("1500 N Wells St")).toBeVisible();
});

test("the box came back by mistake: the address was right", async ({ page, given }) => {
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "returning", note: "The address is not complete" });
  await page.goto(`/orders/${number}`);
  await page.getByRole("radio", { name: /^The address was right/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("The address was right, so this was USPS and not you.")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Send it again, free/ })).toBeChecked();
  await page.getByRole("radio", { name: /^\$45\.13 back/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(title(page)).toHaveText("$45.13 is on its way back");
});

test("the box comes back to a roaster without a counter: again, or the money for the coffee", async ({
  page,
  given,
}) => {
  await given.ask("onlySends", { shop: "cedar-and-sons" });
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "returning", note: "The address is not complete" });
  await page.goto(`/orders/${number}`);
  await expect(page.getByText("No answer until two days after it is back?")).toBeVisible();
  await expect(page.getByRole("radio", { name: /^Pick it up/ })).toHaveCount(0);
  await page.getByRole("radio", { name: /back For the coffee, without the postage/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(title(page)).toHaveText(/^\$\d+\.\d\d is on its way back$/);
  const mail = await given.mail(DANA, "refund");
  expect(mail.text).toContain("The postage is used up.");
});

test("the roaster is late with a box: no page names a day that is over, and nobody blames the mail", async ({
  page,
  given,
}) => {
  const { number } = await given.order(box);
  await given.until(number, "roasted");
  // It should have left on Friday, and it is Monday.
  await given.clock({ to: "2027-04-19T17:00:00Z" });
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("It has not left yet");
  await expect(page.getByText(/should have given it to the mail by now/)).toBeVisible();
  await expect(page.getByText(/Apr(il)? (19|20)/)).toHaveCount(0);
  await page.goto("/orders");
  await expect(page.getByText(/Arrives/)).toHaveCount(0);

  await given.until(number, "shipped");
  const mail = await given.mail(DANA, "shipped");
  expect(mail.text).toContain("Arrives Thu, Apr 22.");
  expect(mail.text).toContain("That was later than planned: we had said Tue, Apr 20. Sorry!");
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Now it arrives Thursday, April 22");
  await expect(
    page.getByText(/^Cedar & Sons gave it to the mail later than planned. We had said Tuesday\./),
  ).toBeVisible();
});

test("the box is three days late", { tag: "@s24" }, async ({ page, given, see, seeMail }) => {
  const { number } = await given.order(box);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "late", expectedOn: "2027-04-21" });
  await seeMail("5.47", DANA, "box_late");
  await page.goto(`/orders/${number}`);
  await expect(title(page)).toHaveText("Now it arrives Wednesday, April 21");
  await expect(page.getByText("One day late")).toBeVisible();
  await given.clock({ to: "2027-04-23T15:00:00Z" });
  await page.reload();
  await expect(title(page)).toHaveText("Your box is three days late");
  await see("3.37");
  await page.getByRole("radio", { name: /^Two new bags/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Two new bags are on their way")).toBeVisible();
  await page.getByRole("link", { name: /^EB-1001-B, roasts/ }).click();
  await expect(page.getByText("These are your new bags")).toBeVisible();
  await expect(page.getByText("Nothing to pay. It comes for an order that went wrong.")).toBeVisible();
});

test("a guest finds the order by email", { tag: "@s39" }, async ({ page, given, see, seeMail }) => {
  await given.order({ ...pickup, email: "guest@example.com", name: "Lee Park" });
  await page.context().clearCookies();
  await page.goto("/orders/find?old=1");
  await expect(title(page)).toHaveText("This link has run out");
  await see("3.28");
  await page.getByRole("button", { name: "Email me a new link" }).click();
  await expect(title(page)).toHaveText("Find your order");
  await see("3.17");
  await page.getByRole("textbox", { name: "Email" }).fill("guest@example.com");
  await page.getByRole("button", { name: "Email me a link" }).click();
  await expect(title(page)).toHaveText("Check your email");
  await see("3.27");
  const mail = await seeMail("5.30", "guest@example.com", "find_order");
  const link = /https?:\/\/[^\s"]+\/receipt\/[^\s"]+/.exec(mail.html)?.[0] ?? "";
  await page.goto(new URL(link.replaceAll("&amp;", "&")).pathname);
  await expect(title(page)).toHaveText("Roasts Tuesday, April 20");
  await expect(page.getByText("Your order", { exact: true }).first()).toBeAttached();
});
