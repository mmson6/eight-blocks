import { only } from "../src/lists";
import { expect, type Given, shopTablet, test, workAs } from "../src/roasters";
import { GUJI } from "../src/shop";

// What went wrong, with the app for roasteries (docs/FLOWS.md, situations 71 to 76). Two people have written: one is helped already, and one
// question only the shop can answer.

const guji = { lines: [{ coffee: GUJI }] };
async function twoReports(given: Given): Promise<void> {
  const lena = await given.order({ ...guji, email: "lena@example.com", name: "Lena Fischer" });
  const noor = await given.order({ ...guji, email: "noor@example.com", name: "Noor Haddad" });
  const nora = await given.order({ ...guji, email: "nora@example.com", name: "Nora Tran" });
  for (const o of [lena, nora, noor]) await given.until(o.number, "handed_over");
  await given.ask("report", {
    number: lena.number,
    kind: "missing_bag",
    wants: "new_bag",
    note: "There was one bag in it, and I paid for two.",
  });
  await given.ask("report", {
    number: noor.number,
    kind: "given_to_someone_else",
    note: "I was not there on that day.",
  });
}

test("a question with a deadline, answered with one tap", { tag: ["@s73"] }, async ({ phone, given }) => {
  await twoReports(given);
  await workAs(phone, "mia", "/problems");
  await expect(phone.text("Who picked up Noor’s bag?")).toBeVisible();
  await expect(phone.text("A bag was missing")).toBeVisible();
  await phone.see("7.1");
  if (!phone.isTablet) await phone.press(/^Who picked up Noor’s bag\?/);
  await expect(phone.title("Who picked up Noor’s bag?")).toBeVisible();
  await expect(phone.text(/^Nora T\. picked up at /)).toBeVisible();
  await expect(phone.text("Almost the same name, on that day")).toBeVisible();
  await phone.see("7.2");
  await phone.press(/has it/);
  await phone.type("What do you remember about Noor?", "Black coat, and a dog.");
  await phone.press("Go back");
  await phone.press("Yes, it is here");
  await expect(phone.text("Thank you. We tell Noor that it is at your counter.")).toBeVisible();
  await phone.open("/problems");
  await expect(phone.text("Somebody else picked it up")).toBeVisible();
  await expect(phone.text(/^Answer by/)).toHaveCount(0);
});

test("solved for the customer already: that is right, or not", { tag: ["@s72", "@s74"] }, async ({
  phone,
  given,
}) => {
  await twoReports(given);
  await workAs(phone, "ana", "/problems");
  await phone.press(/^A bag was missing/);
  await expect(phone.title("A bag was missing.")).toBeVisible();
  await expect(phone.text("Lena gets a new bag")).toBeVisible();
  await phone.see("7.3");
  await phone.press("I disagree");
  await expect(phone.page.getByRole("dialog", { name: "I disagree" })).toBeVisible();
  await phone.type("What happened", "Two bags were in the box. We have a photo of it.");
  await phone.see("7.4");
  await phone.press("Send it");
  await expect(phone.text("Thank you. A person reads both sides again.")).toBeVisible();
  await expect(phone.text(/^You disagreed: “Two bags were in the box/)).toBeVisible();
});

test("one of their own, and what the pattern says", { tag: ["@s76"] }, async ({ phone, given }) => {
  await twoReports(given);
  await workAs(phone, "ana", "/problems");
  await phone.press("Something went wrong here");
  await expect(phone.page.getByRole("dialog", { name: "At your own counter" })).toBeVisible();
  await phone.pick("Bag leaked or torn");
  await phone.pick("Guji Hambela");
  await phone.pick("Money back");
  await expect(phone.page.getByLabel("How much")).toHaveValue("22.00");
  await phone.see("7.5");
  await phone.press("Save");
  await expect(phone.text("Thank you. It counts in your pattern.")).toBeVisible();
  await expect(phone.text("Bag leaked or torn")).toBeVisible();
  await phone.press(/What the pattern says/);
  await expect(phone.text(/^problems in /)).toBeVisible();
  await expect(phone.text("What people taste")).toBeVisible();
  await phone.see("7.6");
});

test("the tablet at the counter asks, because whoever stands there sees the shelf", {
  annotation: only("A question of a customer is answered where the shelf is."),
  tag: ["@s73"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "A shop has a tablet for this");
  await twoReports(given);
  await shopTablet(phone, browser, given, { place: "counter", path: "/problems" });
  await expect(phone.text(/^This tablet asks/)).toBeVisible();
  await expect(phone.text("A bag was missing")).toHaveCount(0);
  await phone.press("Somebody else has it");
  await expect(phone.text("Thank you. Noor gets a new bag.")).toBeVisible();
  await expect(phone.text("Nothing waits for an answer here.")).toBeVisible();
});
