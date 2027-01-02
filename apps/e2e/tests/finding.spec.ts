import { only } from "../src/lists";
import { addToBag, GUJI } from "../src/shopping";
import { expect, test } from "../src/test";

// Finding coffee: by place, by date, by taste, on the map, by name. And everything a visitor can ask for.

test("says where they are, and the closest come first", { tag: ["@s1", "@s6"] }, async ({
  page,
  see,
  small,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Type a neighborhood" }).click();
  await page.getByRole("searchbox", { name: "Neighborhood or ZIP code" }).fill("Logan");
  await expect(page.getByRole("button", { name: /^Logan Square/ })).toBeVisible();
  await see("1.19");
  await page.getByRole("button", { name: /^Logan Square/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Fresh coffee from roasters near you.");
  await expect(page.getByRole("heading", { name: "Next roasts near Logan Square" })).toBeVisible();
  await see("1.1");

  await page.goto("/chicago/roasters");
  await expect(page.getByText("Nearest to Logan Square first.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Blue Door Roasters/ }).first()).toBeVisible();
  await see("1.8");
  if (small) {
    await page.getByRole("link", { name: "Map" }).click();
    await expect(page.getByRole("group", { name: "Roasteries on the map" })).toBeVisible();
  }
  await page.getByRole("button", { name: /^Blue Door/ }).click();
  await expect(page.getByRole("link", { name: "See 6 coffees" })).toBeVisible();
  await see("1.9");
  await page.getByRole("link", { name: "See 6 coffees" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Blue Door Roasters" })).toBeVisible();
  await expect(page.getByText("Roasted Tue, Apr 13.")).toBeVisible();
  await see("1.11");
});

test("too far away for now", { tag: "@s2" }, async ({ page, see, context, stand }) => {
  await context.grantPermissions(["geolocation"], { origin: stand.url });
  await context.setGeolocation({ latitude: 43.0506, longitude: -87.8967 });
  await page.goto("/");
  await page.getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByRole("heading", { name: "We are not near you yet" })).toBeVisible();
  await see("1.25");
  await page.getByLabel("Email").fill("mil@example.com");
  await page.getByRole("button", { name: "Tell me when you open here" }).click();
  await expect(page.getByRole("heading", { name: "We will tell you." })).toBeVisible();
  await see("1.26");
});

test("their device finds the neighborhood", {
  annotation: only("The location of the device on the first page."),
}, async ({ page, context, stand }) => {
  await context.grantPermissions(["geolocation"], { origin: stand.url });
  await context.setGeolocation({ latitude: 41.9289, longitude: -87.707 });
  await page.goto("/");
  await page.getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByRole("heading", { name: "Next roasts near Logan Square" })).toBeVisible();
});

test("ready now, this week, by taste, with filters", { tag: "@s6" }, async ({ page, see }) => {
  await page.goto("/chicago/coffee");
  await page.getByRole("link", { name: "Ready now" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ready now" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
  await see("1.4");
  await page.getByRole("link", { name: /^Ready now/ }).click();
  await page.getByRole("link", { name: "This week" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Roasting this week" })).toBeVisible();
  await see("1.5");
  await page.goto("/chicago/coffee");
  await page.getByRole("link", { name: "Fruity" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Fruity and bright" })).toBeVisible();
  await see("1.6");
  await page.getByRole("button", { name: "Filters" }).click();
  const filters = page.getByRole("dialog", { name: "Filters" });
  await filters.getByRole("button", { name: "Chocolate and nutty" }).click();
  await filters.getByRole("checkbox", { name: "Decaf only" }).check();
  await expect(filters.getByRole("button", { name: "Show 2 coffees" })).toBeVisible();
  await see("1.7");
  await filters.getByRole("button", { name: "Show 2 coffees" }).click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(2);
});

test("adds to the bag from a list", async ({ page, see, small }) => {
  await page.goto("/chicago/roasters/blue-door");
  await page.getByRole("button", { name: "Add Ethiopia Guji Hambela to bag" }).click();
  const sheet = page.getByRole("dialog", { name: "Add Ethiopia Guji Hambela" });
  await expect(sheet.getByText("Roasts Tue, Apr 20")).toBeVisible();
  await see("1.14");
  await sheet.getByRole("button", { name: /^2 lb/ }).click();
  await sheet.getByRole("button", { name: "Add to bag, $52.00" }).click();
  await expect(page.getByText("Ethiopia Guji Hambela is in your bag.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Bag, 1 item" })).toBeVisible();
  if (small) await expect(page.getByRole("link", { name: "View bag, 1 bag $52.00" })).toBeVisible();
});

test("a coffee that is ready now, or rather from the next roast", { tag: "@s7" }, async ({ page, see }) => {
  await page.goto("/chicago/coffee/blue-door/honduras-marcala");
  await expect(page.getByText("Roasted Tuesday, April 13")).toBeVisible();
  await expect(page.getByText("Pick up today until 3:00 pm")).toBeVisible();
  await see("1.22");
  await page.getByRole("button", { name: "Tue, Apr 20" }).click();
  await expect(page.getByText("Roasts Tuesday, April 20")).toBeVisible();
});

test("this roast is full, so the next one is offered", { tag: "@s10" }, async ({ page, see, given }) => {
  await given.ask("fullRoast", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    on: "2027-04-20",
  });
  await page.goto("/chicago/coffee/blue-door/ethiopia-guji-hambela");
  await expect(page.getByText("Roasts Tuesday, April 27")).toBeVisible();
  await expect(page.getByText("Apr 20 is full. This is the next one")).toBeVisible();
  await see("1.23");
});

test("a roaster who roasts almost every day: the next two, and the others behind a button", {
  annotation: only("Five roasts a week do not fill the page, and do not send five emails."),
}, async ({ page, given }) => {
  // Tuesday and Thursday are there already.
  await given.ask("roastsOn", { weekdays: [1, 3, 5] });
  await page.goto("/chicago/roasters/blue-door");
  await expect(page.getByText(/^Roasts Monday to Friday\. Order before the time shown/)).toBeVisible();
  const schedule = page.locator("section").filter({ hasText: "Roast schedule" }).last();
  // Today is Thursday, and the orders for today have closed.
  await expect(schedule.getByRole("link").filter({ visible: true })).toHaveCount(2);
  await schedule.getByText(/^\w+ more until Apr 2\d$/).click();
  await expect(schedule.getByRole("link").filter({ hasText: "Thursday, April 22" })).toBeVisible();
  expect(await schedule.getByRole("link").filter({ visible: true }).count()).toBeGreaterThan(6);
  // Nobody wants an email before each of five roasts a week.
  await page.goto("/bluedoor");
  await expect(page.getByText("One email a week, before a roast with a coffee you know")).toBeVisible();
});

test("sold out for the season", { tag: "@s10" }, async ({ page, see, given }) => {
  await given.ask("change", {
    table: "product",
    where: { slug: "ethiopia-guji-hambela" },
    set: { sale_state: "season_over" },
  });
  await page.goto("/chicago/coffee/blue-door/ethiopia-guji-hambela");
  await expect(page.getByText("The season is over.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Close in taste" })).toBeVisible();
  await see("11.5");
  await page.getByLabel("Email").fill("lea@example.com");
  await page.getByRole("button", { name: "Tell me when it is back" }).click();
  await expect(page.getByRole("heading", { name: "We will tell you." })).toBeVisible();
});

test("a roastery takes a break", { tag: "@s10" }, async ({ page, see, given }) => {
  await given.ask("pause", { shop: "blue-door", until: "2027-06-03", why: "They are away for Memorial Day" });
  await page.goto("/chicago/roasters/blue-door");
  await expect(page.getByText("Back on Thursday, June 3")).toBeVisible();
  await see("1.24");
  await page.getByLabel("Email").fill("lea@example.com");
  await page.getByRole("button", { name: "Tell me when they are back" }).click();
  await expect(page.getByRole("heading", { name: "We will tell you." })).toBeVisible();

  // Their code leads there, too. Whoever came through it is their own customer, also once they are back.
  const heard = page.waitForResponse((r) => r.url().endsWith("/links/bluedoor") && r.ok());
  await page.goto("/bluedoor?qr");
  await expect(page.getByText("Back on Thursday, June 3")).toBeVisible();
  await heard;
  await given.clock({ to: "2027-06-04T15:00:00Z" });
  await addToBag(page, GUJI);
  await expect(page.getByText("$22.00").first()).toBeVisible();
  await expect(page.getByText("First order here")).toBeHidden();
});

test("a roastery that has not joined", { tag: ["@s10", "@s33"] }, async ({ page, see, given }) => {
  await page.goto("/chicago/roasters/halsted-street-coffee");
  await expect(page.getByText("Not on Eight Blocks yet")).toBeVisible();
  await expect(page.getByText("$18 to $24")).toBeVisible();
  // Their own numbers show that somebody came from us.
  await expect(page.getByRole("link", { name: "Go to their website" })).toHaveAttribute(
    "href",
    "https://halsted-street.example/?utm_source=eightblocks",
  );
  await see("1.15");
  await page.getByLabel("Email").fill("lea@example.com");
  await page.getByRole("button", { name: "Tell me" }).click();
  await expect(page.getByText("You get one email on the day Halsted Street Coffee opens")).toBeVisible();
  await see("1.16");
  const mail = await given.mail("lea@example.com", "tell_me_when");
  // The button in it takes it back.
  await page.goto(String(/https?:\/\/\S+\/stop\/\S+/.exec(mail.text)?.[0]));
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Done.");
  await see("4.12");
  await page.getByRole("button", { name: "Send them again" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("They come again");
  // Some mail programs open the address of their own "Unsubscribe" as a page.
  await page.goto(`/v1/shop/stop/${/\/stop\/([^\s?]+)/.exec(mail.text)?.[1]}`);
  await expect(page).toHaveURL(/^[^/]+\/\/[^/]+\/stop\//);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Done.");
});

test("one neighborhood", { tag: "@s6" }, async ({ page, see }) => {
  await page.goto("/chicago/near/logan-square");
  await expect(page.getByText("Four roasters are in or next to Logan Square.")).toBeVisible();
  await expect(page.getByText("you can pick up Wednesday to Sunday")).toBeVisible();
  await see("1.10");
});

test("searches, and finds nothing but something close", { tag: "@s6" }, async ({ page, see }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Search" }).click();
  await page.getByRole("searchbox").fill("guji");
  await expect(page.getByText("1 coffee, 1 roaster")).toBeVisible();
  await see("1.17");
  await page.getByRole("searchbox").fill("geisha");
  await expect(page.getByRole("heading", { name: "No coffee matches “geisha”" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Closest in taste" })).toBeVisible();
  await see("1.18");
});

test("the phone menu", async ({ page, see, small, given, context, stand }) => {
  test.skip(!small, "a computer shows everything at once");
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(
    page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
  await see("1.20");
  await given.signedIn(context, stand.url, { email: "dana@example.com", name: "Dana Kim" });
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  await expect(
    page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: /^Orders/ }),
  ).toBeVisible();
  await see("1.21");
});

test("comes through the shop's own code, so the shop pays no fee", { tag: "@s5" }, async ({
  page,
  see,
  given,
}) => {
  // A weak signal at the counter: we say it until it is heard, or their customer would cost the shop a fee.
  let tries = 0;
  await page.route("**/v1/shop/links/bluedoor", (route) =>
    ++tries === 1 ? route.abort() : route.continue(),
  );
  const heard = page.waitForResponse((r) => r.url().endsWith("/links/bluedoor") && r.ok());
  await page.goto("/bluedoor?qr");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Order here and skip the line.");
  await see("1.12");
  await heard;
  await page.getByLabel("Email").fill("lea@example.com");
  await page.getByRole("button", { name: "Email me" }).click();
  await expect(page.getByText("Done. You hear from them before the next roast.")).toBeVisible();
  await addToBag(page, GUJI);
  // Their own customers get no discount from us, because we take nothing.
  await expect(page.getByText("First order here")).toBeHidden();
  await expect(page.getByText("$22.00").first()).toBeVisible();
  expect((await given.ask<{ kinds: string[] }>("listingEvents", { shop: "blue-door" })).kinds).toContain(
    "qr_scan",
  );
});

test("nothing here", { tag: "@s10" }, async ({ page, see }) => {
  await page.goto("/chicago/roasters/no-such-shop");
  await expect(page.getByRole("heading", { name: "There is no page here." })).toBeVisible();
  await see("11.4");
});
