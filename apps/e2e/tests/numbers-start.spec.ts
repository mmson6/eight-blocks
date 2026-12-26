import { everyLinkLeads, openLink } from "../src/letters";
import { DOOR, open, press, title, workAs } from "../src/shop";
import { expect, type Given, type Page, test } from "../src/test";

// From nothing to the first answer (Web 18.1 to 18.12): three short steps, a file, and what happens on a Monday. It is
// Thursday, April 15, 2027.

const ANA = "ana@bluedoorroasters.example";
const field = (page: Page, name: string | RegExp) => page.getByLabel(name).filter({ visible: true }).first();
const send = async (
  page: Page,
  given: Given,
  kind: "shopify" | "square" | "roasts",
  from: string,
  until: string,
  also: [string, number][] = [],
) => {
  const { text } = await given.ask<{ text: string }>("file", { kind, from, until, also });
  await page
    .locator('input[type="file"]')
    .setInputFiles({ name: `${kind}.csv`, mimeType: "text/csv", buffer: Buffer.from(text) });
};

test("three steps, and the first answer", { tag: ["@s77", "@s91"] }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await workAs(page, given, stand.url, "ana", "/review");
  await expect(title(page)).toHaveText("Know what you really keep, in five minutes");
  await see("18.1");
  await open(page, "Start");

  await expect(title(page)).toHaveText("What do you pay for a pound of green?");
  await see("18.2");
  // The empty fields are named, nothing is saved, and nothing is guessed.
  await field(page, "A pound of green, Ethiopia Guji Hambela").fill("seven");
  await press(page, "Next");
  await expect(page.getByText("Like $5.40").filter({ visible: true })).toBeVisible();
  await expect(page.getByText("Please look at the fields marked above.")).toBeVisible();
  for (const [name, price] of [
    ["Ethiopia Guji Hambela", "7.40"],
    ["Rwanda Nyamasheke", "6.85"],
    ["House Espresso", "4.65"],
    ["Brazil Cerrado", "4.35"],
    ["Honduras Marcala", "5.55"],
    ["Decaf Peru Cajamarca", "6.60"],
  ] as const) {
    await field(page, `A pound of green, ${name}`).fill(price);
  }
  await press(page, "Next");

  await expect(title(page)).toHaveText("What does the shop cost, even on a slow day?");
  await field(page, /^Rent/).fill("2400");
  await field(page, /^Wages/).fill("360");
  await field(page, /^Power and gas/).fill("285");
  await expect(page.getByText("$978").filter({ visible: true }).first()).toBeVisible();
  await see("18.3");
  await press(page, "Next");

  await expect(title(page)).toHaveText("What did you sell last week?");
  await press(page, "Show me what I kept");
  await expect(page.getByText("Type at least one number. A zero is a number, too.")).toBeVisible();
  await field(page, /^Counter/).fill("1444");
  await field(page, /^Your own website/).fill("881");
  await see("18.4");
  await press(page, "Show me what I kept");

  await expect(title(page)).toHaveText(/^You kept about \$\d+ last week$/);
  await expect(page.getByText("Of each dollar")).toBeVisible();
  await see("18.5");
  await open(page, "Open my first review");
  await expect(title(page)).toHaveText(/^You kept \$\d+ last week$/);
  await expect(page.getByText(/There is one week of numbers so far/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Until then" })).toBeVisible();
  await see("18.10");

  // It is done, and every step can be opened again.
  await page.goto(`${DOOR}/review/start`);
  await expect(title(page)).toHaveText("Your numbers are set up");
  // And it comes by email, once, to whoever may read it.
  await given.clock({ minutes: 20 });
  const mail = await seeMail("5.70", ANA, "week_ready");
  await everyLinkLeads(page, mail);
  await openLink(page, mail, "Weigh one batch, make it exact");
  await expect(page).toHaveURL(new RegExp(`${DOOR}/roasts/weigh$`));
});

test("the last day for the sales tax, and the month that is over", { tag: "@s88" }, async ({
  page,
  given,
  stand,
  seeMail,
}) => {
  await given.ask("business");
  await workAs(page, given, stand.url, "ana", "/review");
  await given.clock({ to: "2027-04-20T14:12:00Z" });
  const tax = await seeMail("5.76", ANA, "tax_date");
  expect(tax.subject).toMatch(/^Sales tax is due today, \$\d+$/);
  await everyLinkLeads(page, tax);
  await openLink(page, tax, "I filed it");
  await expect(title(page)).toBeVisible();

  // Every week of April is typed. On the first Monday of May the whole month is there.
  for (const [week, now] of [
    ["2027-04-12", "2027-04-20T14:20:00Z"],
    ["2027-04-19", "2027-04-26T11:00:00Z"],
    ["2027-04-26", "2027-05-03T11:00:00Z"],
  ] as const) {
    await given.clock({ to: now });
    const saved = await page.request.put(`${stand.url}/v1/roaster/blue-door/numbers/typed-week/${week}`, {
      headers: { origin: stand.url },
      data: { places: { counter: 150_000, website: 90_000, wholesale: 80_000 }, sure: true },
    });
    expect(saved.status()).toBe(200);
  }
  await given.clock({ to: "2027-05-03T12:10:00Z" });
  const month = await seeMail("5.62", ANA, "month_ready");
  await everyLinkLeads(page, month);
  await openLink(page, month, "Open April");
  await expect(title(page)).toContainText("April");
});

test("a blend, whose parts are one hundred percent", { tag: "@s77" }, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", "/review/start/beans");
  await page
    .getByRole("link", { name: /^It is a blend/ })
    .filter({ visible: true })
    .nth(2)
    .click();
  await expect(title(page)).toHaveText("What is in House Espresso?");
  const names = page.getByLabel("What it is called");
  await names.nth(0).fill("Brazil Cerrado");
  await names.nth(1).fill("Sumatra Mandheling");
  await page.getByLabel("Part", { exact: true }).nth(1).fill("30");
  await press(page, "Save");
  await expect(page.getByText(/Together 90%/)).toBeVisible();
  await expect(title(page)).toHaveText("What is in House Espresso?");
  await page.getByLabel("Part", { exact: true }).nth(1).fill("40");
  await see("18.2");
  await press(page, "Save");
  await expect(title(page)).toHaveText("What do you pay for a pound of green?");
  await expect(
    page
      .getByText(/60% Brazil, 40% Sumatra/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test("a file from the store: a name we do not know, and the same file twice", async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("costs");
  await workAs(page, given, stand.url, "ana", "/review/files/new");
  await expect(title(page)).toHaveText("Upload your orders");
  await page.locator('input[type="file"]').setInputFiles({
    name: "photo.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]),
  });
  await expect(page.getByText(/^This is a picture/)).toBeVisible();
  await send(page, given, "shopify", "2027-04-05", "2027-04-11", [["Staff Pick 12oz", 20]]);
  await expect(title(page)).toHaveText(/^\d+ orders found$/);
  await expect(page.getByRole("heading", { name: "One name we do not know" })).toBeVisible();
  await page.getByRole("button", { name: /^Add \d+ orders$/ }).click();
  await expect(page.getByText("Say what it is.")).toBeVisible();
  await page.getByLabel("Staff Pick 12oz").selectOption({ label: "Leave it out" });
  await see("18.7");
  await page.getByRole("button", { name: /^Add \d+ orders$/ }).click();
  await expect(title(page)).toHaveText(/last week$/);

  await page.goto(`${DOOR}/review/files/new?place=website`);
  await send(page, given, "shopify", "2027-04-05", "2027-04-11", [["Staff Pick 12oz", 20]]);
  await expect(page.getByText(/^All \d+ orders were here already$/)).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add/ })).toHaveCount(0);
  await press(page, "Close");
  await expect(title(page)).toHaveText("Where your numbers come from");
});

test("a file whose columns nobody knows", async ({ page, given, stand }) => {
  await workAs(page, given, stand.url, "ana", "/review/files/new?place=wholesale");
  await page.locator('input[type="file"]').setInputFiles({
    name: "ours.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Tag,Sorte,Beutel,Kosten\n2027-04-06,House Espresso 12 oz,2,18.00\n"),
  });
  await expect(title(page)).toHaveText("One more thing about your file");
  const column = (name: string) => page.getByLabel(`Column for “${name}”`).filter({ visible: true });
  await column("The day").selectOption("Tag");
  await expect(column("The day")).toHaveValue("Tag");
  await column("Coffee").selectOption("Sorte");
  await expect(page.getByText(/Which column is “The amount”/)).toBeVisible();
  await column("Price of one").selectOption("Kosten");
  await expect(title(page)).toHaveText("1 order found");
  await expect(page.getByRole("button", { name: "Add 1 order" })).toBeVisible();
});

test("Monday: a number is missing, and one that looks like a slip", { tag: ["@s78", "@s91"] }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await given.ask("business");
  await given.clock({ to: "2027-04-19T12:05:00Z" });
  await seeMail("5.71", ANA, "number_missing");
  await workAs(page, given, stand.url, "ana", "/review");
  await expect(
    page
      .getByText(/is missing|are missing/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await see("18.11");

  await page.goto(`${DOOR}/review/week`);
  await expect(title(page)).toHaveText("Last week, in a few numbers");
  await field(page, /^Counter/).fill("150");
  await field(page, /^Your own website/).fill("900");
  await field(page, /^Wholesale/).fill("800");
  await field(page, "In the bank this morning").fill("5400");
  await see("18.8");
  await press(page, "Save and see my week");
  await expect(page.getByText(/Counter: you typed \$150\. Usually it is about/)).toBeVisible();
  await field(page, /^Counter/).fill("1500");
  await press(page, "Save and see my week");
  await expect(title(page)).toHaveText(/^You kept \$[\d,]+ last week$/);
  await given.clock({ minutes: 10 });
  await seeMail("5.59", ANA, "week_ready");
});

test("drinks help to pay the rent", { tag: "@s77" }, async ({ page, given, stand, see }) => {
  await given.ask("business");
  await workAs(page, given, stand.url, "ana", "/review/drinks");
  await field(page, "Drinks and food last week").fill("5120");
  await expect(page.getByText("$3,584").filter({ visible: true }).first()).toBeVisible();
  await see("18.12");
  await press(page, "Save");
  await expect(title(page)).toHaveText(/^You kept \$4,\d+ last week$/);
  await expect(page.getByText("Drinks and food").filter({ visible: true }).first()).toBeVisible();
});

test("where the numbers come from, and whom we tell", { tag: "@s92" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await given.ask("business");
  // Our apps at these companies are not approved yet, as on the first day.
  await given.ask("cannotConnect");
  await workAs(page, given, stand.url, "ana", "/review/sources");
  await see("18.6");
  await field(page, "A card at your counter").fill("a lot");
  await press(page, "Save");
  await expect(page.getByText("Write it like 2.6% + 15¢.")).toBeVisible();
  await field(page, "A card at your counter").fill("2.7% + 10¢");
  await press(page, "Save");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await press(page, "Tell me when: Square");
  await expect(page.getByText("We will tell you")).toBeVisible();
  const look = page.getByRole("switch", { name: /^Let one of us look/ });
  await look.click();
  await expect(page.getByText(/We can look until 9:00 pm today/)).toBeVisible();
  const told = await seeMail("5.72", ANA, "you_let_us_look");
  expect(told.text).toContain("9:00 pm");
  await everyLinkLeads(page, told);

  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download everything" }).click();
  expect((await waiting).suggestedFilename()).toMatch(/\.zip$/);

  await open(page, "Alerts");
  await expect(title(page)).toHaveText("What should we tell you?");
  await page.getByRole("switch", { name: /^A regular has gone quiet/ }).click();
  await expect(page.getByRole("switch", { name: /^A regular has gone quiet/ })).toBeChecked();
  await see("18.9");
});
