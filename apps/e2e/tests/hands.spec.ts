import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { DOOR, GUJI, open, press, RWANDA, TEAM, workAs } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// Several hands in one shop, and days that are not like the others (docs/FLOWS.md, situations 124 to 132).

const dana = { email: DANA, name: "Dana Kim", lines: [{ coffee: GUJI }] };
const lee = { email: "lee@example.com", name: "Lee Park", lines: [{ coffee: RWANDA }] };

test("a coffee is sold out for one roast, and comes back by itself", { tag: "@s124" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "jamie", "/coffees");
  await open(page, /^Sold out\? Rwanda/);
  await expect(page.getByRole("radio", { name: /Sold out for the roast on Tuesday only/ })).toBeChecked();
  await see("8.11");
  await press(page, "Save");
  await expect(page.getByText("Sold out for Apr 20").filter({ visible: true }).first()).toBeVisible();
  await page.goto("/chicago/coffee/blue-door/rwanda-nyamasheke");
  await expect(page.getByText(/Apr 22|Thursday/).first()).toBeVisible();
  await page.goto(`${DOOR}/coffees`);
  await open(page, /^Sold out\? Rwanda/);
  await expect(page.getByText("Nobody can order it for Tuesday anymore")).toBeVisible();
  await press(page, "There is some after all");
  await expect(page.getByText("Nobody can order it for Tuesday anymore")).toBeHidden();
});

test("Tuesday’s coffee is roasted on Monday, and everybody packs from one list", {
  tag: ["@s124", "@s128"],
}, async ({ page, given, stand, see, browser }) => {
  await given.order(dana);
  await given.order(lee);
  await given.clock({ to: "2027-04-19T14:00:00Z" }); // Monday, 9:00 am
  await workAs(page, given, stand.url, "ana", "/roasts/2027-04-20");
  await press(page, "Roast it today");
  await see("7.30");
  await press(page, "Close orders and roast today");
  await expect(page.getByRole("button", { name: "Roast it today" })).toBeHidden();
  await given.clock({ minutes: 1 });
  await page.reload();
  await press(page, "All roasted");
  await expect(page.getByText(/^Roasted at/)).toBeVisible();

  const box = page.getByRole("checkbox", { name: /Rwanda Nyamasheke, 12 oz × 1/ });
  await box.check();
  await expect(page.getByRole("button", { name: "Tell 1 pickup customer it is ready" })).toBeVisible();
  // Jamie stands beside her, with another device.
  const other = await browser.newPage({ baseURL: stand.url });
  await given.signedIn(other.context(), stand.url, TEAM.jamie);
  await other.goto(`${DOOR}/roasts/2027-04-20`);
  await expect(other.getByRole("checkbox", { name: /Rwanda Nyamasheke, 12 oz × 1/ })).toBeChecked();
  await expect(other.getByRole("checkbox", { name: /Ethiopia Guji Hambela/ })).not.toBeChecked();
  await other.close();
});

test("after midnight the button asks for the day", {
  annotation: only("A roast that is checked off after midnight counts for the day before."),
  tag: "@s124",
}, async ({ page, given, stand }) => {
  const { number } = await given.order(dana);
  await given.clock({ to: "2027-04-21T05:40:00Z" }); // Wednesday, 12:40 am
  await workAs(page, given, stand.url, "jamie", "/roasts/2027-04-20");
  await press(page, "All roasted");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("radio", { name: "Tuesday, April 20" })).toBeChecked();
  await expect(sheet.getByRole("radio", { name: "Wednesday, April 21" })).toBeVisible();
  await sheet.getByRole("button", { name: "Yes, all roasted" }).click();
  await expect(page.getByText(/^Roasted at/)).toBeVisible();
  await page.goto(`${DOOR}/orders/${number}`);
  await expect(page.getByText("Roasted Tue, Apr 20")).toBeVisible();
});

test("boxes: when the mail comes, and what should have left already", { tag: "@s132" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const { number } = await given.order({ ...lee, ship: ["blue-door"] });
  await given.until(number, "roasted");
  await workAs(page, given, stand.url, "jamie", "/labels");
  await page.getByLabel("When does the mail usually come?").selectOption({ label: "1:30 pm" });
  await press(page, "Save");
  await expect(page.getByText(/The mail comes .* at 1:30 pm, and the labels carry that day/)).toBeVisible();
  await see("7.12");
  await given.clock({ days: 2 });
  await page.reload();
  await expect(
    page.getByText(/It should have left on .*\. Print it first/).filter({ visible: true }),
  ).toBeVisible();
});

test("the name is the largest word on a sticker, and a sign says where to stand", {
  tag: ["@s113", "@s120"],
}, async ({ page, given, stand, see }) => {
  await given.order(dana);
  await given.order({ email: "jihoon@example.com", name: "박지훈", lines: [{ coffee: GUJI }] });
  await given.clock({ to: "2027-04-20T14:00:00Z" });
  await workAs(page, given, stand.url, "ana", "/stickers?roast=2027-04-20");
  await expect(page.getByText("Do your bags have a label of their own?")).toBeVisible();
  await press(page, "No, they are plain");
  await expect(page.getByRole("checkbox", { name: "Your name and address on it, too" })).toBeChecked();
  await expect(page.locator(".sticker-stage")).toContainText("Dana K.");
  await expect(page.locator(".sticker-stage")).toContainText("12 oz (340 g), whole bean");
  await expect(page.locator(".sticker-stage")).toContainText("2451 N Milwaukee Ave");
  await see("7.21");

  await page.goto(`${DOOR}/pickup`);
  await page.getByRole("switch", { name: "“I am here” rings" }).click();
  await press(page, "Save");
  await expect(page.getByRole("switch", { name: "“I am here” rings" })).not.toBeChecked();
  await open(page, "Print a sign for this place");
  await expect(page.getByText("Say your first name.")).toBeVisible();
  await expect(page.getByText("I am here")).toBeHidden();
  await see("8.27");
});

test("a tablet that belongs to the shop, and what comes to a phone", { tag: ["@s125", "@s127"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  const secret = "a-long-word-that-the-tablet-has-made-up";
  const post = (path: string, body: object) =>
    fetch(`${stand.api}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-app": "roaster-ios/1.1.0" },
      body: JSON.stringify(body),
    }).then((r) => r.json() as Promise<Record<string, string>>);
  const asks = await post("/v1/roaster-devices", {
    kind: "tablet",
    platform: "ios",
    model: "iPad",
    secret,
  });
  await workAs(page, given, stand.url, "ana", "/team");
  await page.getByRole("switch", { name: "Every new order" }).click();
  await page.getByLabel("On vacation? Quiet until").fill("2027-04-30");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Your phone is quiet until Friday, April 30.")).toBeVisible();
  await press(page, "I am back");
  await see("9.4");
  await open(page, "Add one");
  await page.getByLabel("The code on its screen").fill(asks.code ?? "");
  await press(page, "Go on");
  await expect(page.getByRole("heading", { name: "Add this iPad to Blue Door?" })).toBeVisible();
  await see("9.11");
  await press(page, "Yes, add it");
  await expect(page.getByRole("heading", { name: "Tablets and phones of the shop" })).toBeVisible();
  expect((await post(`/v1/roaster-devices/${asks.id}`, { secret })).state).toBe("added");
  await page.getByLabel("Where is it?").selectOption({ label: "At the counter" });
  await expect(page.getByRole("heading", { name: "Counter" })).toBeVisible();
  await page.getByLabel("When somebody is at the counter").selectOption({ label: "Ring once" });
  await press(page, "Let it ring now, Counter");
  await expect(page.getByText("It rings within ten seconds. Do you hear it?")).toBeVisible();
  await see("9.10");

  // The owner calls and says that it does not ring. We see the same, and let it ring from here.
  await workAsUs(page, given, stand.url, "/roasteries/blue-door");
  await expect(page.getByRole("heading", { name: "Its tablets and phones" })).toBeVisible();
  await expect(page.getByText("At the counter").first()).toBeVisible();
  await press(page, "Let it ring, Counter");
  await expect(page.getByText("It rings in ten seconds")).toBeVisible();
  await workAs(page, given, stand.url, "ana", "/team/devices");
  await press(page, "Sign it out, Counter");
  await press(page, "Yes, sign it out, Counter");
  await expect(page.getByRole("heading", { name: "Counter" })).toBeHidden();
  // The code was for one time.
  await page.goto(`/tablet/${asks.code}`);
  await expect(page.getByText("This code does not work anymore")).toBeVisible();
});

test("whoever unloads green coffee says so, and the price comes later", { tag: "@s129" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("business");
  await workAs(page, given, stand.url, "jamie", "/roasts");
  await open(page, "Green coffee arrived");
  await expect(page.getByRole("heading", { name: "Green coffee arrived" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("$");
  await see("16.15");
  const other = page.getByRole("radio", { name: "Something else" });
  if (await other.isVisible()) await other.check();
  await page.getByLabel("Which coffee?").selectOption({ label: "A new one" });
  await page.getByLabel("What stands on the bag?").fill("Kenya Nyeri");
  await page.getByLabel("How much is it?").fill("30 kg");
  await press(page, "It is on the shelf");
  await expect(page.getByText("Thank you. 66.14 lb of Kenya Nyeri is here")).toBeVisible();

  await workAs(page, given, stand.url, "ana", "/ahead/green");
  await expect(page.getByText(/^What did the .*Kenya.* cost\?$/)).toBeVisible();
  await open(page, /^Type it: the price of the/);
  await expect(page.getByText("It is here, and only the price is missing")).toBeVisible();
  await page
    .getByLabel(/What a pound cost|A pound/)
    .first()
    .fill("8.10");
  await press(page, /^Save|It is on the shelf/);
  await expect(page.getByText(/^What did the .*Kenya.* cost\?$/)).toBeHidden();
  await page.getByRole("link", { name: /Kenya/ }).first().click();
  await page
    .getByRole("button", { name: /^Correct / })
    .filter({ visible: true })
    .first()
    .click();
  await page.getByRole("dialog").getByLabel("Weight").fill("31 kg");
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(
    page
      .getByText(/^68\.3 lb/)
      .filter({ visible: true })
      .first(),
  ).toBeVisible();
});

test("a batch was weighed wrong, and the week that is not over", { tag: ["@s130", "@s131"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("business");
  await workAs(page, given, stand.url, "jamie", "/roasts/weigh");
  await page.getByLabel("Green in").fill("2.13 kg");
  await page.getByLabel("Roasted out").fill("3.10");
  await press(page, /^Save/);
  await page.goto(`${DOOR}/roasts/log`);
  await page
    // On a phone the button says what the batch lost: "34.0%. Look at …".
    .getByRole("link", { name: /Look at/ })
    .filter({ visible: true })
    .first()
    .click();
  await expect(page.getByText("4.70 lb green, 3.10 lb roasted")).toBeVisible();
  await see("16.14");
  await press(page, "Weigh it again, or say why");
  await page.getByLabel("Roasted out").fill("4.10");
  await page.getByRole("radio", { name: "The scale was wrong" }).check();
  await press(page, "Save");
  await expect(page.getByText("4.70 lb green, 4.10 lb roasted")).toBeVisible();
  await expect(page.getByText(/4\.70 lb and 3\.10 lb\. Somebody corrected it/)).toBeVisible();

  await workAs(page, given, stand.url, "ana", "/review/now");
  await expect(page.getByText(/than last Thursday at this time|As much as last Thursday/)).toBeVisible();
  await see("15.13");
});

test("inside the app for roasteries a page has one frame, that of the app", { tag: "@s135" }, async ({
  page,
  given,
  stand,
}) => {
  // The app marks each page before anything is drawn (apps/roasters/src/web/inside.tsx).
  await page.addInitScript(
    "(function f(){var d=document.documentElement;if(d)d.setAttribute('data-in-app','');else requestAnimationFrame(f)})()",
  );
  await workAs(page, given, stand.url, "ana", "/payouts");
  await expect(page.getByRole("heading", { name: "Payouts", level: 1 })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await expect(page.locator(".shop__head")).toBeHidden();
  await page.goto("/account");
  await expect(page.getByText(TEAM.ana.email).filter({ visible: true }).first()).toBeVisible();
  await expect(page.locator("header.head")).toBeHidden();
  await expect(page.locator(".foot")).toBeHidden();
});

test("the code of a new tablet, typed on the website", {
  annotation: only("A tablet is added without a phone."),
  tag: "@s125",
}, async ({ page, given, stand }) => {
  const asked = await page.request.post(`${stand.url}/v1/roaster-devices`, {
    headers: { "x-app": "roaster-ios 1.0.0" },
    data: { kind: "tablet", platform: "ios", model: "iPad", secret: "a-long-word-that-only-the-test-knows" },
  });
  const { code } = (await asked.json()) as { code: string };
  await workAs(page, given, stand.url, "ana");
  await page.goto("/tablet");
  await expect(page.getByRole("heading", { name: "Add a tablet", level: 1 })).toBeVisible();
  await page.getByLabel("The code on its screen").fill(`${code.slice(0, 3)} ${code.slice(3)}`.toLowerCase());
  await press(page, "Go on");
  await expect(page.getByRole("heading", { name: "Add this iPad to Blue Door?" })).toBeVisible();
  await press(page, "Yes, add it");
  await expect(page.getByText(/^iPad\. Not heard from it yet/)).toBeVisible();
});
