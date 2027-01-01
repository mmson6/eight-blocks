import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { GUJI, open, PINK, press, title } from "../src/shop";
import { addToBag, fillCard, GUJI as GUJI_PAGE, payButton } from "../src/shopping";
import { DANA, expect, type Given, type Page, test } from "../src/test";

// What somebody has tried, with their own notes (Web 12.8), and bringing a friend (12.10, App 1.4). Today is Thursday, April 15,
// 2027.

const signIn = (page: Page, given: Given, url: string, email = DANA, name = "Dana Kim") =>
  given.signedIn(page.context(), url, { email, name });
const had = async (given: Given, coffee: string) => {
  const { number } = await given.order({ lines: [{ coffee }] });
  await given.until(number, "handed_over");
  return number;
};
const row = (page: Page, coffee: string) => page.getByRole("listitem").filter({ hasText: coffee });

test("what I have tried: an answer, a note that only I see, and another mind", { tag: "@s32" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await signIn(page, given, stand.url);
  await page.goto("/account/notes");
  await expect(page.getByText(/^Nothing yet\. What you buy stands here/)).toBeVisible();
  await see("12.8");

  await had(given, GUJI);
  const pink = await had(given, PINK);
  await page.reload();
  await expect(page.getByText("2 coffees from 2 of the 3 roasters here")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What do you say?" })).toBeVisible();

  // The question of a week later ends here.
  await given.clock({ days: 8 });
  await page.goto(`/orders/${pink}/again`);
  await press(page, "Not really");
  await press(page, "Too sour");
  await page.getByLabel("A note for yourself").fill("Try it as espresso.");
  await press(page, "Send");
  await expect(title(page)).toHaveText("What I have tried");
  await expect(page.getByRole("heading", { name: "Not for me" })).toBeVisible();
  await expect(row(page, "Colombia Pink Bourbon")).toContainText("Try it as espresso.");

  await press(page, "Say it: Ethiopia Guji Hambela");
  const sheet = page.getByRole("dialog", { name: "Ethiopia Guji Hambela" });
  await sheet.getByLabel("Your note").fill("Peachy as pour-over. Too light for milk.");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet.getByText("Again, or not for you? One tap is enough.")).toBeVisible();
  await sheet.getByRole("button", { name: "Would buy again" }).click();
  await see("12.8");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();
  await expect(row(page, "Ethiopia Guji Hambela")).toContainText("Peachy as pour-over.");
  await see("12.8");

  // They think better of it.
  await press(page, "Edit: Colombia Pink Bourbon");
  const pinkSheet = page.getByRole("dialog", { name: "Colombia Pink Bourbon" });
  await expect(pinkSheet.getByRole("button", { name: "Not for me" })).toHaveAttribute("aria-pressed", "true");
  await pinkSheet.getByRole("button", { name: "Would buy again" }).click();
  await pinkSheet.getByLabel("Your note").fill("");
  await pinkSheet.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Not for me" })).toHaveCount(0);
  await expect(row(page, "Colombia Pink Bourbon")).not.toContainText("espresso");
  await open(page, "Colombia Pink Bourbon");
  await expect(title(page)).toHaveText("Colombia Pink Bourbon");
});

test("bring a friend: the link, the first bag, and points for both", { tag: "@s38" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await signIn(page, given, stand.url);
  await page.goto("/account/invite");
  await expect(title(page)).toHaveText("Bring a friend, both get 150P");
  const link = page.getByText(/\/hi\/dana$/);
  await expect(link).toBeVisible();
  await see("12.10");
  await page.goto("/hi/dana");
  await expect(title(page)).toHaveText("This is your own link.");

  // Min opens it on her own phone, and buys without an account.
  await page.context().clearCookies();
  await page.goto("/hi/dana");
  await expect(title(page)).toHaveText("Your first bag comes with 150 points.");
  await expect(page.getByText("From Dana")).toBeVisible();
  await expect(page.getByText(/It adds to the \$3\.00 off at every new roaster\./)).toBeVisible();
  await see("12.10");
  await open(page, "See coffee near you");
  await addToBag(page, GUJI_PAGE);
  await page.getByRole("link", { name: "Check out" }).filter({ visible: true }).first().click();
  await page.getByLabel("Email").fill("min@example.com");
  await page.getByLabel("Name for pickup").fill("Min Park");
  await fillCard(page, "4242424242426500");
  await payButton(page).click();
  await expect(title(page)).toContainText("Thanks, Min.");
  await expect(page.getByRole("heading", { name: "150 points wait for you" })).toBeVisible();
  await expect(page.getByText(/^Dana and you get the same, when you have your coffee\./)).toBeVisible();

  const order = page.getByRole("link", { name: /^Roasts Tuesday/ });
  const number = (await order.getAttribute("href"))?.split("/").at(-1) ?? "";
  await signIn(page, given, stand.url, "min@example.com", "Min Park");
  await page.goto("/account/points");
  await expect(page.getByText("A friend sent you")).toBeVisible();
  await expect(page.getByText("On the way, yours when you have your first coffee")).toBeVisible();
  await given.until(number, "handed_over");
  await given.clock({ minutes: 11 });
  await page.reload();
  await expect(page.getByText("169P, $3.38")).toBeVisible();
  await page.goto("/hi/dana");
  await expect(title(page)).toHaveText("You know us already.");
  await open(page, "Get my link");
  await expect(page.getByText(/\/hi\/min$/)).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, given, stand.url);
  await page.goto("/account/invite");
  await expect(page.getByText("1 friend", { exact: true })).toBeVisible();
  await expect(page.getByText("150P, $3.00")).toBeVisible();
  await page.goto("/account/points");
  await expect(page.getByText("You brought a friend")).toBeVisible();
});

test("one of us ends the invitations, and a link leads nowhere", {
  annotation: only("An invitation without points leads nowhere."),
}, async ({ page, given, stand, see }) => {
  await signIn(page, given, stand.url);
  await page.goto("/account/invite");
  await expect(page.getByText(/\/hi\/dana$/)).toBeVisible();
  await workAsUs(page, given, stand.url, "/discounts");
  await page.getByLabel("For bringing a friend, each of the two").fill("0");
  await page.getByRole("region", { name: "Points" }).getByRole("button", { name: "Save" }).click();
  await expect(page.getByText(/nobody can bring a friend\. Since/)).toBeVisible();
  await see("10.14");
  await page.context().clearCookies();
  await signIn(page, given, stand.url);
  await page.goto("/account/invite");
  await expect(page.getByText(/^Nobody can invite right now\./)).toBeVisible();
  await page.context().clearCookies();
  const answer = await page.goto("/hi/dana");
  expect(answer?.status()).toBe(404);
});
