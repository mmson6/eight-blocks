import { openLink } from "../src/letters";
import { CEDAR, DOOR, GUJI, press, TEAM, title, workAs } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// Emails that nobody pressed a button for: a morning, an evening, the first of a month. Each one is opened by the person
// who got it, and its button leads to where it says (docs/JOBS_AND_MESSAGES.md, part 3). It is Thursday, April 15, 2027.

const ANA = TEAM.ana.email;
const at8 = (day: string) => `${day}T13:05:00Z`;
const at10 = (day: string) => `${day}T15:05:00Z`;
const BEN = "ben@halsted-street.example";
const LISTING = "halsted-street-coffee";

test("the last day to order from a roaster they follow", { tag: "@s33" }, async ({
  page,
  given,
  stand,
  seeMail,
}) => {
  const rwanda = { table: "product", where: { slug: "rwanda-nyamasheke" } };
  await given.ask("change", { ...rwanda, set: { on_sale_until: "2027-04-22" } });
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.goto("/chicago/roasters/blue-door");
  await press(page, /^Follow/);
  await expect(page.getByRole("button", { name: /^Follow/ })).toHaveAttribute("aria-pressed", "true");
  await given.clock({ to: at8("2027-04-19") });
  const mail = await seeMail("5.10", DANA, "roast_day");
  expect(mail.subject).toBe("Blue Door roasts tomorrow. Order by 6:00 pm today");
  expect(mail.text).toContain("It is the last roast of Rwanda Nyamasheke.");
  await openLink(page, mail, "Order for tomorrow");
  await expect(title(page)).toHaveText("Blue Door Roasters");
  await openLink(page, mail, "Stop these emails");
  await expect(page.getByRole("button", { name: /^Stop/ }).first()).toBeVisible();
});

test("a coffee is back that somebody waited for", { tag: "@s33" }, async ({ page, given, seeMail }) => {
  const guji = { table: "product", where: { slug: "ethiopia-guji-hambela" } };
  await given.ask("change", { ...guji, set: { sale_state: "sold_out" } });
  await page.goto("/chicago/coffee/blue-door/ethiopia-guji-hambela");
  await page.getByLabel("Email").fill("sam@example.com");
  await page.getByRole("button", { name: "Tell me when it is back" }).click();
  await expect(title(page)).toHaveText("We will tell you.");
  await given.ask("change", { ...guji, set: { sale_state: "on_sale" } });
  await given.clock({ to: at8("2027-04-16") });
  const mail = await seeMail("5.18", "sam@example.com", "coffee_news");
  expect(mail.subject).toBe("Ethiopia Guji Hambela is back at Blue Door");
  await openLink(page, mail, "See it");
  await expect(title(page)).toHaveText("Ethiopia Guji Hambela");
  await expect(page.getByRole("button", { name: /^Add to bag/ })).toBeVisible();
});

test("a week later: would you buy it again?", { tag: "@s32" }, async ({ page, given, stand, seeMail }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  // They follow the roaster since they bought there. The last day to order goes first, the question a morning later.
  for (const day of ["2027-04-28", "2027-04-29"]) await given.clock({ to: at8(day) });
  const mail = await seeMail("5.11", DANA, "buy_it_again");
  await openLink(page, mail, "Yes");
  await expect(title(page)).toHaveText("Would you buy this again?");
  // The email has already said yes. It counts with the button here.
  await expect(page.getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
});

test("a week after a problem: was it all right?", { tag: "@s25" }, async ({ page, given, seeMail }) => {
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  await given.ask("report", { number, kind: "missing_bag", wants: "refund" });
  await given.clock({ to: at8("2027-04-28") });
  const mail = await seeMail("5.67", DANA, "was_it_all_right");
  // Nobody is signed in: the link in the email opens this one order.
  await openLink(page, mail, "Not really");
  await expect(title(page)).toHaveText("Did we get it right?");
  await expect(page.getByRole("button", { name: "Not really" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("What is still not right?").fill("The money has not come yet.");
  await press(page, "Send");
  await expect(title(page)).toHaveText("Talking with us");
  await expect(page.getByText("The money has not come yet.")).toBeVisible();
});

test("shops: one email for each order, or one a day", { tag: "@s65" }, async ({
  page,
  given,
  stand,
  seeMail,
}) => {
  await given.order({ lines: [{ coffee: GUJI }] });
  await seeMail("5.12", ANA, "shop_new_order");
  await workAs(page, given, stand.url, "ana");
  await page.goto(`${DOOR}/team`);
  await page.getByRole("switch", { name: /^One email a day/ }).click();
  await given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] });
  await given.clock({ to: "2027-04-15T23:20:00Z" });
  const daily = await given.mail(ANA, "orders_of_the_day");
  expect(daily.subject).toBe("Two new orders today");
  await openLink(page, daily, "Open today");
  await expect(page).toHaveURL(new RegExp(`${DOOR}$`));
});

test("two bags wait for the third day, and whoever wants to hears of it", { tag: "@s66" }, async ({
  page,
  given,
  stand,
}) => {
  const orders = [];
  for (const [name, email] of [
    ["Dana Kim", DANA],
    ["Lee Park", "lee@example.com"],
  ] as const)
    orders.push(await given.order({ email, name, lines: [{ coffee: GUJI }] }));
  for (const { number } of orders) await given.until(number, "ready");
  await given.clock({ to: at8("2027-04-24") });
  const mail = await given.mail(ANA, "pickups_wait");
  expect(mail.subject).toBe("Two pickups are still waiting");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, mail, "Open the list");
  await expect(page.getByText(/waiting 3 days|Waiting for pickup/).first()).toBeVisible();
  await openLink(page, mail, "Change it");
  const wants = page.getByRole("switch", { name: /^Pickup waiting 3 days/ });
  await expect(wants).toBeChecked();
  await wants.click();
  await expect(wants).not.toBeChecked();
});

test("the evening before a roast, and a roast that nobody confirmed", { tag: ["@s65", "@s67"] }, async ({
  page,
  given,
  stand,
  seeMail,
}) => {
  await given.order({ lines: [{ coffee: GUJI }] });
  await given.clock({ to: "2027-04-19T23:05:00Z" });
  const before = await seeMail("5.35", ANA, "before_roast");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, before, "Open the roast plan");
  await expect(title(page)).toContainText("Tue, Apr 20");
  await given.clock({ to: "2027-04-21T15:05:00Z" });
  const asked = await seeMail("5.79", ANA, "did_you_roast");
  expect(asked.subject).toMatch(/customer waits for the word$/);
});

test("a license that runs out, and what happens without a new one", { tag: "@s52" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await given.ask("license", { shop: "blue-door", until: "2027-05-20" });
  await given.clock({ to: "2027-04-21T15:00:00Z" });
  const soon = await seeMail("5.26", ANA, "license_ends");
  expect(soon.subject).toBe("Your food license runs out on May 20");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, soon, "Send the new license");
  await expect(title(page)).toBeVisible();
  await see("6.11");
  await given.clock({ to: "2027-05-21T15:00:00Z" });
  await seeMail("5.33", ANA, "orders_held");
  await workAs(page, given, stand.url, "ana");
  await expect(page.getByText(/^Your food license ended on Thu, May 20/)).toBeVisible();
});

test("the time as an early partner ends", async ({ page, given, stand, seeMail }) => {
  await given.ask("feesUntil", { shop: "blue-door", until: "2027-05-20" });
  await given.clock({ to: at10("2027-04-19") });
  const mail = await seeMail("5.27", ANA, "fee_changes");
  expect(mail.subject).toBe("Your time as an early partner ends on May 19");
  await workAs(page, given, stand.url, "ana");
});

test("the yearly form", { tag: ["@s70", "@s90"] }, async ({ page, given, stand, seeMail }) => {
  for (const who of ["a", "b", "c", "d"]) {
    await given.order({ email: `${who}@example.com`, lines: [{ coffee: GUJI, size: "2 lb", quantity: 5 }] });
  }
  await given.clock({ to: "2028-02-01T16:05:00Z" });
  const mail = await seeMail("5.31", ANA, "tax_form_ready");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, mail, "Open the yearly statement");
  await expect(title(page)).toContainText("2027");
});

test("a customer went to the bank", { tag: "@s98" }, async ({ page, given, stand, seeMail }) => {
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  await given.ask("dispute", { number });
  const mail = await seeMail("5.32", ANA, "card_dispute");
  expect(mail.text).toContain("You do not need to do anything, and your payout does not change.");
  await workAs(page, given, stand.url, "ana");
  await openLink(page, mail, "See the order");
  await expect(page.getByText(number).first()).toBeVisible();
});

test("a set-up that stopped halfway", { tag: "@s49" }, async ({ page, given, stand, seeMail }) => {
  await given.ask("asks", { listing: LISTING, email: BEN, name: "Ben Cole", says: "owner" });
  await given.ask("claim", { listing: LISTING });
  await given.signedIn(page.context(), stand.url, { email: BEN, name: "Ben Cole" });
  await page.goto(`/roaster/${LISTING}/open/agreement`);
  await page.getByLabel(/^I can sign for/).check();
  await page.getByLabel("Type your name to sign").fill("Ben Cole");
  await press(page, "Sign");
  await expect(title(page)).toHaveText("One of seven done");
  for (const day of ["2027-04-16", "2027-04-20"]) await given.clock({ to: at10(day) });
  const mail = await seeMail("5.39", BEN, "steps_left");
  await given.signedIn(page.context(), stand.url, { email: BEN, name: "Ben Cole" });
  await openLink(page, mail, "Finish");
  await expect(title(page)).toBeVisible();
});

test("a listed roastery hears how many looked, until it says stop", { tag: "@s47" }, async ({
  page,
  given,
  seeMail,
}) => {
  await page.goto(`/chicago/roasters/${LISTING}`);
  await expect(title(page)).toHaveText("Halsted Street Coffee");
  await expect
    .poll(async () => (await given.ask<{ kinds: string[] }>("listingEvents", { shop: LISTING })).kinds)
    .toContain("view");
  await given.clock({ to: at8("2027-05-01") });
  const mail = await seeMail("5.14", "hello@halsted-street.example", "how_many_looked");
  expect(mail.subject).toBe("1 person looked at your page in April");
  await openLink(page, mail, "Claim it");
  await expect(title(page)).toBeVisible();
  await openLink(page, mail, "Remove my page");
  await expect(page.getByRole("radio", { name: /want the page removed/ })).toBeChecked();
});

test("the accountant is invited to the books", { tag: "@s71" }, async ({ page, given, stand, seeMail }) => {
  await workAs(page, given, stand.url, "theo");
  await page.goto(`${CEDAR}/team`);
  await page.getByLabel("Email", { exact: true }).fill("nina@numbers.example");
  await page.getByLabel("Can do").selectOption({ label: "Accountant" });
  await press(page, "Send an invite");
  const mail = await seeMail("5.65", "nina@numbers.example", "team_invite");
  await page.context().clearCookies();
  await openLink(page, mail, "Open the books");
  await expect(title(page)).toBeVisible();
});
