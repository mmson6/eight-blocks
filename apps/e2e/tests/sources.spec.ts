import { everyLinkLeads, openLink } from "../src/letters";
import { DOOR, press, title, workAs } from "../src/shop";
import { expect, type Given, type Page, test } from "../src/test";

// Shopify, Square and the bank hand in the numbers by themselves (Web 18.6, 17.9). The page of the other company and the window
// of the bank stand on the stage. It is Thursday, April 15, 2027.

const ANA = "ana@bluedoorroasters.example";
const SOURCES = "/review/sources";
const order = (id: string, on: string, ...lines: [string, number, number][]) => ({ id, on, lines });
const store = (given: Given, wish: Readonly<Record<string, unknown>>) => given.ask("theirOrders", wish);
const shown = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();

/** "Connect", the address, and the yes on their page. */
async function connectShopify(page: Page, answer: "Allow" | "Cancel" = "Allow") {
  await press(page, "Connect Shopify");
  await page.getByLabel("The address of your store at Shopify").fill("blue-door");
  await press(page, "Go to Shopify");
  await expect(page.getByRole("heading", { name: "This is not the real Shopify" })).toBeVisible();
  await page.getByRole("link", { name: answer }).click();
}

test("a store is looked at once, and then everything comes in by itself", { tag: "@s110" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await store(given, {
    orders: [
      order("#1041", "2027-04-06", ["House Espresso - 12 oz", 2, 3600]),
      order("#1042", "2027-04-08", ["Ethiopia Guji Hambela - 12 oz", 1, 2200], ["Spring sampler", 1, 3900]),
    ],
  });
  await workAs(page, given, stand.url, "ana", SOURCES);
  await press(page, "Connect Shopify");
  await press(page, "Go to Shopify");
  await expect(page.getByText("Type the address of your store.")).toBeVisible();
  await page.getByLabel("The address of your store at Shopify").fill("bluedoorroasters.com");
  await press(page, "Go to Shopify");
  await expect(page.getByText(/^This is no address of a store at Shopify/)).toBeVisible();
  await see("18.6");
  await press(page, "Close");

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

test("a no at Shopify, a link of somebody else, and one that is too old", async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", SOURCES);
  await connectShopify(page, "Cancel");
  await expect(title(page)).toHaveText("Shopify said no");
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
});

test("somebody who comes from Shopify's app store finds the address typed in", async ({
  page,
  given,
  stand,
}) => {
  await workAs(page, given, stand.url, "ana", "");
  await page.goto("/connected/shopify?shop=blue-door.myshopify.com&hmac=fake&timestamp=1");
  await expect(page.getByLabel("The address of your store at Shopify")).toHaveValue(
    "blue-door.myshopify.com",
  );
});

test("it stops, one email says so, and connecting again brings what is missing", { tag: "@s112" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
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
  const mail = await seeMail("5.83", ANA, "source_stopped");
  expect(mail.subject).toBe("Shopify does not let us in any more");
  await everyLinkLeads(page, mail);
  await openLink(page, mail, "Connect it again");
  await expect(shown(page, "Stopped")).toBeVisible();
  await see("18.6");

  await store(given, { now: "open" });
  await press(page, "Connect again: Shopify, blue-door.myshopify.com");
  await expect(page.getByLabel("The address of your store at Shopify")).toHaveValue(
    "blue-door.myshopify.com",
  );
  await press(page, "Go to Shopify");
  await page.getByRole("link", { name: "Allow" }).click();
  await expect(shown(page, "Live")).toBeVisible({ timeout: 20_000 });
  await page.goto(`${DOOR}/review/week`);
  await expect(shown(page, "$54")).toBeVisible();

  await page.goto(`${DOOR}${SOURCES}`);
  await press(page, "Disconnect Shopify, blue-door.myshopify.com");
  await expect(page.getByText(/^We stop reading there, and our key is gone/)).toBeVisible();
  await press(page, "Disconnect");
  await expect(page.getByRole("button", { name: "Connect Shopify" })).toBeVisible();
});

test("the register brings its sales, and one place has one source", async ({ page, given, stand }) => {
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
  await press(page, "Connect Shopify");
  await expect(page.getByText("Your website is connected already")).toBeVisible();
  await expect(page.getByRole("button", { name: "Go to Shopify" })).toBeDisabled();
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

test("a customer of the store asks what is known, and the owner gets it to answer them", async ({
  page,
  given,
  stand,
  seeMail,
}) => {
  await store(given, {
    orders: [
      {
        ...order("#1", "2027-04-06", ["House Espresso - 12 oz", 2, 3600]),
        email: "omar@example.com",
        person: "Omar Haddad",
      },
    ],
  });
  await workAs(page, given, stand.url, "ana", SOURCES);
  await press(page, "Connect Shopify");
  await page.getByLabel("The address of your store at Shopify").fill("blue-door");
  await page.getByLabel(/^Also show me who comes back/).check();
  await press(page, "Go to Shopify");
  await page.getByRole("link", { name: "Allow" }).click();
  await page.getByRole("link", { name: /^1 order to look at/ }).click({ timeout: 20_000 });
  await press(page, "Add 1 order");
  await expect(title(page)).toHaveText(/last week$/);
  const told = await fetch(`${stand.api}/v1/shop/webhooks/shopify`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-shopify-topic": "customers/data_request",
      "x-shopify-hmac-sha256": "fake",
    },
    body: JSON.stringify({ store: "blue-door.myshopify.com", email: "omar@example.com" }),
  });
  expect(told.status).toBe(200);
  const mail = await seeMail("5.84", ANA, "customer_asks");
  expect(mail.text).toContain("Omar Haddad");
  expect(mail.text).toContain("1, on Tue, Apr 6, 2027");
});

test("before Shopify and Square have said yes to us, one can only ask to be told", async ({
  page,
  given,
  stand,
}) => {
  await given.ask("cannotConnect");
  await workAs(page, given, stand.url, "ana", SOURCES);
  await expect(page.getByRole("heading", { name: "Soon without typing" })).toBeVisible();
  await press(page, "Tell me when: Shopify");
  await expect(page.getByText("We will tell you")).toBeVisible();
});
