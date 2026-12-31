import { linksOf, openLink } from "../src/letters";
import { countPrints, open, press, title, workAs } from "../src/shop";
import { fillAddress, fillCard } from "../src/shopping";
import { expect, type Given, type Page, test } from "../src/test";

// Coffee for an office or a café (Web 13.8 to 13.14; docs/WHOLESALE.md), as whoever orders for it sees it. Today is Thursday,
// April 15, 2027. Blue Door roasts the house coffee on Thursdays and brings it on Friday, Cedar & Sons ships tomorrow.

const SAM = "sam@fullertonstudio.example";
const ANA = "ana@bluedoorroasters.example";
const STUDIO = "/business/fullerton-studio";

/** Fullerton Studio as it is drawn, and Sam who orders for it. */
const asSam = async (page: Page, given: Given, url: string, path: string) => {
  await page.context().clearCookies();
  await given.signedIn(page.context(), url, { email: SAM });
  await page.goto(`${STUDIO}${path}`);
  await expect(title(page)).toBeVisible();
};
/** Words that stand on the page once for a phone and once for a computer. */
const shown = (page: Page, words: string) => page.getByText(words).filter({ visible: true }).first();
const more = (page: Page, coffee: string) =>
  page
    .getByRole("group", { name: new RegExp(`^How many: ${coffee}`) })
    .getByRole("button", { name: "One more" });

test("opens an account: typed first, signed in then, and one roaster says yes", { tag: "@s101" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("suppliers");
  await page.goto("/");
  await open(page, "For offices");
  await expect(title(page)).toHaveText("Open a business account");
  await expect(page.getByText("5 lb every 2 weeks")).toBeVisible();
  await expect(page.getByText("From $58 at three roasters near you.")).toBeVisible();

  await press(page, "Sign in and open the account");
  await expect(page.getByText("What is it called?")).toBeVisible();
  await page.getByLabel("Business name").fill("Fullerton Studio");
  await page.getByLabel("How many people drink coffee").fill("30");
  await expect(page.getByText("15 lb every 2 weeks")).toBeVisible();
  await fillAddress(page, { street: "2333 W Fullerton Ave" });
  await see("13.9");
  await press(page, "Sign in and open the account");

  // What was typed waits in this tab.
  await page.getByLabel("Email").fill(SAM);
  await press(page, "Email me a code");
  const code = (await given.mail(SAM, "sign_in_code")).subject.replace(/\D/g, "");
  await page.getByLabel("Code").fill(code);
  await expect(title(page)).toHaveText("Open a business account");
  await expect(page.getByLabel("Business name")).toHaveValue("Fullerton Studio");
  await expect(page.getByLabel("Street address")).toHaveValue("2333 W Fullerton Ave");
  await press(page, "Open the account");
  await expect(title(page)).toHaveText("Order");
  await expect(page.getByText("Your account is open")).toBeVisible();

  // The first order at a roaster asks for its yes.
  await more(page, "House Espresso").click();
  await expect(page.getByText("Blue Door delivers Fri, Apr 23.")).toBeVisible();
  await page.getByLabel(/^Tell Blue Door who you are/).fill("Thirty designers and one coffee machine.");
  await press(page, "Place order, $62.93");
  await expect(page.getByRole("status").filter({ hasText: "Your order is in" })).toBeVisible();
  await expect(page.getByRole("list", { name: "On its way" })).toContainText("Waits for their yes");
  const asked = await given.mail(ANA, "wholesale_asked");
  expect(asked.text).toContain("Thirty designers and one coffee machine.");

  await workAs(page, given, stand.url, "ana", "/wholesale");
  await open(page, "Approve Fullerton Studio");
  await press(page, "Approve, and roast it");
  await expect(page.getByRole("heading", { name: "What they take" })).toBeVisible();
  const said = await given.mail(SAM, "business_account");
  expect(said.subject).toContain("Blue Door");
  await asSam(page, given, stand.url, "/order");
  await expect(page.getByRole("list", { name: "On its way" })).toContainText("Arrives Fri, Apr 23");
});

test("one order at two roasters, changed, and called off", { tag: "@s102" }, async ({
  page,
  given,
  stand,
  see,
  small,
}) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/order");
  // Only what they usually buy stands there first.
  await expect(page.getByText("Peru San Ignacio")).toHaveCount(0);
  await press(page, "Everything");
  await page.getByRole("combobox", { name: "Roaster" }).selectOption({ label: "Cedar & Sons Coffee" });
  await more(page, "Peru San Ignacio").click();
  await press(page, "What we usually buy");
  await more(page, "House Espresso").click();
  await expect(page.getByText("10 lb, $124.85 with $1.85 of sales tax")).toBeVisible();
  await expect(
    page.getByText("Blue Door delivers Fri, Apr 23. Cedar & Sons ships Fri, Apr 16."),
  ).toBeVisible();
  await see("13.11");
  await press(page, "Add a note for the roaster");
  await page.getByLabel(/^A note for the roaster/).fill("The bell is broken, please call.");
  await press(page, "Place order, $124.85");
  const note = page.getByRole("status").filter({ hasText: "Your orders are in" });
  await expect(note.getByRole("link")).toHaveCount(2);
  const mail = await given.mail(SAM, "business_ordered");
  expect(mail.text).toContain("$124.85");
  await openLink(page, mail, "See the orders");
  await page
    .getByRole("list", { name: "On its way" })
    .getByRole("link", { name: /5 lb House Espresso Blue Door Roasters, B-/ })
    .first()
    .click();
  await see("13.20");
  await press(page, "Change the bags");
  await more(page, "House Espresso").click();
  await more(page, "Brazil Cerrado").click();
  await press(page, "Save");
  await expect(page.getByRole("list", { name: "What is in it" })).toContainText("5 lb × 2");
  await expect(page.getByText("$184.73")).toBeVisible();
  await press(page, "Call it off");
  await page.getByRole("dialog").getByRole("button", { name: "Call it off" }).click();
  await expect(page.getByText("It was called off")).toBeVisible();
  await expect(page.getByText("Nothing is owed.")).toBeVisible();

  // Orders for Cedar's roast close today at six, so later nothing can be changed there.
  if (small) return;
  await given.clock({ to: "2027-04-15T23:30:00Z" });
  await page.goto(`${STUDIO}/order`);
  await page.getByRole("link", { name: /5 lb Peru San Ignacio/ }).click();
  await expect(page.getByRole("heading", { name: "What is in it" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Change the bags" })).toHaveCount(0);
});

test("the answer gets lost, and the second press orders nothing twice", async ({ page, given, stand }) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/order");
  const before = (await given.mails(SAM)).filter((m) => m.template === "business_ordered").length;
  // The order arrives, and the way back breaks: a tunnel, an elevator.
  let lost = 0;
  await page.route("**/v1/wholesale/*/orders", async (route) => {
    if (route.request().method() !== "POST" || ++lost > 1) return route.continue();
    await route.fetch();
    await route.abort();
  });
  await press(page, "Same as last time");
  await press(page, "Place order, $62.93");
  await expect(page.getByText("We cannot reach our server.")).toBeVisible();
  await press(page, "Place order, $62.93");
  const note = page.getByRole("status").filter({ hasText: /is in|are in/ });
  await expect(note.getByRole("link")).toHaveCount(1);
  expect(lost).toBe(2);
  await given.mail(SAM, "business_ordered");
  const after = (await given.mails(SAM)).filter((m) => m.template === "business_ordered").length;
  expect(after - before).toBe(1);
});

test("the same as last time, and an invoice that is too late", async ({ page, given, stand }) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/order");
  await press(page, "Same as last time");
  await expect(page.getByRole("button", { name: "Place order, $62.93" })).toBeEnabled();

  await given.clock({ to: "2027-05-01T14:00:00Z" });
  await given.clock({ to: "2027-05-15T15:00:00Z" });
  await asSam(page, given, stand.url, "/order");
  await expect(page.getByText(/^Invoice W-\d+ is more than two weeks late$/)).toBeVisible();
  await expect(more(page, "House Espresso")).toBeDisabled();
  expect((await given.mail(SAM, "business_bill")).subject).toContain("late");
  await open(page, "Pay it");
  await expect(page.getByText("14 days late")).toBeVisible();
});

test("regular orders: skipped, paused, changed, a new one, and stopped", { tag: "@s103" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/regular");
  const card = page.getByRole("region", { name: "Every two weeks, on Thursday, Blue Door Roasters" });
  await expect(card).toContainText("Next: roasts Thu, Apr 22, arrives Fri, Apr 23");
  await expect(card).toContainText("Change until Wed, Apr 21, 6:00 pm");
  await see("13.12");
  await card.getByRole("button", { name: /^Skip next/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Skip it" }).click();
  await expect(card).toContainText("Next: roasts Thu, May 6, arrives Fri, May 7");

  await card.getByRole("button", { name: /^Pause/ }).click();
  await press(page, "Pause");
  await expect(page.getByText("Pick a day after today.")).toBeVisible();
  await page.getByLabel("First day with coffee again").fill("2027-05-20");
  await page.getByRole("dialog").getByRole("button", { name: "Pause", exact: true }).click();
  await expect(card).toContainText("Paused until Thu, May 20");
  await card.getByRole("button", { name: /^Go on/ }).click();
  await expect(card).toContainText("Next: roasts Thu, May 6");

  await card.getByRole("link", { name: /^Change/ }).click();
  await expect(page.getByLabel("Next roast")).toHaveValue("2027-05-06");
  await more(page, "House Espresso").click();
  await press(page, "Every week");
  await see("13.24");
  await press(page, "Save");
  await expect(page.getByRole("heading", { name: "Every week, on Thursday" })).toBeVisible();
  await expect(page.getByText("10 lb House Espresso, Blue Door Roasters")).toBeVisible();

  // Two coffees that are never roasted on the same day are two regular orders.
  await open(page, "New regular order");
  await more(page, "House Espresso").click();
  await more(page, "Ethiopia Guji Hambela").click();
  await press(page, "Start it");
  await expect(page.getByText("These coffees are never roasted on the same day.")).toBeVisible();
  await page
    .getByRole("group", { name: /^How many: House Espresso/ })
    .getByRole("button", { name: "One fewer" })
    .click();
  await press(page, "Every 4 weeks");
  await page.getByLabel("First roast").selectOption({ label: "Tue, Apr 27" });
  await press(page, "Start it");
  await expect(page.getByRole("heading", { name: "Every four weeks, on Tuesday" })).toBeVisible();

  const guji = page.getByRole("region", { name: /^Every four weeks/ });
  await guji.getByRole("link", { name: /^Change/ }).click();
  await press(page, "Stop it");
  await page.getByRole("dialog").getByRole("button", { name: "Stop it" }).click();
  await expect(guji).toHaveCount(0);

  // The day before orders close they hear what comes, at eight in the morning.
  await given.clock({ to: "2027-05-04T13:15:00Z" });
  const soon = await given.mail(SAM, "business_soon");
  expect(soon.text).toContain("$125.86");
  await openLink(page, soon, "Skip or change");
  const weekly = page.getByRole("region", { name: "Every week, on Thursday, Blue Door Roasters" });
  await weekly.getByRole("button", { name: /^Skip next/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Skip it" }).click();
  await expect(weekly).toContainText("Next: roasts Thu, May 13");
});

test("a regular order whose coffee is over waits, and goes on with another one", { tag: "@s103" }, async ({
  page,
  given,
  stand,
}) => {
  await given.ask("wholesale");
  const over = { table: "product", where: { slug: "house-espresso" } };
  // Sold out this week: it stays in the order, and somebody can change the rest.
  await given.ask("change", { ...over, set: { sale_state: "sold_out" } });
  await asSam(page, given, stand.url, "/regular");
  const card = page.getByRole("region", { name: "Every two weeks, on Thursday, Blue Door Roasters" });
  await expect(card).toContainText(
    "House Espresso is sold out at the moment, and left out until it comes back.",
  );
  await card.getByRole("link", { name: /^Change/ }).click();
  await expect(page.getByText("Sold out at the moment. It comes again by itself")).toBeVisible();
  await press(page, "Save");
  await expect(
    page.getByText("What is left in it is sold out now. Pick another coffee, or pause it."),
  ).toBeVisible();

  // Then its season is over. They hear it once, and not every two weeks.
  await given.ask("change", { ...over, set: { sale_state: "season_over" } });
  await given.clock({ to: "2027-04-20T14:00:00Z" });
  const letter = await given.mail(SAM, "business_called_off");
  expect(letter.text).toContain("Your regular order waits now.");
  await openLink(page, letter, "Pick another coffee");
  await expect(card).toContainText("Blue Door Roasters does not sell this coffee anymore.");
  await card.getByRole("link", { name: /^Pick another coffee/ }).click();
  await more(page, "Brazil Cerrado").click();
  await press(page, "Save");
  await expect(card).toContainText("5 lb Brazil Cerrado");
  await expect(card).toContainText("Next: roasts");
});

test("coffee for an event: suggested, asked for, and a yes with other bags", { tag: "@s104" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/event");
  await press(page, "Ask Blue Door");
  await expect(page.getByText("When do you need it?")).toBeVisible();
  await page.getByLabel("When do you need it").fill("2027-05-01");
  await page.getByLabel("How many people").fill("120");
  await expect(page.getByRole("heading", { name: "We suggest 10 lb" })).toBeVisible();
  await expect(shown(page, "One bag of Honduras Marcala and one bag of Decaf Peru Cajamarca.")).toBeVisible();
  await page.getByLabel(/^Tell them about it/).fill("An opening, 6 to 10 pm. We have two drip urns.");
  await see("13.13");
  await press(page, "Ask Blue Door");
  await expect(page.getByText("It waits for their yes")).toBeVisible();
  const number = ((await title(page).textContent()) ?? "").replace("Order ", "");

  expect((await given.mail(ANA, "wholesale_asked")).text).toContain("two drip urns");
  await workAs(page, given, stand.url, "ana", `/wholesale/orders/${number}`);
  await see("13.18");
  await press(page, "Yes, with other bags");
  await more(page, "Honduras Marcala").click();
  await page.getByLabel(/^A word to them/).fill("I added a bag, 120 people are thirsty.");
  await press(page, "Yes, with these bags");
  await expect(page.getByText(/^You bring it/)).toBeVisible();
  const answer = await given.mail(SAM, "business_answer");
  expect(answer.text).toContain("I added a bag, 120 people are thirsty.");
  await asSam(page, given, stand.url, `/orders/${number}`);
  await expect(page.getByRole("list", { name: "What is in it" })).toContainText("5 lb × 2");

  // A day that nobody can roast for, and one that is too far away.
  await page.goto(`${STUDIO}/event`);
  await page.getByLabel("How many people").fill("40");
  await page.getByLabel("When do you need it").fill("2027-04-17");
  await expect(page.getByRole("button", { name: "Ask Blue Door" })).toBeDisabled();
  await page.getByLabel("When do you need it").fill("2027-07-10");
  await expect(page.getByText("That is a while away")).toBeVisible();
});

test("roasters nearby, and one free sample from each", { tag: "@s101" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/roasters");
  await expect(shown(page, "Within 3 miles")).toBeVisible();
  await expect(shown(page, "Pickup only")).toBeVisible();
  await see("13.10");
  await press(page, "Free sample: North Branch Roasting");
  await press(page, "Ask for it");
  await expect(page.getByText("It waits for their yes")).toBeVisible();
  await expect(page.getByText("Nothing. One 12 oz bag, free.")).toBeVisible();
  await page.goto(`${STUDIO}/roasters`);
  await expect(page.getByRole("button", { name: /^Free sample/ })).toHaveCount(0);
  await open(page, "Order: Cedar & Sons Coffee");
  await expect(page.getByRole("combobox", { name: "Roaster" })).toHaveValue("cedar-and-sons");
});

test("invoices: a card, a bank account, and one that goes to the roaster", { tag: "@s107" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const prints = await countPrints(page);
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/invoices");
  await expect(shown(page, "April 2027, so far")).toBeVisible();
  await see("13.14");
  await open(page, "Pay now: April 2027, so far, Blue Door");
  await expect(page.getByLabel("Card number")).toBeVisible();
  await see("13.21");
  await fillCard(page, "4000000000009995");
  await press(page, "Pay $62.93");
  await expect(page.getByText("Your bank says there is not enough on this card.")).toBeVisible();
  await fillCard(page);
  await press(page, "Pay $62.93");
  await expect(page.getByText("Paid Thu, Apr 15 by card")).toBeVisible();
  expect((await given.mail(SAM, "business_bill")).subject).toMatch(/is paid. Thank you$/);
  await open(page, "Print or PDF");
  await expect(title(page)).toHaveText(/^Invoice W-/);
  await press(page, "Print");
  expect(await prints()).toBe(1);

  // Whoever pays from a bank account waits some days.
  const account = await given.ask<string>("accountOf", { company: "fullerton-studio" });
  await given.ask("delivered", { account, on: "2027-04-14", lines: { "House Espresso": 1 } });
  await page.goto(`${STUDIO}/invoices`);
  await open(page, "Pay now: April 2027, so far, Blue Door");
  await page.getByLabel("US bank account").check();
  await press(page, "Pay $62.93");
  await expect(page.getByText("Your bank is sending the money.")).toBeVisible();
});

test("a café signs in through its roaster's email, and says that it has paid", { tag: "@s105" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  const OAK = "hello@oaktable.example";
  await openLink(page, await given.mail(OAK, "business_invite"), "Open the account");
  await expect(title(page)).toHaveText("Order coffee for Oak Table Cafe");
  await expect(page.getByText("You pay Blue Door Roasters the way you do today.")).toBeVisible();
  await see("13.23");
  await given.signedIn(page.context(), stand.url, { email: OAK });
  await page.reload();
  await press(page, "Order for Oak Table Cafe");
  await expect(title(page)).toHaveText("Order");
  await page.goto("/business/oak-table-cafe/invoices");
  await expect(page.getByText(/^One invoice a month/)).toContainText("Blue Door sends its own");
  await open(page, /^Open: Delivery of Apr 9/);
  await expect(page.getByText("Check to Blue Door Roasters LLC")).toBeVisible();
  await press(page, "I sent it");
  await expect(page.getByText("You said that it is paid.")).toBeVisible();
  await given.mail(ANA, "wholesale_money");
});

test("business details: an address, a certificate, a colleague", { tag: "@s109" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/details");
  await see("13.22");
  await page.getByLabel(/^Where should it go/).fill("Third floor, the elevator is slow.");
  await page.getByRole("radio", { name: /^Yes, by the bag or cup/ }).check();
  await press(page, "Save");
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Resale certificate" })).toBeVisible();
  await page.getByLabel("Send it").setInputFiles({
    name: "crt-61.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"),
  });
  await expect(page.getByRole("list", { name: "Who has it" })).toContainText("Has to look at it");
  await given.mail(ANA, "wholesale_certificate");

  const KAI = "kai@fullertonstudio.example";
  await page.getByLabel("Email of a colleague").fill(KAI);
  await press(page, "Invite");
  await expect(page.getByText(`We wrote to ${KAI}.`)).toBeVisible();
  const letter = await given.mail(KAI, "business_invite");
  await given.signedIn(page.context(), stand.url, { email: KAI, name: "Kai Ito" });
  await page.goto(linksOf(letter).find((l) => l.to.includes("/business/join/"))?.to ?? "");
  await press(page, "Order for Fullerton Studio");
  await expect(title(page)).toHaveText("Order");

  await asSam(page, given, stand.url, "/details");
  await press(page, "Remove Kai Ito");
  await expect(page.getByRole("list", { name: "Who may order" }).getByRole("listitem")).toHaveCount(1);
});

test("a certificate runs out: both sides hear it a month before, and a new one takes its place", {
  tag: "@s109",
}, async ({ page, given, stand }) => {
  await given.ask("wholesale");
  await given.ask("change", {
    table: "company",
    where: { slug: "fullerton-studio" },
    set: { sells_it_on: true },
  });
  await given.ask("change", {
    table: "wholesale_account",
    where: { id: await given.ask<string>("accountOf", { company: "fullerton-studio" }) },
    set: { certificate_from: "2024-05-20" },
  });
  await given.clock({ to: "2027-04-20T15:00:00Z" });
  await given.signedIn(page.context(), stand.url, { email: SAM });
  await openLink(page, await given.mail(SAM, "business_certificate_ends"), "Send a new one");
  const who = page.getByRole("list", { name: "Who has it" });
  await expect(who).toContainText("Runs out on May 20, 2027. Send a new one before");
  await page.getByLabel("Send a new one").setInputFiles({
    name: "crt-61.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"),
  });
  await expect(who).toContainText("Counts until May 20, 2027");

  await given.signedIn(page.context(), stand.url, { email: ANA });
  await openLink(page, await given.mail(ANA, "wholesale_certificate_ends"), "Open their account");
  await expect(page.getByText("They sent a resale certificate")).toBeVisible();
  await page.getByLabel(/^Day on their certificate/).fill("2027-04-19");
  await press(page, "Save");
  await expect(page.getByText(/It counts until Apr 19, 2030/)).toBeVisible();
});

test("the menu on a phone, and a way back to one's own coffee", async ({
  page,
  given,
  stand,
  see,
  small,
}) => {
  await given.ask("wholesale");
  await asSam(page, given, stand.url, "/menu");
  if (small) await see("13.8");
  await page
    .getByRole("list", { name: "Menu" })
    .getByRole("link", { name: /^Invoices/ })
    .click();
  await expect(title(page)).toHaveText("Invoices");
  await page.goto("/account");
  if (small) return;
  await page
    .getByRole("navigation", { name: "Account" })
    .getByRole("link", { name: /^Fullerton Studio/ })
    .click();
  await expect(title(page)).toHaveText("Order");
});
