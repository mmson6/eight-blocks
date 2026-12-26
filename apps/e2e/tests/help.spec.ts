import { DANA, expect, test } from "../src/test";

// How it works, help, the policies, a concern, and what stands there when nothing works (Web group 11).

test("how it works, with one real bag", async ({ page, see }) => {
  await page.goto("/how-it-works");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "From the roaster to you, with a date on every step",
  );
  await expect(
    page.getByText("Here is one bag of Colombia Pink Bourbon from Cedar & Sons Coffee."),
  ).toBeVisible();
  const steps = page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 2 }) });
  await expect(steps).toHaveText([
    /^Thu, Apr 156:00 pmYou order/,
    /^Fri, Apr 16They roast/,
    /^Sat, Apr 179:00 amYou pick it up/,
    /^Apr 23 to May 14It tastes best/,
  ]);
  await expect(page.getByText("The carrier’s rate, per roaster. Illinois only for now.")).toBeVisible();
  await expect(page.getByText("$3.00 off at every roaster you try for the first time.")).toBeVisible();
  await see("11.1");
  await page.getByRole("link", { name: "See what is ready now" }).click();
  await expect(page).toHaveURL(/\/chicago\/coffee\?when=ready$/);
});

test("help: a question opens, and a letter without an account is answered by email", { tag: "@s40" }, async ({
  page,
  see,
  given,
}) => {
  await page.goto("/help");
  await expect(page.getByText("For most coffees, one to four weeks after the roast date.")).toBeVisible();
  await expect(page.getByText("Say the name on the order.")).toBeHidden();
  await page.getByText("Do I need a code?").click();
  await expect(page.getByText("Say the name on the order.")).toBeVisible();
  await see("11.2");

  const send = page.getByRole("button", { name: "Send" });
  await send.click();
  await expect(page.getByText("Type your email, like name@example.com.")).toBeVisible();
  await page.getByLabel("Email").fill("lee@example.com");
  await send.click();
  await expect(page.getByText("Tell us how we can help.")).toBeVisible();
  await page.getByLabel("How can we help?").fill("Do you ship to Oak Park?");
  await send.click();
  await expect(page.getByText("Thank you. We have it. The answer goes to lee@example.com.")).toBeVisible();

  await given.ask("weAnswer", { email: "lee@example.com", body: "Yes, everywhere in Illinois." });
  const mail = await given.mail("lee@example.com", "our_answer");
  expect(mail.text).toContain("Yes, everywhere in Illinois.");
  expect(mail.text).toContain("Write back by answering this email.");
});

test("help, signed in: question and answer stay on one page", { tag: "@s40" }, async ({
  page,
  see,
  given,
  context,
  baseURL,
}) => {
  await given.signedIn(context, baseURL ?? "", { email: DANA, name: "Dana Kim" });
  await page.goto("/help");
  await expect(page.getByLabel("Email")).toBeHidden();
  await page.getByLabel("How can we help?").fill("Can I change the name on my account?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(/\/help\/talk$/);
  await expect(page.getByText("Can I change the name on my account?")).toBeVisible();
  await expect(page.getByText(/^A person answers by /)).toBeVisible();

  await given.ask("weAnswer", { email: DANA, body: "Yes, under Account.", close: true });
  await expect(page.getByText("Yes, under Account.")).toBeVisible({ timeout: 12_000 });
  // It is solved. The next question starts a new conversation, and the old one stays below.
  await given.clock({ minutes: 1 });
  await page.getByLabel("Ask something new").fill("Thank you. And my birthday?");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("list", { name: "Conversation" })).toHaveText([
    /And my birthday/,
    /under Account/,
  ]);
  await expect(page.getByRole("heading", { name: "From Thu, Apr 15" })).toBeVisible();
  await see("3.35");
});

test("the four policies, one next to the other", async ({ page, see }) => {
  await page.goto("/refunds");
  await expect(page.getByText("Applies from Jan 4, 2027")).toBeVisible();
  await expect(
    page.getByText("It could make someone ill", { exact: true }).filter({ visible: true }),
  ).toBeVisible();
  await see("11.3");
  const all = page.getByRole("navigation", { name: "Policies" });
  await all.getByRole("link", { name: "Terms" }).click();
  await expect(page.getByRole("heading", { name: "Who sells the coffee" })).toBeVisible();
  await expect(page.getByText("PO Box 100, Chicago, IL 60647.")).toBeVisible();
  await see("11.9");
  await all.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await expect(all.getByRole("link", { name: "Privacy" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("7 years, because of tax law. Then without your name")).toBeVisible();
  await expect(page.getByRole("link", { name: "(312) 555-0190" })).toHaveAttribute(
    "href",
    "tel:+13125550190",
  );
  await see("11.10");
  await all.getByRole("link", { name: "Shipping and pickup" }).click();
  await expect(page.getByText("Within Illinois, by USPS, at the carrier’s price.")).toBeVisible();
  await see("11.11");
});

test("a concern about a roastery reaches us, not them", { tag: "@s40" }, async ({ page, see, given }) => {
  await page.goto("/chicago/roasters/blue-door");
  await page.getByRole("link", { name: "Report a concern" }).click();
  await expect(page.getByText("About Blue Door Roasters.")).toBeVisible();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Choose what it is about.")).toBeVisible();
  await page.getByRole("radio", { name: "The roast date is not true" }).check();
  await page.getByLabel("What did you see?").fill("The sticker says Apr 12, the bag below it says Mar 2.");
  await see("11.8");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByRole("heading", { name: "Thank you. We have it." })).toBeVisible();
  await see("11.12");
  const alarms = await given.ask<{ title: string }[]>("alarms");
  expect(alarms.map((a) => a.title)).toContain("A concern about Blue Door Roasters");
  await page.getByRole("link", { name: "Back to Blue Door" }).click();
  await expect(page).toHaveURL(/\/chicago\/roasters\/blue-door$/);
});

test("nothing behind the website answers", { tag: ["@s41", "@s100"] }, async ({ page, see, given }) => {
  await given.down(true);
  await page.goto("/help");
  await expect(page.getByRole("heading", { name: "Hereabouts is not working right now" })).toBeVisible();
  await expect(page.getByText("show the roaster your receipt email")).toBeVisible();
  await see("11.6");
  await given.down(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
});

test("a mistake of ours, and the page that loads again", { tag: "@s41" }, async ({ page, given }) => {
  await given.down(true, true);
  await page.goto("/help");
  await expect(page.getByRole("heading", { name: "This did not load." })).toBeVisible();
  await expect(page.getByText("Your bag and your orders are safe.")).toBeVisible();
  // Still broken: the same page, and nothing that looks like an answer.
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: "This did not load." })).toBeVisible();
  await given.down(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
});
