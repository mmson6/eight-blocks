import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { addToBag, fillAddress, fillCard, GUJI, MARCALA, PINK, payButton } from "../src/shopping";
import { expect, test } from "../src/test";

// Situations 1 to 5 of docs/FLOWS.md: a visitor finds a coffee, puts it into the bag, pays, and gets the receipt.

test("a guest buys from two roasters with one payment", { tag: ["@s1", "@s8"] }, async ({
  page,
  see,
  given,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fresh coffee from Chicagoland roasters.");
  await see("1.27");

  await page.getByRole("link", { name: "See all coffee" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Coffee in Chicagoland" })).toBeVisible();
  await see("1.3");

  await page.getByRole("link", { name: /^Ethiopia Guji Hambela/ }).click();
  await expect(page.getByText("Roasts Tuesday, April 20")).toBeVisible();
  await see("1.13");
  await page.getByRole("button", { name: "Add to bag, $22.00" }).click();
  await expect(page.getByRole("heading", { name: "Your bag" })).toBeVisible();

  await addToBag(page, PINK, { grind: "Drip", quantity: 2 });
  const cedar = page.getByRole("group", { name: "How to get the coffee from Cedar & Sons Coffee" });
  await cedar.getByRole("button", { name: "Ship" }).click();
  await expect(page.getByText("Arrives Mon, Apr 19 to Tue, Apr 20")).toBeVisible();
  await expect(page.getByText("$8.00 more and Cedar & Sons ships it free.")).toBeVisible();
  await expect(page.getByText("Order by 6:00 pm today to make this roast.")).toBeVisible();
  // 22.00 + 42.00 − 3.00 − 3.00 + 5.50
  await expect(page.getByText("$63.50")).toBeVisible();
  await see("2.1");

  await page.getByRole("link", { name: "Check out" }).click();
  await expect(page.getByRole("heading", { name: "Check out" })).toBeVisible();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillAddress(page);
  await fillCard(page);
  await see("2.3");
  await expect(payButton(page)).toHaveText("Pay $64.46");
  await payButton(page).click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thanks, Dana. It is in the next roast.");
  await expect(page.getByText("The receipt went to dana@example.com.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Roasts Friday, tomorrow/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Roasts Tuesday/ })).toBeVisible();
  await see("2.7");

  const receipt = await given.mail("dana@example.com", "receipt");
  expect(receipt.subject).toContain("Your coffee is in the next roast");
  expect(receipt.text).toContain("$64.46");

  // The bag is empty again.
  await page.goto("/bag");
  await expect(page.getByRole("heading", { name: "Your bag is empty" })).toBeVisible();
  await see("2.2");
  expect((await given.mails("dana@example.com")).filter((m) => m.template === "receipt")).toHaveLength(1);
});

test("a declined card costs nothing and loses nothing", { tag: "@s13" }, async ({ page, see }) => {
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page, "4000000000000002");
  await payButton(page).click();
  await expect(page.getByText("The payment did not go through")).toBeVisible();
  await expect(page.getByText("You have not been charged. Your bag is still here.")).toBeVisible();
  await see("2.4");
  // What was typed is still there, and another card works.
  await expect(page.getByLabel("Email")).toHaveValue("dana@example.com");
  await fillCard(page);
  await payButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("the bank asks first", { tag: "@s13" }, async ({ page, see }) => {
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page, "4000002500003155");
  await payButton(page).click();
  await expect(page.getByRole("dialog", { name: "One more step" })).toBeVisible();
  await see("2.11");
  await page.getByRole("button", { name: "Continue to my bank" }).click();
  await page
    .getByRole("dialog", { name: "Your bank" })
    .getByRole("button", { name: "Yes, it is me" })
    .click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("a slow payment is checked until it is there", {
  annotation: only("A payment that the bank confirms later still becomes an order."),
  tag: "@s13",
}, async ({ page, see, given }) => {
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page, "4000000000000077");
  await payButton(page).click();
  await expect(page.getByRole("heading", { name: "We are checking your payment" })).toBeVisible();
  await see("2.12");
  await given.ask("bank", { payment: "pi_1", how: "paid" });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("the line breaks while the card is charged: nobody pays twice, and the order is there", {
  annotation: only("Pressing “Pay” again after a break charges once."),
  tag: "@s13",
}, async ({ page, given }) => {
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page);
  await given.ask("silent", { who: "their_answer", on: true });
  await payButton(page).click();
  await expect(page.getByRole("heading", { name: "We are checking your payment" })).toBeVisible();
  await expect(page.getByText("Please do not pay again.")).toBeVisible();
  await given.ask("silent", { who: "their_answer", on: false });
  await given.ask("clock", { minutes: 3 });
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("the line breaks, and nothing was charged: the page says so, and the bag is still there", {
  tag: "@s13",
}, async ({ page, given, see }) => {
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page, "4000000000009995");
  await given.ask("silent", { who: "their_answer", on: true });
  await payButton(page).click();
  await expect(page.getByRole("heading", { name: "We are checking your payment" })).toBeVisible();
  await given.ask("silent", { who: "their_answer", on: false });
  await given.ask("clock", { minutes: 3 });
  await expect(page.getByRole("heading", { name: "The payment did not go through" })).toBeVisible();
  await expect(page.getByText("You have not been charged. Your bag is still here.")).toBeVisible();
  await see("2.12");
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page.getByLabel("Name for pickup")).toBeVisible();
  // Somebody else has closed the page by now, and reads it in a letter.
  await given.ask("clock", { minutes: 11 });
  await openLink(page, await given.mail("dana@example.com", "not_paid"), "Back to your bag");
  await expect(page.getByText(GUJI.name).first()).toBeVisible();
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page);
  await payButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("signed out on the phone while the checkout is open: nothing is charged, and the page says why", {
  annotation: only("Nobody is charged by somebody who has signed out elsewhere."),
  tag: "@s4",
}, async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: "dana@example.com", name: "Dana Kim" });
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await expect(page.getByLabel("Name for pickup")).toHaveValue("Dana Kim");
  await fillCard(page);
  await page.context().clearCookies({ name: /session/ });
  await payButton(page).click();
  await expect(page.getByText("You are signed out, and nothing was charged.")).toBeVisible();
  await page.reload();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page);
  await payButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("two dates at one roaster: one trip or two", { tag: "@s9" }, async ({ page, see }) => {
  await addToBag(page, MARCALA);
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Rather come twice?" }).click();
  await expect(page.getByRole("heading", { name: "One trip or two?" })).toBeVisible();
  await see("2.8");
  await page.getByRole("radio", { name: /Two trips/ }).check();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Pick up today until 3:00 pm")).toBeVisible();
  await expect(page.getByText("Pick up from Wed, Apr 21, 10:00 am")).toBeVisible();
});

test("USPS asks about the apartment, and about another state", { tag: "@s12" }, async ({ page, see }) => {
  await addToBag(page, PINK);
  await page.getByRole("button", { name: "Ship" }).click();
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name").fill("Dana Kim");
  await fillAddress(page, { street: "2718 W Palmer St" });
  await fillCard(page);
  await payButton(page).click();
  await expect(page.getByText("Is the apartment missing?")).toBeVisible();
  await see("2.10");

  await fillAddress(page, { street: "100 Main St", city: "Gary", state: "IN", zip: "46402" });
  await payButton(page).click();
  await expect(page.getByText("We do not ship to Indiana yet")).toBeVisible();
  await see("11.7");
  await page.getByRole("button", { name: "Pick up instead" }).click();
  await expect(page.getByLabel("Street address")).toBeHidden();
  await payButton(page).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("a mistyped email is corrected, and the first link stops", {
  annotation: only("The link that went to a stranger opens nothing anymore."),
}, async ({ page, see, given }) => {
  await addToBag(page, GUJI);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dnaa@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page);
  await payButton(page).click();
  const first = await given.mail("dnaa@example.com", "receipt");
  await page.getByRole("button", { name: "Not right? Correct it" }).click();
  await page.getByRole("dialog").getByLabel("Email").fill("dana@example.com");
  await page.getByRole("button", { name: "Send it there" }).click();
  await expect(page.getByText("The receipt went to dana@example.com.")).toBeVisible();
  await see("2.7");
  await given.mail("dana@example.com", "receipt");
  const old = /https?:\/\/\S+\/receipt\/[\w-]+/.exec(first.text)?.[0];
  expect(old).toBeTruthy();
  await page.goto(String(old));
  await expect(page).toHaveURL(/old=1/);
});

test("orders close while somebody checks out", { tag: "@s13" }, async ({ page, given, see }) => {
  await addToBag(page, PINK);
  await page.getByRole("link", { name: "Check out" }).click();
  await page.getByLabel("Email").fill("dana@example.com");
  await page.getByLabel("Name for pickup").fill("Dana Kim");
  await fillCard(page);
  // Friday's roast closes on Thursday at six.
  await given.clock({ to: "2027-04-15T23:05:00Z" });
  await payButton(page).click();
  await expect(page.getByText("Cedar & Sons stopped taking orders for Friday")).toBeVisible();
  await expect(page.getByText(/Fri, Apr 23/).first()).toBeVisible();
  await see("2.6");
  await page.getByRole("button", { name: "Keep it" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Thanks, Dana.");
});

test("a bag that waited says what is different", { tag: "@s11" }, async ({ page, given, see }) => {
  await addToBag(page, MARCALA);
  await addToBag(page, GUJI);
  // The orders for Tuesday are closed, and somebody else took the last ready bags.
  await given.order({
    email: "early@example.com",
    lines: [{ coffee: "blue-door/honduras-marcala", quantity: 4 }],
  });
  await given.clock({ to: "2027-04-20T15:00:00Z" });
  await page.goto("/bag");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Two things changed");
  await see("2.9");
  await page.getByRole("button", { name: /^Keep/ }).first().click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your bag");
});

test("what cannot be bought anymore has a way on", {
  annotation: only("Three reasons why a coffee cannot be bought, each with its way on."),
  tag: "@s11",
}, async ({ page, given }) => {
  await addToBag(page, GUJI, { size: "2 lb" });
  await given.ask("change", {
    table: "product_variant",
    where: { size_label: "2 lb" },
    set: { available: false },
  });
  await page.goto("/bag");
  await expect(page.getByText("The 2 lb bag is gone. There is 12 oz for $22.00")).toBeVisible();
  await page.getByRole("button", { name: "Take 12 oz" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your bag");

  await given.ask("pause", { shop: "blue-door", until: "2027-06-03", why: "They are away for Memorial Day" });
  await page.goto("/bag");
  await expect(page.getByText("Blue Door takes orders again on Thu, Jun 3")).toBeVisible();
  await page.getByRole("link", { name: "Tell me when" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Guji");
  await expect(page.getByRole("button", { name: /^Tell me/ })).toBeVisible();

  await given.ask("change", {
    table: "product",
    where: { slug: "ethiopia-guji-hambela" },
    set: { status: "archived" },
  });
  await page.goto("/bag");
  await expect(page.getByText("Blue Door took it off the menu")).toBeVisible();
  await page.getByRole("link", { name: "See what comes closest" }).click();
  await expect(page.getByText(/what comes closest/)).toBeVisible();
});
