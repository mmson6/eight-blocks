import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { GUJI, press, TEAM, title, workAs } from "../src/shop";
import { DANA, expect, type Given, test } from "../src/test";

// Emails that nobody pressed a button for: a morning, an evening, the first of a month. Each one is opened by the person
// who got it, and its button leads to where it says (docs/JOBS_AND_MESSAGES.md, part 3). It is Thursday, April 15, 2027.

const ANA = TEAM.ana.email;
const at8 = (day: string) => `${day}T13:05:00Z`;

test("the last day to order from a roaster they follow", {
  annotation: only("The email before a roast, and the way to stop it."),
  tag: "@s33",
}, async ({ page, given, stand }) => {
  const rwanda = { table: "product", where: { slug: "rwanda-nyamasheke" } };
  await given.ask("change", { ...rwanda, set: { on_sale_until: "2027-04-22" } });
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/chicago/roasters/blue-door");
  await press(page, /^Follow/);
  await expect(page.getByRole("button", { name: /^Follow/ })).toHaveAttribute("aria-pressed", "true");
  await given.clock({ to: at8("2027-04-19") });
  const mail = await given.mail(DANA, "roast_day");
  expect(mail.subject).toBe("Blue Door roasts tomorrow. Order by 6:00 pm today");
  expect(mail.text).toContain("It is the last roast of Rwanda Nyamasheke.");
  await openLink(page, mail, "Order for tomorrow");
  await expect(title(page)).toHaveText("Blue Door Roasters");
  await openLink(page, mail, "Stop these emails");
  await expect(page.getByRole("button", { name: /^Stop/ }).first()).toBeVisible();
});

test("a coffee is back that somebody waited for", { tag: "@s33" }, async ({ page, given }) => {
  const guji = { table: "product", where: { slug: "ethiopia-guji-hambela" } };
  await given.ask("change", { ...guji, set: { sale_state: "sold_out" } });
  await page.goto("/chicago/coffee/blue-door/ethiopia-guji-hambela");
  await page.getByLabel("Email").fill("sam@example.com");
  await page.getByRole("button", { name: "Tell me when it is back" }).click();
  await expect(title(page)).toHaveText("We will tell you.");
  await given.ask("change", { ...guji, set: { sale_state: "on_sale" } });
  await given.clock({ to: at8("2027-04-16") });
  const mail = await given.mail("sam@example.com", "coffee_news");
  expect(mail.subject).toBe("Ethiopia Guji Hambela is back at Blue Door");
  await openLink(page, mail, "See it");
  await expect(title(page)).toHaveText("Ethiopia Guji Hambela");
  await expect(page.getByRole("button", { name: /^Add to bag/ })).toBeVisible();
});

test("a week later: would you buy it again?", {
  annotation: only("The answer of the email counts only with the button."),
  tag: "@s32",
}, async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  // They follow the roaster since they bought there. The last day to order goes first, the question a morning later.
  for (const day of ["2027-04-28", "2027-04-29"]) await given.clock({ to: at8(day) });
  const mail = await given.mail(DANA, "buy_it_again");
  await openLink(page, mail, "Yes");
  await expect(title(page)).toHaveText("Would you buy this again?");
  // The email has already said yes. It counts with the button here.
  await expect(page.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
});

test("a week after a problem: was it all right?", {
  annotation: only("Somebody who is not signed in writes to us about the one order of the email."),
  tag: "@s25",
}, async ({ page, given }) => {
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  await given.ask("report", { number, kind: "missing_bag", wants: "refund" });
  await given.clock({ to: at8("2027-04-28") });
  const mail = await given.mail(DANA, "was_it_all_right");
  // Nobody is signed in: the link in the email opens this one order.
  await openLink(page, mail, "Not really");
  await expect(title(page)).toHaveText("Did we get it right?");
  await expect(page.getByRole("button", { name: "Not really" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("What is still not right?").fill("The money has not come yet.");
  await press(page, "Send");
  await expect(title(page)).toHaveText("Talking with us");
  await expect(page.getByText("The money has not come yet.")).toBeVisible();
});

test("a license that runs out, and what happens without a new one", { tag: "@s52" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("license", { shop: "blue-door", until: "2027-05-20" });
  await given.clock({ to: "2027-04-21T15:00:00Z" });
  const soon = await given.mail(ANA, "license_ends");
  expect(soon.subject).toBe("Your food license runs out on May 20");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, soon, "Send the new license");
  await expect(title(page)).toBeVisible();
  await see("6.11");
  await given.clock({ to: "2027-05-21T15:00:00Z" });
  await given.mail(ANA, "orders_held");
  await workAs(page, given, stand.url, "ana");
  await expect(page.getByText(/^Your food license ended on Thu, May 20/)).toBeVisible();
});

const LEE = { email: "lee@example.com", name: "Lee Park" };
const box = (given: Given, who = LEE, more = {}) =>
  given.order({ ...who, lines: [{ coffee: GUJI }], ship: ["blue-door"], ...more });

test("an address that nobody could look at while they paid", { tag: "@s12" }, async ({ page, given }) => {
  await given.ask("silent", { who: "labels", on: true });
  const { number } = await box(given, LEE, { address: { street: "2718 W Palmer St", overruled: false } });
  await given.clock({ minutes: 11 });
  await given.ask("silent", { who: "labels", on: false });
  await given.clock({ minutes: 2 });
  const mail = await given.mail(LEE.email, "address_question");
  expect(mail.subject).toBe("Is this address right?");
  // Nobody is signed in: the link in the email opens this one order.
  await openLink(page, mail, "Look at the address");
  await expect(page).toHaveURL(new RegExp(`/orders/${number}/change`));
  await expect(page.getByLabel("Street address")).toHaveValue("2718 W Palmer St");
});

test("its roast is stopped, and the mail has the box already", { tag: "@s27" }, async ({ page, given }) => {
  const { number } = await box(given);
  await given.until(number, "label");
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "quality",
    message: "This batch came out too dark. We are sorry.",
  });
  await openLink(page, await given.mail(LEE.email, "batch_not_right"), "New bag");
  // The email has chosen it already, and it counts with the button here.
  await press(page, /new bag$/i);
  await expect(page.getByText("You asked for a new bag").first()).toBeVisible();
  await given.ask("box", { number, what: "scanned", note: "Left Chicago" });
  const mail = await given.mail(LEE.email, "left_all_the_same");
  expect(mail.subject).toBe("The first box comes all the same");
  await openLink(page, mail, "See the order");
  await expect(title(page)).toHaveText("Keep it, or give it away");
});

test("bags that nobody has come for, and three boxes that USPS measured", { tag: "@s33" }, async ({
  page,
  given,
  stand,
}) => {
  const dana = await given.order({ name: "Dana Kim", lines: [{ coffee: GUJI }] });
  const lee = await given.order({ ...LEE, lines: [{ coffee: GUJI }] });
  for (const { number } of [dana, lee]) await given.until(number, "ready");
  await given.clock({ to: at8("2027-04-24") });
  const wait = await given.mail(ANA, "pickups_wait");
  expect(wait.subject).toBe("Two pickups are still waiting");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, wait, "Open the list");
  await expect(page.getByText("Lee P.").locator("visible=true").first()).toBeVisible();
  for (let n = 0; n < 3; n++) {
    const { number } = await box(given);
    await given.until(number, "shipped");
    await given.ask("measured", { number, more: 90, size: { length: 12, width: 10, height: 6 } });
  }
  const measured = await given.mail(ANA, "boxes_measured");
  expect(measured.subject).toBe("USPS measured 3 boxes of yours");
  await openLink(page, measured, "Open shipping labels");
  await expect(title(page)).toBeVisible();
});

test("the shop moves, and whoever has a bag there hears where it is now", { tag: "@s33" }, async ({
  page,
  given,
  stand,
}) => {
  const { number } = await given.order({ ...LEE, lines: [{ coffee: GUJI }] });
  await given.until(number, "ready");
  await workAs(page, given, stand.url, "ana", "/pickup");
  await page.getByLabel("Address", { exact: true }).fill("2100 W Roscoe St");
  await press(page, "Save");
  await expect(page.getByText("Saved. Your page has it now.")).toBeVisible();
  const mail = await given.mail(LEE.email, "shop_moved");
  expect(mail.subject).toBe("Blue Door has moved");
  expect(mail.text).toContain("2100 W Roscoe St");
});

test("a payout that does not leave in time, and the yearly form", { tag: "@s70" }, async ({
  page,
  given,
  stand,
}) => {
  const many = [{ coffee: GUJI, size: "2 lb", quantity: 5 }];
  for (const name of ["a", "b", "c", "d"]) {
    const { number } = await given.order({ email: `${name}@example.com`, lines: many });
    if (name === "a") await given.until(number, "handed_over");
  }
  const payouts = (enabled: boolean) =>
    given.ask("change", { table: "switch", where: { key: "send_payouts" }, set: { enabled } });
  await payouts(false);
  await given.clock({ to: "2027-04-30T22:30:00Z" });
  const late = await given.mail(ANA, "payout_late");
  expect(late.subject).toBe("Your payout for Apr 19 to 25 is late");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, late, "Look at your payouts");
  await expect(title(page)).toHaveText("Payouts");
  await payouts(true);
  await given.clock({ to: "2028-02-01T16:05:00Z" });
  const form = await given.mail(ANA, "tax_form_ready");
  expect(form.subject).toBe("Your 1099-K for 2027 is ready");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, form, "Open the yearly statement");
  await expect(page.getByText("2027").first()).toBeVisible();
});

test("points that run out a year after the last order", { tag: "@s99" }, async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await given.ask("points", { email: DANA, points: 184 });
  await given.clock({ to: "2028-03-20T18:00:00Z" });
  const mail = await given.mail(DANA, "points_end");
  expect(mail.subject).toBe("184 points run out on Apr 15");
  await openLink(page, mail, "See coffee near you");
  await expect(title(page)).toBeVisible();
});

test("a café has what was stopped, and its next roast is called off", { tag: "@s106" }, async ({
  page,
  given,
  stand,
}) => {
  const sam = "sam@fullertonstudio.example";
  await given.ask("wholesale");
  const stop = await given.ask<{ stopId: string }>("stopBatch", {
    shop: "blue-door",
    coffee: "house-espresso",
    roastedOn: "2027-04-08",
    kind: "safety",
    message: "A piece of metal may be in one of the bags.",
  });
  await given.mail(sam, "business_stopped");
  await workAsUs(page, given, stand.url, `/problems/batch/${stop.stopId}`);
  await press(page, "Nothing was wrong, put it back on sale");
  await page.getByRole("dialog").getByLabel("How do we know?").fill("The metal was from a pen");
  await page.getByRole("dialog").getByRole("button", { name: "Put it back on sale" }).click();
  await expect(title(page)).toHaveText("It was a mistake");
  const fine = await given.mail(sam, "business_fine_again");
  expect(fine.subject).toBe("The House Espresso from Blue Door is fine");

  await given.ask("change", {
    table: "roast",
    where: { roast_on: "2027-04-22" },
    set: { status: "cancelled", off_because: "called_off" },
  });
  await given.clock({ minutes: 11 });
  const moved = await given.mail(sam, "business_moved");
  expect(moved.subject).toBe("Your coffee from Blue Door comes Fri, Apr 30");
  await page.context().clearCookies();
  await given.signedIn(page.context(), stand.url, { email: sam });
  await openLink(page, moved, "See the order");
  await expect(page.getByText(/Fri, Apr 30/).first()).toBeVisible();
});

test("a set-up that stopped halfway, and a shop that has left", { tag: "@s33" }, async ({
  page,
  given,
  stand,
}) => {
  const ben = { email: "ben@halsted-street.example", name: "Ben Cole" };
  const halsted = "halsted-street-coffee";
  await given.ask("claims", { listing: halsted, ...ben, how: "instagram" });
  await given.ask("claim", { listing: halsted });
  await given.signedIn(page.context(), stand.url, ben);
  await page.goto(`/roaster/${halsted}/open/business`);
  await page.getByLabel("Legal business name").fill("Halsted Street Coffee LLC");
  await page.getByLabel("Business address").fill("2200 N Halsted St, Chicago, IL 60614");
  await press(page, "Save");
  await expect(title(page)).toHaveText("Seven steps to your first order");
  for (const day of ["2027-04-16", "2027-04-19"]) await given.clock({ to: `${day}T15:05:00Z` });
  const left = await given.mail(ben.email, "steps_left");
  expect(left.subject).toMatch(/^(Six|Seven) steps left$/);
  await openLink(page, left, "Finish");
  await expect(title(page)).toBeVisible();

  await workAs(page, given, stand.url, "ana", "/leave");
  await press(page, "Give notice");
  await press(page, "Yes, give notice");
  await expect(page.getByText("You gave notice on")).toBeVisible();
  for (const day of ["2027-05-19", "2027-05-31", "2027-06-09", "2027-06-10"])
    await given.clock({ to: `${day}T15:00:00Z` });
  const goodbye = await given.mail(ANA, "goodbye");
  expect(goodbye.subject).toBe("Blue Door Roasters: everything is paid");
});
