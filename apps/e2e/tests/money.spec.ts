import { readFile } from "node:fs/promises";
import { countPrints, DOOR, GUJI, open, press, RWANDA, title, workAs } from "../src/shop";
import { fillCard } from "../src/shopping";
import { expect, type Given, test } from "../src/test";

// The money of a shop, week by week (Web 9.1, 9.2). Bags roasted on Tuesday, April 20 are handed over on the day after.

/** Six in the morning on Wednesday, April 28, and an hour later the emails. */
const MONEY_LEAVES = "2027-04-28T11:05:00Z";
const MAILS_LEAVE = "2027-04-28T12:05:00Z";
const ANA = "ana@bluedoorroasters.example";

async function aWeek(given: Given) {
  const first = await given.order({ email: "dana@example.com", name: "Dana Kim", lines: [{ coffee: GUJI }] });
  const own = await given.ask<{ number: string }>("order", {
    email: "priya@example.com",
    name: "Priya Shah",
    own: true,
    lines: [{ coffee: RWANDA }],
  });
  await given.until(first.number, "handed_over");
  await given.until(own.number, "handed_over");
  return first.number;
}

test("a week is paid, and the statement explains every cent", { tag: "@s70" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  const prints = await countPrints(page);
  await aWeek(given);
  await workAs(page, given, stand.url, "ana", "/payouts");
  await expect(page.getByText("Next, on Fri, Apr 30")).toBeVisible();
  await expect(page.getByText("Your first payout stands here")).toBeVisible();

  await given.clock({ to: MONEY_LEAVES });
  await given.clock({ to: MAILS_LEAVE });
  const mail = await seeMail("5.13", ANA, "payout_sent");
  await page.reload();
  await expect(page.getByText("On its way")).toBeVisible();
  await expect(page.getByText(/Arrives Fri, Apr 30, in the account ending 2207/)).toBeVisible();
  await see("9.1");

  await page.getByRole("link", { name: "Open Apr 19 to 25", exact: true }).filter({ visible: true }).click();
  await expect(title(page)).toHaveText("Apr 19 to 25, 2027");
  const sum = /^\$[\d.]+/.exec(
    (await page.getByText(/to the account ending 2207 on Fri, Apr 30/).textContent()) ?? "",
  )?.[0];
  expect(mail.html).toContain(sum ?? "nothing");
  await expect(page.getByText("Dana K.").filter({ visible: true }).first()).toBeVisible();
  await expect(
    page
      .getByText(/your customer/i)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
  await see("9.2");
  await press(page, "Print");
  expect(await prints()).toBe(1);

  const waiting = page.waitForEvent("download");
  await page.getByRole("link", { name: "CSV", exact: true }).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toBe("blue-door-payout-2027-04-19-to-2027-04-25.csv");
  const text = await readFile(await file.path(), "utf8");
  expect(text).toContain("Dana K.");
  expect(text.trim().split("\r\n")).toHaveLength(4);
  expect(text).toContain((sum ?? "").slice(1));

  // Whoever is signed out by now signs in first, and does not keep that page under the name of the file.
  await page.context().clearCookies();
  await page.getByRole("link", { name: "CSV", exact: true }).click();
  await expect(page).toHaveURL(/\/signin\?next=/);
});

test("the year for the accountant, who sees no names and cannot send money", async ({
  page,
  given,
  stand,
  see,
}) => {
  await aWeek(given);
  await given.clock({ to: MONEY_LEAVES });
  await workAs(page, given, stand.url, "ana", "/payouts");
  await open(page, /^Open 2027/);
  await expect(title(page)).toHaveText("2027, month by month");
  await expect(page.getByText("Blue Door Roasters LLC")).toBeVisible();
  await expect(page.getByText("April").filter({ visible: true }).first()).toBeVisible();
  await see("9.1");

  // Staff finds no such page.
  await given.signedIn(page.context(), stand.url, { email: "jamie@bluedoorroasters.example" });
  await page.goto(`${DOOR}/payouts`);
  await expect(title(page)).toHaveText("There is no page here.");
});

test("what a business paid has a name of its own: in the letter, in the list and in the year", async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("wholesale");
  await given.signedIn(page.context(), stand.url, { email: "sam@fullertonstudio.example" });
  await page.goto("/business/fullerton-studio/invoices");
  await open(page, "Pay now: April 2027, so far, Blue Door");
  await fillCard(page);
  await press(page, "Pay $62.93");
  await expect(page.getByText("Paid Thu, Apr 15 by card")).toBeVisible();
  await page.context().clearCookies();
  await aWeek(given);
  // Nobody had a bag of theirs in the week before. The invoice comes alone.
  const mail = await given.mail(ANA, "payout_sent");
  expect(mail.text).toContain("Invoices that businesses paid, less our part: $53.68");
  expect(mail.text).not.toContain("Coffee sold");
  await given.clock({ to: MONEY_LEAVES });
  await workAs(page, given, stand.url, "ana", "/payouts");
  await expect(page.getByText("$53.68").filter({ visible: true }).first()).toBeVisible();
  await see("9.1");
  await open(page, /^Open 2027/);
  await expect(title(page)).toHaveText("2027, month by month");
  // The sum of what reached the bank, on a phone, too. Not the one of the last column.
  await expect(page.getByText("$92.44").filter({ visible: true })).toHaveCount(2);
  await see("9.1");
});

test("the bank sends it back", { tag: "@s70" }, async ({ page, given, stand, see, seeMail }) => {
  await aWeek(given);
  await given.ask("shopBank", { shop: "blue-door", last4: "0000" });
  await given.clock({ to: MONEY_LEAVES });
  await given.clock({ to: MAILS_LEAVE });
  await seeMail("5.34", ANA, "payout_failed");
  await workAs(page, given, stand.url, "ana", "/payouts");
  await expect(page.getByText(/^Your bank sent \$[\d.]+ back$/)).toBeVisible();
  await expect(page.getByText(/The bank account has been closed/)).toBeVisible();
  await see("9.1");
  // It leaves a second time, and the same bank says no again.
  await press(page, "Send it again");
  await expect
    .poll(async () => (await given.mails(ANA)).filter((m) => m.template === "payout_failed").length)
    .toBe(2);
  await page.reload();
  await expect(page.getByText(/^Your bank sent \$[\d.]+ back$/)).toBeVisible();
  // Another account gets it by itself.
  await given.ask("shopBank", { shop: "blue-door", last4: "7741" });
  await page.reload();
  await expect(page.getByText(/in the account ending 7741/)).toBeVisible();
  await expect(page.getByText(/^Your bank sent/)).toHaveCount(0);
});

test("a manager reads the money, and only an owner may change the bank", async ({ page, given, stand }) => {
  await aWeek(given);
  await given.ask("shopBank", { shop: "blue-door", last4: "0000" });
  await given.clock({ to: MONEY_LEAVES });
  await workAs(page, given, stand.url, "mia", "/payouts");
  await expect(page.getByText("An owner can change the bank.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Send it again" })).toHaveCount(0);
});
