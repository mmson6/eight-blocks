import { only } from "../src/lists";
import { passkeyDevice, workAsUs } from "../src/ours";
import { GUJI, open, PINK, press, title } from "../src/shop";
import { DANA, expect, type Given, type Page, test } from "../src/test";

// Our own pages: who gets in, the day, a payment, a customer, and what people write (Web group 10).
// It is Thursday, April 15, 2027, 9:12 in the morning.

const both = {
  name: "Dana Kim",
  lines: [{ coffee: GUJI }, { coffee: PINK, quantity: 2 }],
  ship: ["cedar-and-sons"],
};
const payment = (number: string) => number.split("-").slice(0, 2).join("-");

async function codeFor(given: Given, email: string): Promise<string> {
  const mail = await given.mail(email, "sign_in_code");
  return /\b(\d{3}) ?(\d{3})\b/.exec(mail.text)?.slice(1).join("") ?? "";
}
async function byCode(page: Page, given: Given, email: string): Promise<void> {
  await page.getByLabel("Work email").fill(email);
  await press(page, "Email me a code");
  await expect(title(page)).toHaveText("Check your email");
  // The sixth number sends it.
  await page.getByLabel("Code").fill(await codeFor(given, email));
}

test("one of us signs in with a code and a passkey, and nobody else gets in", { tag: "@s93" }, async ({
  page,
  given,
  see,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium lends a test a device for passkeys");
  await passkeyDevice(page);
  await page.goto("/admin/orders");
  // Without an account there is nothing here, not even a door.
  await expect(title(page)).toHaveText("There is no page here.");

  await page.goto("/admin/signin");
  await expect(title(page)).toHaveText("Admin");
  await see("10.18");
  await byCode(page, given, DANA);
  await expect(title(page)).toHaveText("Not on the staff list");
  await press(page, "Use another address");

  await given.ask("hired", { email: "nora@eightblocks.example", name: "Nora Weiss" });
  await byCode(page, given, "nora@eightblocks.example");
  await expect(title(page)).toHaveText("Make your passkey");
  await see("10.18");
  await press(page, "Make a passkey");
  await expect(title(page)).toHaveText("Thursday, April 15");

  // Half a day later they show it again, and come back to the page they wanted.
  await given.clock({ minutes: 12 * 60 + 1 });
  await page.goto("/admin/customers");
  await expect(title(page)).toHaveText("Hello, Nora");
  await see("10.18");
  await press(page, "Show my passkey");
  await expect(title(page)).toHaveText("Customers");
  expect(new URL(page.url()).pathname).toBe("/admin/customers");
});

test("the day, what waits for us, and the menu", {
  annotation: only("What waits for us stands on the first page and in the menu with the same number."),
  tag: "@s93",
}, async ({ page, given, stand, see, small }) => {
  await given.order(both);
  const { number } = await given.order({
    email: "rae@example.com",
    name: "Rae Lind",
    lines: [{ coffee: PINK, quantity: 2 }],
  });
  await given.until(number, "handed_over");
  await given.ask("report", { number, kind: "missing_bag", wants: "refund", bags: 2 });
  await workAsUs(page, given, stand.url);
  await expect(page.getByText("A bag was missing")).toBeVisible();
  await expect(page.getByText(`Order ${number}, $39.63, waiting`)).toBeVisible();
  await expect(page.getByText("across 2 roasteries")).toBeVisible();
  await see("10.1");
  if (small) {
    await open(page, "Menu");
    await expect(title(page)).toHaveText("Menu");
    await see("10.19");
    await expect(page.getByRole("main").getByRole("link", { name: "Problems 1" })).toBeVisible();
    await page.getByRole("main").getByRole("link", { name: "Orders" }).click();
  } else {
    await expect(page.getByRole("link", { name: "Problems 1" })).toBeVisible();
    await open(page, "Orders");
  }
  await expect(title(page)).toHaveText("Orders");
});

test("a refund finds no card, and one of us pays it another way", { tag: ["@s16", "@s98"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order({
    email: DANA,
    name: "Dana Kim",
    lines: [{ coffee: GUJI }],
    card: "4000000000005126",
  });
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}`);
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Cancel and refund $19.33" }).click();
  // The bank says no before the page is open, or a moment later.
  await expect(title(page)).toHaveText(/^\$19\.33 is on its way back$|^This order was cancelled$/);
  expect((await given.mail(DANA, "refund")).subject).toBe("Your $19.33 did not reach the card");
  await page.reload();
  await expect(page.getByText("is still yours", { exact: false })).toBeVisible();

  await workAsUs(page, given, stand.url, "", "jamie");
  await expect(page.getByText(`$19.33 for ${number} came back to us`)).toBeVisible();
  await see("10.1");
  await page
    .locator("li, tr")
    .filter({ hasText: "came back to us" })
    .getByRole("link", { name: "Open" })
    .click();
  await expect(title(page)).toHaveText(number);
  await press(page, "It is paid");
  await expect(page.getByText("Write how you paid it.", { exact: false })).toBeVisible();
  await page.getByLabel("How you paid it").fill("Check 1042, mailed today");
  await press(page, "It is paid");
  await expect(
    page.getByText(/\$19\.33 paid another way, by jamie@.*: Check 1042, mailed today/),
  ).toBeVisible();
  await expect(page.getByLabel("How you paid it")).toBeHidden();
  await see("10.3");
  expect((await given.mail(DANA, "refund")).text).toContain("Check 1042, mailed today");

  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto(`/orders/${number}`);
  await expect(
    page.getByText("we paid $19.33 another way on Apr 15: Check 1042, mailed today."),
  ).toBeVisible();
  await see("3.22");
});

test("a payment is found, explained, and one part of it goes back by hand", { tag: "@s98" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const order = await given.order(both);
  await given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] });
  const number = payment(order.number);
  await workAsUs(page, given, stand.url, "/orders", "jamie");
  await expect(page.getByRole("link", { name: /^Open EB/ }).locator("visible=true")).toHaveCount(2);
  await see("10.2");
  await page.getByLabel("Search").fill("dana k");
  await expect(page.getByRole("link", { name: /^Open EB/ }).locator("visible=true")).toHaveCount(1);
  await expect(page).toHaveURL(/q=dana(\+|%20)k/);
  await page.getByLabel("Status").selectOption("Ready");
  await expect(page.getByText("Nothing found.")).toBeVisible();
  await page.getByLabel("Status").selectOption("Any status");
  await page
    .getByRole("link", { name: `Open ${number}, Dana Kim` })
    .locator("visible=true")
    .click();

  await expect(title(page)).toHaveText(number);
  await expect(
    page.getByText(/First order at Blue Door, brought by Eight Blocks, early partner plan, 20%/),
  ).toBeVisible();
  await expect(page.getByText("Paid $64.46 with Visa", { exact: false })).toBeVisible();
  await expect(page.getByText("Receipt sent")).toBeVisible();
  await see("10.3");

  await press(page, "Refund Blue Door");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Everything, $19.33")).toBeVisible();
  await expect(sheet.getByText("Commission we give back")).toBeVisible();
  await see("10.4");
  await sheet.getByLabel("Why").selectOption("Roastery’s mistake: wrong or missing item");
  await sheet.getByRole("button", { name: "Refund $19.33" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/\$19\.33 sent back, by jamie@/)).toBeVisible();
  await given.mail(DANA, "refund");

  // One bag of two at the other shop.
  await press(page, "Refund Cedar & Sons");
  await sheet.getByLabel("Part of it").check();
  await sheet.getByRole("button", { name: "One more" }).click();
  // Its mistake, and it gives its part back. Anything else is on us, and it keeps its money.
  await sheet.getByLabel("Why").selectOption("Roastery’s mistake: wrong or missing item");
  await expect(sheet.getByText("Commission we give back")).toBeVisible();
  await sheet.getByLabel("Why").selectOption("Something else");
  await expect(sheet.getByText("Commission we give back")).toBeHidden();
  await expect(sheet.getByText("We pay it")).toBeVisible();
  // $21.00, less half of the $3.00 that we had paid, and its tax.
  await sheet.getByRole("button", { name: "Refund $19.82" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/\$19\.82 sent back, by jamie@/)).toBeVisible();
});

test("one customer: what we know, a stop with a reason, and a letter", { tag: "@s93" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const person = await given.signedIn(page.context(), stand.url, { name: "Dana Kim" });
  await given.order({ ...both, email: person.email });
  await workAsUs(page, given, stand.url, "/customers");
  await page.getByLabel("Find a customer").fill(person.email);
  await page.getByRole("link", { name: /Dana Kim/ }).click();
  await expect(title(page)).toHaveText("Dana Kim");
  await expect(page.getByText("Us at Blue Door and Cedar & Sons")).toBeVisible();
  await see("10.20");

  await press(page, "Stop this account");
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Stop it" }).click();
  await expect(sheet.getByText("Say why, in one line.")).toBeVisible();
  await sheet.getByLabel("Why").fill("Orders and never comes");
  await see("10.20");
  await sheet.getByRole("button", { name: "Stop it" }).click();
  await expect(page.getByText("Stopped: no new orders from this email")).toBeVisible();
  await press(page, "Let them order again");
  await sheet.getByLabel("Why").fill("She called, it was her son");
  await sheet.getByRole("button", { name: "Let them order" }).click();
  await expect(page.getByText("Stopped: no new orders from this email")).toBeHidden();

  await press(page, "Write to Dana");
  await sheet.getByLabel("What Dana reads").fill("Hi Dana, all is well again. Mike");
  await sheet.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(/\/admin\/messages\/talk\//);
  await expect(
    page.getByLabel("What was written").getByText("Hi Dana, all is well again. Mike"),
  ).toBeVisible();
  expect((await given.mail(person.email, "our_answer")).text).toContain("all is well again");
});

test("what people write is answered from a ready answer, and a report about a page is settled", {
  tag: "@s93",
}, async ({ page, given, stand, see, small }) => {
  const person = await given.signedIn(page.context(), stand.url, { name: "Dana Kim" });
  await given.order({ email: person.email, lines: [{ coffee: GUJI }] });
  await page.goto("/help/talk");
  await page.getByRole("textbox").last().fill("Can I pick it up on Tuesday?");
  await press(page, "Send");
  await expect(page.getByText("Can I pick it up on Tuesday?")).toBeVisible();
  await given.clock({ minutes: 5 });
  await fetch(`${stand.api}/v1/shop/listings/halsted-street-coffee/reports`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "facts", body: "Our Sunday hours are wrong", email: "lee@example.com" }),
  });

  await workAsUs(page, given, stand.url, "/messages", "jamie");
  await expect(page.getByText("2 open. Goal: first answer in 4 working hours")).toBeVisible();
  if (small) await page.getByRole("link", { name: /Dana Kim/ }).click();
  await expect(page.getByText(/roasts Tue, Apr 20, ready Wed, Apr 21, 10:00 am/)).toBeVisible();
  await see("10.21");
  await page.getByLabel("Start from a ready answer").selectOption("Where is my order?");
  await expect(page.getByLabel("Your answer")).toHaveValue(
    /Hi Dana, thanks for asking\.\n\nEthiopia Guji Hambela from Blue Door is ready Wed, Apr 21, 10:00 am\./,
  );
  await press(page, "Send");
  await expect(page.getByText("1 open. Goal: first answer in 4 working hours")).toBeVisible();
  expect((await given.mail(person.email, "our_answer")).text).toContain("is ready Wed, Apr 21, 10:00 am");

  await page.goto("/admin/messages");
  if (small) await page.getByRole("link", { name: /Halsted Street Coffee/ }).click();
  await page.getByLabel("What you did").fill("Hours corrected");
  await page.getByLabel("Your answer").fill("Thank you. It is right now.");
  await press(page, "Settled");
  await expect(page.getByText("None open. Goal")).toBeVisible();
  expect((await given.mail("lee@example.com", "letter_answered")).text).toContain("It is right now.");
});

test("ready answers are written, changed and taken away", { tag: "@s96" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, "/messages/answers");
  await expect(title(page)).toHaveText("Answers, ready to send");
  await see("10.26");
  await press(page, "New answer");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("When somebody writes").fill("Do you sell gift cards?");
  await sheet.getByLabel("We answer").fill("Hi {name}, not yet, {soon}.");
  await press(page, "Save");
  await expect(sheet.getByText("We cannot fill in {soon}.", { exact: false })).toBeVisible();
  await sheet.getByLabel("We answer").fill("Hi {name}, not yet. We tell you when we do.");
  await see("10.26");
  await press(page, "Save");
  const line = page.getByRole("button", { name: "Edit: Do you sell gift cards?" }).locator("visible=true");
  await line.click();
  await sheet.getByLabel("When somebody writes").fill("Where is my order?");
  await press(page, "Save");
  await expect(sheet.getByText("There is an answer with this title already.")).toBeVisible();
  await press(page, "Delete it");
  await expect(sheet).toBeHidden();
  await expect(line).toBeHidden();
});

test("how it goes: eight weeks, five shares, and what to do about them", {
  annotation: only("Our numbers with real orders, and what they say while there are few."),
}, async ({ page, given, stand, small }) => {
  await given.order({ lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }] });
  await given.order({
    email: "ben@example.com",
    lines: [{ coffee: "cedar-and-sons/colombia-pink-bourbon" }],
  });
  // They stand in a whole week once the next one has begun.
  await given.clock({ to: "2027-04-19T14:00:00Z" });
  await workAsUs(page, given, stand.url, small ? "/menu" : "");
  await page.getByRole("link", { name: "How it goes" }).click();
  await expect(title(page)).toHaveText("How it goes");
  const chart = page.getByRole("figure").filter({ hasText: "Orders each week" });
  await expect(chart.getByText("With so few orders nobody can say whether it grows.")).toBeVisible();
  await expect(chart.getByText("Last week 2 people bought for the first time.")).toBeVisible();
  await chart.getByRole("button", { name: "Table" }).click();
  await expect(chart.getByRole("row", { name: /^Apr 12 to 18/ })).toContainText("2");
  const shares = page.getByRole("list", { name: "Five more to look at" });
  await expect(shares.getByRole("listitem")).toHaveCount(5);
  await expect(shares.getByText(/had 1 of 2 orders in 90 days/)).toBeVisible();
});
