import { only } from "../src/lists";
import { byAnother, expect, shopTablet, TEAM, test, workAs } from "../src/roasters";
import { GUJI } from "../src/shop";

// Behind the name of the shop: pausing, days off, pickup, the team, its tablets, and the pages of the website (docs/FLOWS.md, 47, 66, 71, 125,
// 127, 135).

const DANA = { email: "dana@example.com", name: "Dana Kim" };

test("no new orders for a while, and on again", { tag: ["@s66"] }, async ({ phone, given }) => {
  await given.order({ ...DANA, lines: [{ coffee: GUJI }] });
  await workAs(phone, "ana", "/shop");
  await expect(phone.text(phone.isTablet ? "Orders" : "Takes orders").first()).toBeVisible();
  await phone.see("8.1");
  if (phone.isTablet) await phone.press(/^Orders/);
  else await phone.press("Pause");
  await expect(phone.title(phone.isTablet ? "Takes orders" : "Pause new orders")).toBeVisible();
  await phone.pick(/^Until I turn it on/);
  await phone.type("Your customers see", "The grinder is at the doctor. Back soon!");
  await phone.see("8.2");
  await phone.press("Pause");
  await expect(phone.text(/^No new orders/).first()).toBeVisible();
  // It gets an end, and nobody has to take orders for a moment for that.
  await phone.press("Change the day");
  if (!phone.isTablet) await phone.press("Change the day");
  await expect(phone.title("Change your break")).toBeVisible();
  await phone.pick(/^Until a day/);
  await phone.press(/^Pause until /);
  await expect(phone.text(/^No new orders until /).first()).toBeVisible();
  await phone.press(phone.isTablet ? /^Take orders again/ : "Turn on");
  await expect(phone.text("Takes orders").first()).toBeVisible();
});

test("days off, and what they change for people who have paid", { tag: ["@s66"] }, async ({
  phone,
  given,
}) => {
  await given.order({ ...DANA, lines: [{ coffee: GUJI }] });
  await workAs(phone, "ana", "/shop/days-off");
  await expect(phone.title("Days off")).toBeVisible();
  await phone.press(/^First day/);
  await phone.pick(/^The first day off is .*April 22/);
  await phone.pick(/^The last day off is .*April 24/);
  await expect(phone.text("What changes")).toBeVisible();
  await phone.type("Your customers see", "We are at a wedding.");
  await phone.see("8.3");
  await phone.press("Close on these days");
  await expect(phone.text(/Apr\s22 to Sat, Apr\s24$/).first()).toBeVisible();
});

test("when they are open, and what people see before they come", { tag: ["@s47"] }, async ({ phone }) => {
  await workAs(phone, "mia", "/shop/pickup");
  await expect(phone.title("Pickup")).toBeVisible();
  await phone.type("What people see before they come", "At the end of the bar. No need to stand in line.");
  await phone.page.getByRole("switch", { name: "Ask for the code each time" }).click();
  await expect(phone.page.getByRole("switch", { name: "Ask for the code each time" })).toBeChecked();
  await phone.see("8.4");
  await phone.press(/^Print a sign for this place/);
  await expect
    .poll(() =>
      phone.page.evaluate(
        () => (window as unknown as { printed?: { html: string }[] }).printed?.at(-1)?.html ?? "",
      ),
    )
    .toContain("Show us your code.");
  await phone.press(/^Wednesday to Sunday/);
  await expect(phone.page.getByRole("dialog", { name: "Hours" })).toBeVisible();
  for (const day of ["Wednesday", "Thursday", "Friday"])
    await phone.page.getByRole("checkbox", { name: day }).click();
  await phone.press("Opens at half an hour earlier");
  await phone.press("Closes at half an hour later");
  await phone.press("Save for two days");
  await expect(phone.text("7:30 am to 3:30 pm")).toBeVisible();
  // With a break in the middle the door opens before it, and closes after it.
  await phone.press(/^Saturday, Sunday/);
  await phone.page.getByRole("switch", { name: "Closed for a while in between" }).click();
  await expect(phone.text("Open again from")).toBeVisible();
  for (let i = 0; i < 6; i++) await phone.press("Opens at half an hour later");
  await expect(phone.button("Opens at half an hour later")).toBeDisabled();
  await phone.press("Save for two days");
  await expect(phone.text("10:30 am to 11:00 am and 12:00 pm to 3:30 pm")).toBeVisible();
});

test("the team, and somebody new", { tag: ["@s71"] }, async ({ phone, given }) => {
  await workAs(phone, "ana", "/shop/team");
  await expect(phone.text("Jamie Ruiz")).toBeVisible();
  await phone.press("Invite somebody");
  const sheet = phone.page.getByRole("dialog", { name: "Invite somebody" });
  await expect(sheet).toBeVisible();
  await phone.pick(/^Accountant/);
  await phone.type("Their email", "hal@brightbooks.example");
  await phone.see("8.6");
  await phone.press("Let them scan it here");
  await expect(phone.page.getByRole("img", { name: /^Code/ })).toBeVisible();
  await given.mail("hal@brightbooks.example", "team_invite");
  await phone.press(/^(Done|Close)$/);
  await expect(phone.text("hal@brightbooks.example")).toBeVisible();
  await phone.see("8.5");
});

test("what reaches this phone", { tag: ["@s127"] }, async ({ phone }) => {
  await workAs(phone, "ana");
  await phone.open("/shop/alerts?notices=no");
  await expect(phone.title(/^Your .* does not let us ring\.$/)).toBeVisible();
  await phone.see("8.8");
  await phone.open("/shop/alerts?notices=yes");
  const orders = phone.page.getByRole("switch", { name: "Every new order" });
  await expect(orders).not.toBeChecked();
  await orders.click();
  await expect(orders).toBeChecked();
  await phone.see("8.7");
  // The button of a notice says the same, and here somebody takes it back.
  const off = phone.page.getByRole("switch", { name: "Off today" });
  await off.click();
  await expect(off).toBeChecked();
  await phone.open("/shop/alerts?notices=yes");
  await expect(off).toBeChecked();
  await off.click();
  await expect(off).not.toBeChecked();
  await phone.press(/^On vacation\?/);
  await phone.pick(/April 30/);
  await expect(phone.text(/^Quiet until April\s30$/)).toBeVisible();
});

test("a new tablet, let in with her own phone", { tag: ["@s125"] }, async ({ phone, given, browser }) => {
  const asked = await byAnother<{ id: string; code: string }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "POST /roaster-devices",
    {
      kind: "tablet",
      platform: phone.os,
      model: phone.by("iPad", "Galaxy Tab A9"),
      secret: `made-up-by-the-test-${Date.now()}-${Math.random()}`,
    },
  );
  await workAs(phone, "ana", "/add-tablet");
  await phone.type("Or type the code", asked.code);
  await phone.press("Go on");
  await expect(phone.title(/^Add this .* to Blue Door\?$/)).toBeVisible();
  await phone.see("8.14");
  await phone.press("Yes, add it");
  await phone.open("/shop/tablets");
  await expect(phone.text(/^(iPad|Galaxy Tab A9)/).first()).toBeVisible();
  await phone.press(/^Where it is/);
  await phone.pick("At the packing table");
  await expect(phone.text("At the packing table").first()).toBeVisible();
  await phone.see("8.10");
  await phone.press("Sign it out");
  await phone.press(/^Yes, sign it out/);
  await expect(phone.text(/^None yet/)).toBeVisible();
});

test("who I am, and Face ID before the numbers", { tag: ["@s127"] }, async ({ phone }) => {
  await workAs(phone, "ana", "/me");
  await expect(phone.title("Ana Reyes")).toBeVisible();
  await phone.page.getByRole("switch", { name: /^Ask for/ }).click();
  await expect(phone.page.getByRole("switch", { name: /^Ask for/ })).toBeChecked();
  await phone.see("8.11");
  await phone.open("/numbers");
  await expect(phone.title("The numbers are closed.")).toBeVisible();
  await phone.press("Show them");
  await expect(phone.title("Numbers")).toBeVisible();
});

test("a tablet of a person becomes one of the shop", {
  annotation: only("Nobody's numbers stay on a tablet that is given to the shop."),
  tag: ["@s125"],
}, async ({ phone }) => {
  test.skip(!phone.isTablet, "A phone is seldom given away.");
  await workAs(phone, "ana", "/me");
  await phone.press(/^Give this .* to the shop/);
  await phone.press("Yes, give it to the shop");
  await expect(phone.title("Where will it be?")).toBeVisible();
  await phone.pick(/^At the packing table/);
  await phone.press("Go on");
  await expect(phone.page.getByRole("tab", { name: /^Numbers/ })).toHaveCount(0);
});

test("a question from the tablet of the shop: whoever stands there reads the answer", {
  annotation: only("The answer to a shared tablet is there, and with the owner."),
  tag: ["@s135"],
}, async ({ phone, given, browser }) => {
  await shopTablet(phone, browser, given, { place: "all", path: "/shop/help" });
  await phone.press(/^Write to us/);
  await phone.type("Your question", "Which labels fit the printer?");
  await phone.press("Send it");
  await expect(phone.text(/^We have it, and answer by/)).toBeVisible();
  await given.ask("weAnswer", { body: "Those of 2 by 4 inches." });
  await phone.open("/shop/help");
  await phone.press(/^Write to us/);
  await expect(phone.text("Those of 2 by 4 inches.")).toBeVisible();
  // It was nobody in particular, so the owner finds it on her own phone as well.
  await workAs(phone, "ana", "/shop/help");
  await phone.press(/^Write to us/);
  await expect(phone.text("Those of 2 by 4 inches.")).toBeVisible();
});

test("a question to us, and our answer in the app", { tag: ["@s135"] }, async ({ phone, given }) => {
  await workAs(phone, "ana", "/shop/help");
  await phone.press(/^Write to us/);
  await expect(phone.title("Write to us")).toBeVisible();
  await phone.type("Your question", "Which labels fit the printer?");
  await phone.isSound();
  await phone.press("Send it");
  await expect(phone.text(/^We have it, and answer by/)).toBeVisible();
  await expect(phone.text("Which labels fit the printer?")).toBeVisible();
  await given.ask("weAnswer", {
    email: "ana@bluedoorroasters.example",
    body: "Those of 2 by 4 inches.",
  });
  await phone.clock({ minutes: 1 });
  await phone.open("/");
  if (phone.isTablet) await phone.press(/^What happened/);
  else await phone.open("/notices");
  await phone.press(/^We answered your question/);
  await expect(phone.text("Those of 2 by 4 inches.")).toBeVisible();
  await phone.see("8.13");
  await phone.type("Your question", "Thank you!");
  await phone.press("Send it");
  await expect(phone.text("Thank you!")).toBeVisible();
});

test("the code of the shop, help, and pages of the website", { tag: ["@s135"] }, async ({ phone }) => {
  await workAs(phone, "ana", "/shop/qr");
  await expect(phone.page.getByRole("img", { name: "Code of this shop" })).toBeVisible();
  await phone.see("8.12");
  await phone.open("/shop/help");
  await phone.press("I pressed “All roasted” too early");
  await phone.see("8.13");
  await phone.press("Open-source parts");
  await expect(phone.title("Open-source parts")).toBeVisible();
  await phone.press(/^react-native\b/);
  await expect(phone.page.getByText(/Permission is hereby granted/).filter({ visible: true })).toBeVisible();
  await phone.open("/shop");
  await phone.press(/^Everything else/);
  await expect(phone.page.getByTestId("inside")).toContainText("/v1/auth/open/");
  await phone.see("8.9");
  await phone.press("Done");
  await expect(phone.page.getByTestId("inside")).toHaveCount(0);
});

test("a tablet of the shop shows only what the shift needs", {
  annotation: only("A shared tablet shows nothing of the owner."),
  tag: ["@s125"],
}, async ({ phone, given, browser }) => {
  test.skip(!phone.isTablet, "Only a tablet of the shop.");
  await shopTablet(phone, browser, given, { place: "counter", path: "/shop" });
  await expect(phone.page.getByRole("link", { name: /^QR code/ })).toBeVisible();
  for (const name of [/^Team/, /^Alerts/, /^Everything else/, /^Ana/])
    await expect(phone.page.getByRole("link", { name })).toHaveCount(0);
  await phone.open("/shop/sign-out");
  await expect(phone.title(/^Sign this/)).toBeVisible();
});
