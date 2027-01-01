import { openLink } from "../src/letters";
import { GUJI, press, TEAM, title, workAs } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// Emails that nobody pressed a button for: a morning, an evening, the first of a month. Each one is opened by the person
// who got it, and its button leads to where it says (docs/JOBS_AND_MESSAGES.md, part 3). It is Thursday, April 15, 2027.

const ANA = TEAM.ana.email;
const at8 = (day: string) => `${day}T13:05:00Z`;

test("the last day to order from a roaster they follow", { tag: "@s33" }, async ({ page, given, stand }) => {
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

test("a week later: would you buy it again?", { tag: "@s32" }, async ({ page, given, stand }) => {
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

test("a week after a problem: was it all right?", { tag: "@s25" }, async ({ page, given }) => {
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
