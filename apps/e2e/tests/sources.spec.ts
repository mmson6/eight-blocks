import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { DOOR, press, title, workAs } from "../src/shop";
import { expect, type Given, type Page, test } from "../src/test";

// Shopify, Square and the bank hand in the numbers by themselves (Web 18.6, 18.13, 17.9). For Shopify a shop makes a key itself. The page
// of Square and the window of the bank stand on the stage. It is Thursday, April 15, 2027.

const ANA = "ana@bluedoorroasters.example";
const SOURCES = "/review/sources";
const order = (id: string, on: string, ...lines: [string, number, number][]) => ({ id, on, lines });
const store = (given: Given, wish: Readonly<Record<string, unknown>>) => given.ask("theirOrders", wish);
const shown = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();

/** The key that the shop has made in its store. */
async function connectShopify(page: Page, o: { readonly people?: boolean; readonly secret?: string } = {}) {
  await page.getByRole("link", { name: "Connect Shopify" }).click();
  await expect(title(page)).toHaveText("Connect your Shopify store");
  await typeKey(page, o);
}
async function typeKey(page: Page, o: { readonly people?: boolean; readonly secret?: string } = {}) {
  await page.getByLabel("The address of your store at Shopify").fill("blue-door");
  await page.getByLabel("Client ID").fill("blue-app");
  await page.getByLabel("Client secret").fill(o.secret ?? "shpss_blue");
  if (o.people) await page.getByLabel(/^Also show me who comes back/).check();
  await press(page, "Connect my store");
}
/** "Connect", and the yes on the page of Square. */
async function connectSquare(page: Page, answer: "Allow" | "Cancel" = "Allow") {
  await press(page, "Connect Square");
  await press(page, "Go to Square");
  await expect(page.getByRole("heading", { name: "This is not the real Square" })).toBeVisible();
  await page.getByRole("link", { name: answer }).click();
}

test("a store is looked at once, and then everything comes in by itself", {
  annotation: only(
    "The first orders wait for a look, the next ones come by themselves, and a new name waits again.",
  ),
  tag: "@s110",
}, async ({ page, given, stand, see }) => {
  await store(given, {
    orders: [
      order("#1041", "2027-04-06", ["House Espresso - 12 oz", 2, 3600]),
      order("#1042", "2027-04-08", ["Ethiopia Guji Hambela - 12 oz", 1, 2200], ["Spring sampler", 1, 3900]),
    ],
  });
  await workAs(page, given, stand.url, "ana", SOURCES);
  await see("18.6");
  await connectShopify(page);
  await expect(page).toHaveURL(new RegExp(`${DOOR}${SOURCES}\\?connected=shopify$`));
  await expect(page.getByText("Shopify is connected")).toBeVisible();
  // The page looks again by itself until the first reading is through.
  const look = page.getByRole("link", { name: /^2 orders to look at/ });
  await expect(look).toBeVisible({ timeout: 20_000 });
  await look.click();

  await expect(title(page)).toHaveText("2 orders found");
  await expect(page.getByText("Look once. Then the rest comes in by itself")).toBeVisible();
  // What we took by ourselves can be corrected here, before any of it counts.
  await expect(page.getByLabel("House Espresso - 12 oz")).toHaveValue(/^coffee\|/);
  await page.getByLabel("Spring sampler").selectOption({ label: "Coffee, but none of these" });
  await see("18.7");
  await press(page, "Add 2 orders");
  await expect(title(page)).toHaveText(/last week$/);

  await store(given, { orders: [order("#1043", "2027-04-09", ["House Espresso - 12 oz", 5, 9000])] });
  await given.clock({ minutes: 61 });
  await page.goto(`${DOOR}/review/week`);
  await expect(shown(page, "From Shopify, by itself")).toBeVisible();
  await expect(shown(page, "$187")).toBeVisible();

  // One new name: that order waits, and the page where a week is typed says so.
  await store(given, { orders: [order("#1044", "2027-04-10", ["Easter box", 1, 5200])] });
  await given.clock({ minutes: 61 });
  await page.reload();
  await expect(shown(page, /^1 order from Shopify waits for one word/)).toBeVisible();
  await page.getByRole("link", { name: "Say it now" }).click();
  await expect(title(page)).toHaveText("1 order waits for one word");
  await page.getByLabel("Easter box").selectOption({ label: "Coffee, but none of these" });
  await press(page, "Add 1 order");
  await expect(title(page)).toHaveText(/last week$/);
  await page.goto(`${DOOR}${SOURCES}`);
  await expect(shown(page, "Live")).toBeVisible();
});

test("the key is made step by step, and the page says what is missing there", { tag: "@s110" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/review/sources/shopify");
  await expect(page.getByRole("link", { name: "Open the Dev Dashboard" })).toHaveAttribute(
    "href",
    "https://dev.shopify.com/dashboard/",
  );
  await see("18.13");
  await press(page, "Connect my store");
  await expect(page.getByText("Type the address of your store.")).toBeVisible();
  await expect(page.getByText("Copy it from “Settings” there.")).toBeVisible();
  await page.getByLabel("The address of your store at Shopify").fill("bluedoorroasters.com");
  await page.getByLabel("Client ID").fill("blue-app");
  await page.getByLabel("Client secret").fill("shpss_blue");
  await press(page, "Connect my store");
  await expect(page.getByText(/^We find no store at this address/)).toBeVisible();

  await typeKey(page, { secret: "shpss_red" });
  await expect(page.getByText(/^Shopify does not know this key/)).toBeVisible();
  await store(given, { lacks: "not_allowed" });
  await typeKey(page);
  await expect(page.getByText("It does not open yet")).toBeVisible();
  await expect(page.getByText(/^Orders belong to people, so Shopify wants one more yes/)).toBeVisible();
  await see("18.13");
  await store(given, { lacks: null });
  await press(page, "Connect my store");
  await expect(page.getByText("Shopify is connected")).toBeVisible();
});

test("a no at Square, a link of somebody else, and one that is too old", {
  annotation: only("A store is connected only by whoever asked for it."),
}, async ({ page, given, stand, see }) => {
  await workAs(page, given, stand.url, "ana", SOURCES);
  await connectSquare(page, "Cancel");
  await expect(title(page)).toHaveText("Square said no");
  await see("18.6");
  const link = page.url().replace("error=access_denied", "code=ok");
  await page.getByRole("link", { name: "Back to your shop" }).click();
  await expect(page).toHaveURL(new RegExp(`${DOOR}$`));

  await given.clock({ minutes: 21 });
  await page.goto(link);
  await expect(title(page)).toHaveText("That took too long");
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page).toHaveURL(/\/signin\?next=/);
  await workAs(page, given, stand.url, "theo", "");
  await page.goto(link);
  await expect(title(page)).toHaveText("This page belongs to somebody else");
  // Without an answer of Square in it there is nothing to finish.
  await page.goto("/connected/square");
  await expect(page).toHaveURL(/\/for-roasteries$/);
});

test("it stops, one email says so, and connecting again brings what is missing", { tag: "@s112" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await store(given, { orders: [order("#1", "2027-04-06", ["House Espresso - 12 oz", 2, 3600])] });
  await workAs(page, given, stand.url, "ana", SOURCES);
  await connectShopify(page);
  await page.getByRole("link", { name: /^1 order to look at/ }).click({ timeout: 20_000 });
  await press(page, "Add 1 order");
  await expect(title(page)).toHaveText(/last week$/);

  await store(given, {
    now: "out",
    orders: [order("#2", "2027-04-07", ["House Espresso - 12 oz", 1, 1800])],
  });
  await given.clock({ minutes: 61 });
  const mail = await given.mail(ANA, "source_stopped");
  expect(mail.subject).toBe("Shopify does not let us in anymore");
  await openLink(page, mail, "Connect it again");
  await expect(shown(page, "Stopped")).toBeVisible();
  // Not only in its own line: nothing on the page calls it live.
  const website = page
    .locator("tr, li")
    .filter({ hasText: "Your website" })
    .filter({ visible: true })
    .first();
  await expect(website).toContainText("Stopped");
  await see("18.6");

  await store(given, { now: "open" });
  await page.getByRole("link", { name: "Connect again: Shopify, blue-door.myshopify.com" }).click();
  await expect(page.getByLabel("The address of your store at Shopify")).toHaveValue(
    "blue-door.myshopify.com",
  );
  await typeKey(page);
  // Live again once everything that was missing is here.
  await expect(website).toContainText("Live", { timeout: 20_000 });
  await page.goto(`${DOOR}/review/week`);
  await expect(shown(page, "$54")).toBeVisible();

  await page.goto(`${DOOR}${SOURCES}`);
  await press(page, "Disconnect Shopify, blue-door.myshopify.com");
  await expect(page.getByText(/^We stop reading there, and our key is gone/)).toBeVisible();
  await press(page, "Disconnect");
  await expect(page.getByRole("link", { name: "Connect Shopify" })).toBeVisible();
});

test("the register brings its sales, and one place has one source", {
  annotation: only("No sale is counted twice from two sources."),
}, async ({ page, given, stand }) => {
  await store(given, {
    source: "square",
    orders: [order("s1", "2027-04-06", ["Cortado", 2, 900], ["House Espresso, 12 oz", 1, 1800])],
  });
  await workAs(page, given, stand.url, "ana", SOURCES);
  await press(page, "Connect Square");
  await page.getByLabel("It also runs my website").check();
  await press(page, "Go to Square");
  await page.getByRole("link", { name: "Allow" }).click();
  await expect(page.getByText("Square is connected")).toBeVisible();
  await page.getByRole("link", { name: "Connect Shopify" }).click();
  await expect(page.getByText("Your website is connected already")).toBeVisible();
  await expect(page.getByRole("button", { name: "Connect my store" })).toHaveCount(0);
});

test("the bank: what was this for, once for each payee", { tag: "@s111" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("theirBank", {
    balance: 1_842_050,
    lines: [
      ["t1", "2027-04-12", -45_120, "ROYAL COFFEE INC ACH DEBIT 041227 000931"],
      ["t2", "2027-03-30", -39_900, "ROYAL COFFEE INC ACH DEBIT 033027 000877"],
      ["t3", "2027-04-14", -31_000, "CHASE CREDIT CRD AUTOPAY 0414"],
      ["t4", "2027-04-09", -890_000, "MILL CITY ROASTERS WEB PMT"],
    ],
  });
  await workAs(page, given, stand.url, "ana", SOURCES);
  await press(page, "Connect your bank");
  await press(page, "Open the window of your bank");
  // Only the window of the bank: "Connect your bank" above it has a button "Close", too.
  await page
    .getByRole("dialog", { name: "Your bank", exact: true })
    .getByRole("button", { name: "Close" })
    .click();
  await expect(page.getByText("You did not pick an account, so nothing is connected.")).toBeVisible();
  await press(page, "Open the window of your bank");
  await page.getByRole("button", { name: "Connect this account" }).click();
  const look = page.getByRole("link", { name: /^4 payments to look at/ });
  await expect(look).toBeVisible({ timeout: 20_000 });

  await page.goto(`${DOOR}/costs`);
  await expect(page.getByText("Four payments from your bank")).toBeVisible();
  await page.getByRole("link", { name: "What was this for?" }).click();
  await expect(title(page)).toHaveText("What was this for?");
  await expect(page.getByText(/In it on Apr 15:\s+\$18,420\.50/)).toBeVisible();
  // The bill of a card is no cost, and we say so before anybody has to.
  await expect(page.getByLabel("What Chase Crd was for")).toHaveValue("leave_out");
  await see("17.9");
  await press(page, "Save Royal Coffee");
  await expect(page.getByText("Say what it was for.")).toBeVisible();
  await page.getByLabel("What Royal Coffee was for").selectOption({ label: "Green coffee" });
  await press(page, "Save Royal Coffee");
  await expect(page.getByText("Royal Coffee is for green coffee. So is the other payment.")).toBeVisible();
  await expect(page.getByLabel("What Royal Coffee was for")).toHaveCount(0);
  await press(page, "Save Chase Crd");
  await expect(page.getByText("Chase Crd is not a cost.")).toBeVisible();

  // A machine works for years, so the next page asks for how many.
  await page
    .getByLabel("What Mill City Roasters was for")
    .selectOption({ label: "A machine that lasts for years" });
  await press(page, "Save Mill City Roasters");
  await expect(page.getByLabel("How many years will it last?")).toBeVisible();
  await page.goto(`${DOOR}/costs/bank`);
  await expect(title(page)).toHaveText("Every payment has its word");
  await see("17.9");
});

test("a customer of the store asks what is known, and wants to be forgotten", async ({
  page,
  given,
  stand,
  see,
}) => {
  await store(given, {
    orders: [
      {
        ...order("#1", "2027-04-06", ["House Espresso - 12 oz", 2, 3600]),
        email: "omar@example.com",
        person: "Omar Haddad",
      },
      {
        ...order("#2", "2027-04-07", ["House Espresso - 12 oz", 1, 1800]),
        email: "dana@example.com",
        person: "Dana Kim",
      },
    ],
  });
  await workAs(page, given, stand.url, "ana", SOURCES);
  await connectShopify(page, { people: true });
  await page.getByRole("link", { name: /^2 orders to look at/ }).click({ timeout: 20_000 });
  await press(page, "Add 2 orders");
  await expect(title(page)).toHaveText(/last week$/);

  await page.goto(`${DOOR}/review/customers`);
  await press(page, "Look");
  await expect(page.getByText("Type the email address of the customer.")).toBeVisible();
  await page.getByLabel("Their email address").fill("omar@example.com");
  await press(page, "Look");
  await expect(shown(page, "Omar Haddad")).toBeVisible();
  await expect(shown(page, "1, on Tue, Apr 6, 2027")).toBeVisible();
  await see("15.7");
  await press(page, "Forget this customer");
  await expect(page.getByText(/^Forgotten. Your sums stay/)).toBeVisible();
  await press(page, "Look");
  await expect(page.getByText(/^You know nothing about omar@example.com from there/)).toBeVisible();
});

test("before Square and the banks have let us in, one can only ask to be told", {
  annotation: only("Nobody is sent to a company that does not know us yet."),
}, async ({ page, given, stand }) => {
  await given.ask("cannotConnect");
  await workAs(page, given, stand.url, "ana", SOURCES);
  // A key of Shopify is made by the shop itself, so nobody has to wait for that.
  await expect(page.getByRole("link", { name: "Connect Shopify" })).toBeVisible();
  await press(page, "Tell me when: Square");
  await expect(page.getByText("We will tell you")).toBeVisible();
});
