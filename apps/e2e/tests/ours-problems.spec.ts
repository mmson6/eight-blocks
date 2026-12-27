import { openLink } from "../src/letters";
import { workAsUs } from "../src/ours";
import { GUJI, open, PINK, press, title, workAs } from "../src/shop";
import { expect, type Given, test } from "../src/test";

// Our own pages: problems that the rule left to us, a shop that disagrees, banks, a roast that nobody should drink, and
// boxes the mail lost (Web 10.5, 10.6, 10.24, 10.25, 10.27). It is Thursday, April 15, 2027.

const rae = { email: "rae@example.com", name: "Rae Lind" };
const pickedUp = async (given: Given, coffee: string, quantity = 1, who = rae) => {
  const { number } = await given.order({ ...who, lines: [{ coffee, quantity }] });
  await given.until(number, "handed_over");
  return number;
};

test("one of us decides what the rule left to a person, and a no needs a reason", {
  tag: ["@s93", "@s96"],
}, async ({ page, given, stand, see }) => {
  const number = await pickedUp(given, PINK, 2);
  await given.ask("report", {
    number,
    kind: "missing_bag",
    wants: "refund",
    bags: 2,
    note: "There was only a receipt.",
  });
  await workAsUs(page, given, stand.url, "/problems", "jamie");
  await expect(page.getByText("Up to $25 the rule decides by itself.")).toBeVisible();
  await see("10.5");
  await page
    .getByRole("link", { name: `Decide: Rae Lind, ${number}` })
    .locator("visible=true")
    .click();
  await expect(title(page)).toHaveText("Rae Lind: a bag was missing");
  await expect(page.getByText("“There was only a receipt.”")).toBeVisible();
  await expect(page.getByText("More than the rule may give by itself.")).toBeVisible();
  await see("10.6");

  await page.getByRole("radio", { name: /^No/ }).check();
  await press(page, "Send and close");
  await expect(page.getByText("Write what Rae reads.")).toBeVisible();
  await page.getByRole("radio", { name: /^Refund \$39\.63/ }).check();
  await page.getByRole("button", { name: "We", exact: true }).click();
  await page.getByLabel("What Rae reads").fill("Sorry, Rae. That should not happen.");
  await see("10.6");
  await press(page, "Send and close");
  await expect(page.getByText("$39.63 went back")).toBeVisible();
  await expect(page.getByText(/^jamie@eightblocks\.example, today/)).toBeVisible();
  expect((await given.mail(rae.email, "refund")).text).toContain("That should not happen.");
  await page.goto("/admin/problems?show=closed");
  await expect(
    page
      .getByText("We paid")
      .or(page.getByText(/we paid/))
      .locator("visible=true")
      .first(),
  ).toBeVisible();
});

test("a shop that disagrees and is right gets its money back", { tag: "@s74" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  const number = await pickedUp(given, GUJI);
  await given.ask("report", { number, kind: "missing_bag", wants: "refund" });
  await workAs(page, given, stand.url, "ana", "/problems");
  await page
    .getByRole("link", { name: /missing/i })
    .locator("visible=true")
    .first()
    .click();
  await open(page, "I disagree");
  await page.getByLabel("What happened?").fill("Here is our pack list. We packed it.");
  await press(page, "Send");
  await expect(page.getByText("You disagreed")).toBeVisible();

  await workAsUs(page, given, stand.url, "/problems");
  await page
    .getByRole("link", { name: `Open: Rae Lind, ${number}` })
    .locator("visible=true")
    .click();
  await expect(page.getByText("“Here is our pack list. We packed it.”")).toBeVisible();
  await page.getByRole("radio", { name: /^Yes, we pay/ }).check();
  await page.getByLabel("What Blue Door reads").fill("The list shows the bag. Sorry for the trouble.");
  await see("10.6");
  await press(page, "Send and close");
  await expect(page.getByText("The roastery was right")).toBeVisible();
  await expect(page.getByText(/\$\d+\.\d\d went back to it\./)).toBeVisible();
  const mail = await seeMail("5.82", "ana@bluedoorroasters.example", "both_sides_read");
  expect(mail.subject).toBe(`You were right about ${number}`);
  expect(mail.text).toContain("Rae keeps the money either way.");
});

test("a bank gets one answer, and a lost case goes to whoever was at fault", { tag: "@s98" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const number = await pickedUp(given, GUJI);
  await given.ask("dispute", { number });
  await given.clock({ days: 1, minutes: 10 });
  await workAsUs(page, given, stand.url, "/problems");
  await expect(page.getByText(`${number}, $19.33, “I never got it”`)).toBeVisible();
  await expect(page.getByText("Fair. A code would have been stronger")).toBeVisible();
  await expect(page.getByText(/Accept it: \$34\.33\. Answer and win: \$15\.00\./)).toBeVisible();
  await see("10.5");
  await press(page, "Answer the bank");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByLabel("What the bank reads")).toHaveValue(
    /Rae Lind paid \$19\.33 on Thursday, April 15, 2027.*handed it over after the customer gave the name on the order/s,
  );
  await see("10.5");
  await sheet.getByRole("button", { name: "Send this proof" }).click();
  await expect(sheet).toBeHidden();
  await open(page, "Bank disputes");
  await expect(page.getByText("The bank decides")).toBeVisible();

  await given.ask("bankDecides", { number, how: "lost" });
  await page.reload();
  await expect(page.getByText("We lost")).toBeVisible();
  await press(page, "Who was at fault?");
  await sheet.getByRole("radio", { name: /^Blue Door Roasters/ }).check();
  await sheet.getByLabel("Why").fill("They gave it to a stranger");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText("Who carries it")).toBeVisible();

  const other = await pickedUp(given, GUJI, 1, { email: "lee@example.com", name: "Lee Park" });
  await given.ask("dispute", { number: other });
  await workAsUs(page, given, stand.url, "/problems?show=disputes");
  await press(page, "Accept the loss");
  await expect(sheet.getByText("Together $34.33.", { exact: false })).toBeVisible();
  await sheet.getByRole("button", { name: "Accept the loss" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Accept the loss" })).toBeHidden();
});

test("a roast that nobody should drink: calls, the email, the warning, and its end", { tag: "@s97" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const mei = await given.order({ email: "mei@example.com", name: "Mei Chen", lines: [{ coffee: GUJI }] });
  const lee = await given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] });
  await given.until(mei.number, "handed_over");
  await given.until(lee.number, "handed_over");
  await given.ask("report", {
    number: mei.number,
    kind: "foreign_object",
    note: "A small piece of metal",
    phone: "+13125550142",
  });
  await workAsUs(page, given, stand.url);
  await page.getByRole("link", { name: /nobody should drink it/ }).click();
  await expect(title(page)).toHaveText("A batch that nobody should drink");
  await expect(page.getByRole("link", { name: "Call (312) 555-0142" })).toBeVisible();
  await expect(page.getByText("1 person has a bag. They get the email")).toBeVisible();
  await see("10.25");
  // Until we have written, the shop has a sign for its door, and reads that nobody has been told yet.
  const ours = new URL(page.url()).pathname;
  await workAs(page, given, stand.url, "ana", `/problems/stopped/${ours.split("/").at(-1)}`);
  await expect(page.getByText("Nothing yet. We call you first, and then we write to them")).toBeVisible();
  await expect(page.locator(".door-sign")).toContainText(
    "Something was found in a bag of this roast, and Blue Door knows since today. Please do not drink it.",
  );
  await workAsUs(page, given, stand.url, ours.replace("/admin", ""));
  await press(page, "I called Mei");
  await expect(page.getByText("Mike called who found it")).toBeVisible();
  await press(page, "I called Blue Door");
  await expect(page.getByText("Mike called the roastery")).toBeVisible();
  await press(page, "Tell 1 person now");
  await expect(page.getByText("Mike told everybody who has a bag")).toBeVisible();
  expect((await given.mail("lee@example.com", "do_not_drink")).text).toContain("do not drink");
  await press(page, "The health department knows");
  await expect(page.getByRole("button", { name: "The health department knows" })).toBeHidden();
  await press(page, "The cause is found");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("The cause").fill("A screw of the grinder");
  await sheet.getByRole("button", { name: "Close it" }).click();
  await expect(title(page)).toHaveText("Closed");
  await expect(page.getByText("A screw of the grinder")).toBeVisible();
});

test("one of us stops a roast after a report, and takes back a stop that was a mistake", async ({
  page,
  given,
  stand,
}) => {
  const number = await pickedUp(given, PINK, 2);
  await given.ask("report", { number, kind: "burnt_or_stale", wants: "refund", bags: 2, note: "Pure smoke" });
  await workAsUs(page, given, stand.url, "/problems");
  await page
    .getByRole("link", { name: `Decide: Rae Lind, ${number}` })
    .locator("visible=true")
    .click();
  await press(page, /^Stop the whole roast/);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: /^It does not taste right/ }).check();
  await sheet.getByLabel("What the email says").fill("This roast went too far. We are sorry.");
  await sheet.getByRole("button", { name: "Stop it and tell them" }).click();
  await expect(title(page)).toHaveText("A batch that is not right");
  expect((await given.mail(rae.email, "batch_not_right")).text).toContain("This roast went too far.");

  const mei = await pickedUp(given, GUJI, 1, { email: "mei@example.com", name: "Mei Chen" });
  await given.ask("report", { number: mei, kind: "foreign_object", note: "Tin tie", phone: "+13125550142" });
  await workAsUs(page, given, stand.url, "/problems");
  await page
    .getByRole("status")
    .or(page.locator(".note"))
    .getByRole("link", { name: "Open" })
    .first()
    .click();
  await press(page, "It was a mistake, put it back on sale");
  await sheet.getByLabel("What was it?").fill("It came from the bag itself");
  await sheet.getByRole("button", { name: "Put it back on sale" }).click();
  await expect(title(page)).toHaveText("It was a mistake");
});

test("somebody feels ill after a set: every coffee in it is stopped until we know which it was", {
  tag: "@s97",
}, async ({ page, given, stand }) => {
  await given.ask("aSet");
  const { number } = await given.order({
    email: "lee@example.com",
    name: "Lee Park",
    lines: [{ coffee: "blue-door/two-from-the-hills", size: "2 x 6 oz" }],
  });
  await given.ask("handOver", { number });
  await given.ask("report", { number, kind: "felt_ill", note: "Two hours later", phone: "+13125550142" });
  await workAsUs(page, given, stand.url, "/problems");
  await page
    .getByRole("link", { name: /Lee Park/ })
    .first()
    .click();
  const note = page.locator(".note").filter({ hasText: "Two coffees are stopped" });
  await expect(note).toContainText("It is a set, and nobody knows yet which coffee it was.");
  await expect(note.getByRole("link", { name: "Honduras Marcala" })).toBeVisible();
  // It was the Marcala. The other one goes back on sale, and only one is left here.
  await note.getByRole("link", { name: "Ethiopia Guji Hambela" }).click();
  await press(page, /put it back on sale$/);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox").fill("It was the other one");
  await sheet.getByRole("button", { name: "Put it back on sale" }).click();
  await expect(title(page)).toHaveText("It was a mistake");
  await page.goto("/admin/problems");
  await page
    .getByRole("link", { name: /Lee Park/ })
    .first()
    .click();
  await expect(page.getByText("This roast is stopped")).toBeVisible();
});

test("a false alarm: the warning stood before everything else, and what we promised stays", {
  tag: "@s97",
}, async ({ page, given, stand }) => {
  const lee = { email: "lee@example.com", name: "Lee Park" };
  const number = await pickedUp(given, GUJI, 1, lee);
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "safety",
    message: "Something went wrong in this batch, and Blue Door found out today.",
  });
  // Whoever bought a bag at the counter has no email from us, so it stands on the page of the shop and of the coffee.
  const warning = page.getByText("Do not drink Ethiopia Guji Hambela roasted Tue, Apr 20");
  await page.goto("/chicago/coffee/blue-door/ethiopia-guji-hambela");
  await expect(warning).toBeVisible();
  await page.goto("/chicago/roasters/blue-door");
  await expect(warning).toBeVisible();
  await open(page, "What to do if you have one");
  await expect(title(page)).toHaveText("Do not drink Ethiopia Guji Hambela from April 20");
  const id = new URL(page.url()).pathname.split("/").at(-1);

  await workAsUs(page, given, stand.url, `/problems/batch/${id}`);
  await press(page, "Nothing was wrong, put it back on sale");
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("How do we know?").fill("The lab found nothing");
  await sheet.getByRole("button", { name: "Put it back on sale" }).click();
  await expect(title(page)).toHaveText("It was a mistake");

  const mail = await given.mail(lee.email, "false_alarm");
  expect(mail.text).toContain("nothing is wrong with it");
  await given.signedIn(page.context(), stand.url, lee);
  await openLink(page, mail, "choose a new bag");
  await expect(title(page)).toHaveText("Your Ethiopia Guji Hambela is fine after all");
  await page.goto(`/orders/${number}`);
  await open(page, "Choose a new bag or your money back");
  await press(page, "$19.33 back");
  await expect(page.getByText(/\$19\.33 goes back to Visa ending \d+, in 5 to 10 days/)).toBeVisible();

  await page.goto(`/stopped/${id}`);
  await expect(title(page)).toHaveText("It was a false alarm");
  await page.goto("/chicago/roasters/blue-door");
  await expect(title(page)).toHaveText("Blue Door Roasters");
  await expect(warning).toHaveCount(0);
  await workAs(page, given, stand.url, "ana", `/problems/stopped/${id}`);
  await expect(page.getByText("This coffee is on sale again")).toBeVisible();
});

test("the whole picture, and a claim to the mail", { tag: "@s96" }, async ({ page, given, stand, see }) => {
  const { number } = await given.order({ ...rae, ship: ["cedar-and-sons"], lines: [{ coffee: PINK }] });
  await given.until(number, "shipped");
  await given.clock({ days: 7 });
  await given.ask("report", { number, kind: "late", wants: "refund" });
  await given.clock({ days: 9 });
  await workAsUs(page, given, stand.url, "/problems");
  await open(page, "The whole picture");
  await expect(title(page)).toHaveText("1 problem in 30 days");
  await expect(page.getByText("Promised: 4 working hours")).toBeVisible();
  await expect(page.getByRole("list", { name: "Who paid for problems" })).toContainText("We");
  await see("10.24");
  await open(page, "Lost boxes");
  await expect(title(page)).toHaveText("1 claim to send to USPS");
  await see("10.27");
  await page
    .getByRole("button", { name: `Send the claim: ${number}` })
    .locator("visible=true")
    .click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("1 Colombia Pink Bourbon, 12 oz")).toBeVisible();
  await see("10.27");
  await sheet.getByRole("button", { name: "I sent it" }).click();
  await expect(title(page)).toHaveText("No claim to send now");
  await page
    .getByRole("button", { name: `Open: ${number}` })
    .locator("visible=true")
    .click();
  await sheet.getByRole("radio", { name: "They paid" }).check();
  await expect(sheet.getByLabel("How much")).toHaveValue("26.50");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(/\$26\.50 back/).locator("visible=true")).toBeVisible();
});
