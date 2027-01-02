import path from "node:path";
import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { open, press, title, workAs } from "../src/shop";
import { type BrowserContext, expect, type Given, type Page, test } from "../src/test";

// From a public page to a shop that takes orders (Web group 6). Halsted Street Coffee has a page and no owner.

const SLUG = "halsted-street-coffee";
const NAME = "Halsted Street Coffee";
const SHOP_MAIL = "hello@halsted-street.example";
const BEN = { email: "ben@halsted-street.example", name: "Ben Cole" };
const SHOP = `/roaster/${SLUG}`;
const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");

/** The six numbers in the subject of an email. */
const codeIn = async (given: Given, to: string, template: string): Promise<string> => {
  const found = /\b(\d{3})\s?(\d{3})\b/.exec((await given.mail(to, template)).subject);
  return `${found?.[1]}${found?.[2]}`;
};
const wrongOne = (code: string) => (code === "111111" ? "222222" : "111111");
/** Ben has the page already: he signed in with the address on the website. */
async function owned(page: Page, given: Given, context: BrowserContext, url: string): Promise<void> {
  await given.signedIn(context, url, { email: SHOP_MAIL, name: BEN.name });
  await page.goto(`/claim/${SLUG}`);
  await press(page, "Send the code");
  await expect(title(page)).toHaveText(`${NAME} is yours`);
}
const upload = (page: Page, words: string) =>
  page.locator("label", { hasText: words }).locator("input[type=file]").setInputFiles(PHOTO);

test("an owner reads what it costs, finds the page, and proves it with a code", { tag: "@s45" }, async ({
  page,
  given,
  see,
}) => {
  await page.goto("/for-roasteries");
  await expect(page.getByText("$21.06")).toBeVisible();
  await expect(page.getByText("25% to us, plus the card fee")).toBeVisible();
  await see("6.1");
  await page.getByRole("link", { name: "Try your own numbers" }).first().click();
  await expect(title(page)).toHaveText("What would you keep?");
  await expect(page.getByText("$1,557")).toBeVisible();
  await page.getByLabel("Already your customers").press("End");
  await expect(page.getByText("$1,685")).toBeVisible();
  await expect(page.getByText("0.0%")).toBeVisible();
  await see("6.2");
  // Numbers beside sliders that they do not fit would be a promise that nobody made.
  await page.route("**/v1/shop/fees*", (route) => route.abort());
  await page.getByLabel("Already your customers").press("Home");
  await expect(page.getByText("these numbers do not fit your sliders")).toBeVisible();
  await page.unroute("**/v1/shop/fees*");
  await page.getByLabel("Already your customers").press("End");
  await expect(page.getByText("these numbers do not fit your sliders")).toBeHidden();
  await open(page, "Find my roastery");
  await page.getByLabel("Roastery name").fill("halsted");
  await expect(page.getByRole("heading", { name: NAME })).toBeVisible();
  await see("6.3");
  await open(page, `This is mine: ${NAME}`);

  await expect(title(page)).toHaveText(`Show us ${NAME} is yours`);
  await expect(page.getByText(/Email a code to h•+@halsted-street.example/)).toBeVisible();
  await press(page, "Send the code");
  await expect(page.getByText("Type your name, so that we know whose page it is.")).toBeVisible();
  await page.getByLabel("Your name").fill(BEN.name);
  await page.getByLabel("Your email").fill(BEN.email);
  await see("6.4");
  await press(page, "Send the code");
  // First who he is, then whether the shop is his.
  await expect(title(page)).toHaveText("First, is this your email?");
  await page.getByLabel("Code").fill(await codeIn(given, BEN.email, "sign_in_code"));
  await expect(title(page)).toHaveText("Type the code");
  await expect(page.getByText(/We sent 6 numbers to h•+@halsted-street.example/)).toBeVisible();
  await see("6.12");
  await given.mail(SHOP_MAIL, "claim_code");
  const code = await codeIn(given, SHOP_MAIL, "claim_code");
  await page.getByLabel("Code").fill(wrongOne(code));
  await expect(page.getByText("That is not right. You have 4 more tries.")).toBeVisible();
  await page.getByLabel("Code").fill(code);
  await expect(title(page)).toHaveText(`${NAME} is yours`);
  await see("6.18");
  await given.mail(BEN.email, "page_is_yours");
});

test("a voice reads the code, and an old link leads to where things stand", { tag: "@s46" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, BEN);
  await page.goto(`/claim/${SLUG}/code`);
  await expect(title(page)).toHaveText(`Show us ${NAME} is yours`);
  await page.getByRole("radio", { name: /^Call/ }).check();
  await press(page, "Call the shop");
  await expect(title(page)).toHaveText("Your phone is ringing");
  await see("6.16");
  await press(page, "Call again");
  await expect(page.getByText(/^We are calling again\.|Wait a minute/)).toBeVisible();
  const [call] = await given.ask<{ code: string; to: string }[]>("calls");
  expect(call?.to).toBe("(773) 555-0118");
  await page.getByLabel("The six numbers").fill(call?.code ?? "");
  await expect(title(page)).toHaveText(`${NAME} is yours`);
  await page.goto(`/claim/${SLUG}`);
  await expect(title(page)).toHaveText(`${NAME} is yours`);
});

test("a word on the website, or the license, which one of us compares", { tag: ["@s46", "@s56"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, BEN);
  await page.goto(`/claim/${SLUG}`);
  await page.getByRole("radio", { name: /^Another way/ }).check();
  await press(page, "Go on");
  await expect(title(page)).toHaveText("Another way");
  await given.ask("website", { host: "halsted-street.example", words: "Coffee since 2011" });
  await press(page, "I put the word there");
  await expect(page.getByText(/We do not see it yet/)).toBeVisible();
  await see("6.17");
  await page.getByRole("radio", { name: /^We come by/ }).check();
  await expect(page.getByLabel("When?")).toContainText("Mon, Apr 19, 10:00 am");

  await page.getByRole("radio", { name: /^Send your business license/ }).check();
  await press(page, "Send the license");
  await expect(page.getByText("Type the number that stands on the license.")).toBeVisible();
  await page.getByLabel("License number").fill("2901177");
  await upload(page, "Add the license");
  await expect(page.getByText("cup.jpg")).toBeVisible();
  await press(page, "Send the license");
  await expect(title(page)).toHaveText("We are checking your license");
  await expect(page.getByText("By Fri, Apr 16, 6:00 pm")).toBeVisible();
  await see("6.10");

  await given.ask("claim", {
    listing: SLUG,
    yes: false,
    note: "The photo is cut off at the bottom, so we cannot see the date.",
  });
  await page.reload();
  await expect(title(page)).toHaveText("We could not confirm it");
  await expect(page.getByText(/cut off at the bottom/)).toBeVisible();
  await see("6.11");
  await given.mail(BEN.email, "claim_refused");
  await open(page, "Try again");
  await expect(title(page)).toHaveText(`Show us ${NAME} is yours`);
  await page.getByRole("radio", { name: /^Another way/ }).check();
  await press(page, "Go on");
  const word = /eightblocks-\d{4}/.exec((await page.getByText(/eightblocks-\d{4}/).textContent()) ?? "")?.[0];
  await given.ask("website", { host: "halsted-street.example", words: `Coffee since 2011 ${word}` });
  await press(page, "I put the word there");
  await expect(title(page)).toHaveText(`${NAME} is yours`);
});

test("somebody has the page already: the owner is asked", { tag: "@s53" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await page.goto("/claim/blue-door");
  await expect(title(page)).toHaveText("This page already has an owner");
  await given.signedIn(page.context(), stand.url, BEN);
  await page.reload();
  await see("6.14");
  await press(page, "Continue");
  await expect(title(page)).toHaveText("We asked the owner");
  await expect(page.getByText("Until Sun, Apr 18, 9:12 am")).toBeVisible();
  await see("6.10");
  // Three days without an answer are a no.
  await given.clock({ days: 3, minutes: 11 });
  await page.reload();
  await expect(title(page)).toHaveText("Not this time");
  await see("6.11");
});

test("the owner says that it is wrong: only the license counts", {
  annotation: only("A page that has an owner changes hands only with a license."),
  tag: "@s46",
}, async ({ page, given, stand, see }) => {
  await given.signedIn(page.context(), stand.url, BEN);
  await page.goto("/claim/blue-door");
  await page.getByRole("radio", { name: /^I am the owner/ }).check();
  await press(page, "Continue");
  await expect(page.getByText("The present owner hears about it")).toBeVisible();
  await page.getByLabel("License number").fill("2901177");
  await upload(page, "Add the license");
  await expect(page.getByText("cup.jpg")).toBeVisible();
  await see("6.17");
  await press(page, "Send the license");
  await expect(title(page)).toHaveText("We are checking your license");
  await given.ask("claim", { listing: "blue-door" });
  await page.reload();
  await expect(title(page)).toHaveText("We asked the owner");

  // Until that is settled the present owner cannot move the money somewhere else.
  await page.context().clearCookies();
  await workAs(page, given, stand.url, "ana", "/open/bank");
  await expect(page.getByText("Somebody else says that this roastery is theirs")).toBeVisible();
  await expect(page.getByRole("button", { name: "Change the bank" })).toBeHidden();
});

test("two want the same page, and the second one has only written from the shop's account", {
  tag: "@s46",
}, async ({ page, given, stand }) => {
  await given.ask("claims", { listing: SLUG, ...BEN, how: "instagram" });
  await given.clock({ minutes: 5 });
  await given.ask("claims", { listing: SLUG, email: "eve@example.com", name: "Eve Stone", how: "license" });
  // We look at the newest one first, and then she is the owner who has to be asked.
  await given.ask("claim", { listing: SLUG });
  await given.ask("claim", { listing: SLUG });
  await given.clock({ days: 3, minutes: 11 });
  const mail = await given.mail(BEN.email, "claim_needs_license");
  expect(mail.subject).toBe(`About ${NAME}`);
  await given.signedIn(page.context(), stand.url, BEN);
  await openLink(page, mail, "Send the license");
  await expect(page.getByLabel("License number")).toBeVisible();
});

test("not listed, roasting at home, and something on a page is wrong", { tag: ["@s54", "@s55"] }, async ({
  page,
  see,
}) => {
  await page.goto("/claim?q=bucktown");
  await expect(page.getByText(/We found nothing for “bucktown”/)).toBeVisible();
  await open(page, /^Add it/);
  await press(page, "Send");
  await expect(page.getByText("Type the name of the roastery.")).toBeVisible();
  await page.getByLabel("Roastery name").fill("Bucktown Beans");
  await page.getByLabel("Address where you roast").fill("1901 N Damen Ave, Chicago, IL 60647");
  await page.getByLabel("Your name").fill("Rosa Lind");
  await page.getByLabel("Your email").fill("rosa@example.com");
  await see("6.13");
  await press(page, "Send");
  await expect(title(page)).toHaveText("We look at it");

  await page.goto("/claim/home");
  await see("6.24");
  await page.getByLabel("Email").fill("kim@example.com");
  await press(page, "Tell me");
  await expect(title(page)).toHaveText("We will tell you.");

  await page.goto(`/chicago/roasters/${SLUG}`);
  await open(page, "Tell us.");
  await expect(title(page)).toHaveText("What is wrong?");
  await press(page, "Send");
  await expect(page.getByText("Tell us what is right, so that we can check it.")).toBeVisible();
  await page.getByLabel("What is right?").fill("They open at 7:30 on weekdays now.");
  await see("6.23");
  await press(page, "Send");
  await expect(title(page)).toHaveText("Thank you");
});

test("a page without orders, kept by its roastery", { tag: "@s47" }, async ({ page, given, stand, see }) => {
  await owned(page, given, page.context(), stand.url);
  await open(page, "Fix my page");
  await expect(title(page)).toHaveText("Your page is live");
  await see("6.19");
  await open(page, "Write: Your story");
  await page.getByLabel("About you").fill("We roast on Mondays, behind the counter.");
  await page.getByLabel(/^A bag costs from/).fill("26");
  await press(page, "Save");
  await expect(page.getByText("The lower price comes first.")).toBeVisible();
  await page.getByLabel(/^A bag costs from/).fill("19");
  await press(page, "Save");
  await expect(page.getByText("Saved. Your page has it now.")).toBeVisible();
  await page.goto(`${SHOP}/pickup`);
  await expect(title(page)).toHaveText("Hours and address");
  await expect(page.getByText("Offer pickup")).toHaveCount(0);
  await page.goto(`/chicago/roasters/${SLUG}`);
  await expect(page.getByText("We roast on Mondays, behind the counter.")).toBeVisible();
  await expect(page.getByText("$19 to $24")).toBeVisible();
  await expect(page.getByText("The roastery keeps this page up to date, since Apr 15, 2027.")).toBeVisible();
  await expect(page.getByText("Is this your roastery?")).toHaveCount(0);
});

test("seven steps, one look, and the shop opens by itself", { tag: "@s49" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  test.setTimeout(120_000);
  await page.goto(`/chicago/roasters/${SLUG}`);
  await page.getByLabel("Email").fill("nora@example.com");
  await press(page, "Tell me");
  await expect(title(page)).toHaveText("We will tell you.");
  await owned(page, given, page.context(), stand.url);
  await open(page, "Start");
  await expect(title(page)).toHaveText("Seven steps to your first order");

  await open(page, /^Business details/);
  await page.getByLabel("Legal business name").fill("Halsted Street Coffee LLC");
  await page.getByLabel("Business address").fill("2200 N Halsted St, Chicago, IL 60614");
  await page.getByLabel("Which paper is it?").selectOption({ label: "Wholesale license only" });
  await expect(page.getByText("With this one alone you cannot open yet")).toBeVisible();
  await page.getByLabel("Which paper is it?").selectOption({ label: "Retail food license or permit" });
  await page.getByLabel("License number").fill("2901177");
  await upload(page, "Add the license");
  await expect(page.getByText("cup.jpg")).toBeVisible();
  await page.getByLabel("Illinois tax account").fill("4417-2201");
  await see("6.6");
  await press(page, "Save");
  await expect(title(page)).toHaveText("One of seven done");
  await expect(page.getByText("Your license is with us, we look at it")).toBeVisible();

  await page.goto(`${SHOP}/open/check`);
  await expect(page.getByText("Before you can open")).toBeVisible();
  await expect(page.getByRole("link", { name: "Sign the agreement" })).toBeVisible();

  await page.goto(`${SHOP}/open/agreement`);
  await expect(page.getByText(/You are one of the first ten shops/)).toBeVisible();
  await press(page, "Sign");
  await expect(page.getByText(/Check the box first/)).toBeVisible();
  await page.getByLabel(/^I can sign for Halsted Street Coffee LLC/).check();
  await page.getByLabel("Type your name to sign").fill(BEN.name);
  await see("6.7");
  await press(page, "Sign");
  await expect(title(page)).toHaveText("Two of seven done");
  await see("6.5");

  await page.goto(`${SHOP}/pickup`);
  await page.getByRole("switch", { name: "Offer pickup" }).click();
  await press(page, "Save");
  await expect(page.getByText("Saved. Your page has it now.")).toBeVisible();
  await page.goto(`${SHOP}/days/tuesday`);
  await press(page, "Save");
  await expect(title(page)).toHaveText("Roast days");
  await page.goto(`${SHOP}/coffees/new`);
  await page.getByLabel("Name", { exact: true }).fill("Kenya Karimikui");
  await page.getByLabel("Taste").selectOption("fruity_bright");
  await page.getByLabel(/^Price of a/).fill("23.00");
  await page.getByLabel("Roast day").selectOption({ label: "Tuesday" });
  await press(page, "Put it on sale");
  await expect(title(page)).toHaveText("Coffees");
  await page.goto(`${SHOP}/open/check`);
  await expect(page.getByText("Kenya Karimikui")).toBeVisible();
  await page.getByLabel("When do you want to open?").selectOption({ label: "Mon, Apr 19" });
  await expect(page.getByText("Your first roast here would be Tue, Apr 20")).toBeVisible();
  await expect(page.getByText(/One person asked to be told when you open/)).toBeVisible();
  await see("6.9");
  await press(page, "Send it to us and open");
  await expect(title(page)).toHaveText("You open on Monday, Apr 19");
  await see("6.21");

  await given.ask("paper", { shop: SLUG });
  await given.ask("opening", { shop: SLUG });
  await given.mail(SHOP_MAIL, "opening_is_set");
  await page.reload();
  await expect(page.getByText("We looked at everything, and it is right.")).toBeVisible();
  await given.clock({ to: "2027-04-19T13:06:00Z" });
  await page.goto(SHOP);
  await expect(page.getByText("You are open")).toBeVisible();
  await given.mail("nora@example.com", "tell_who_asked");
  await page.goto(`/chicago/roasters/${SLUG}`);
  await expect(page.getByText("Kenya Karimikui").first()).toBeVisible();
});

test("our look finds something, and the owner reads what", {
  annotation: only("Both things that we can ask for before a shop opens, as its owner reads them."),
  tag: "@s56",
}, async ({ page, given, stand, see }) => {
  await given.ask("almostOpen", { listing: SLUG, email: SHOP_MAIL, name: BEN.name });
  await given.signedIn(page.context(), stand.url, { email: SHOP_MAIL });
  await page.goto(`${SHOP}/open/wait`);
  await expect(title(page)).toHaveText("You open on Monday, Apr 19");
  await given.ask("opening", { shop: SLUG, yes: false, change: "The photo of the Kenya shows another bag." });
  await given.mail(SHOP_MAIL, "not_open_yet");
  await page.reload();
  await expect(title(page)).toHaveText("Something has to change first");
  await expect(page.getByText("The photo of the Kenya shows another bag.")).toBeVisible();
  await see("6.21");
  await given.ask("paper", { shop: SLUG, yes: false, note: "This is the license of another address." });
  await page.goto(`${SHOP}/open/business`);
  await expect(page.getByText(/This is the license of another address/)).toBeVisible();
  await see("6.11", "6.6");
});

test("money waits, and an owner connects the bank", { tag: "@s49" }, async ({ page, given, stand, see }) => {
  const { number } = await given.order({
    email: "dana@example.com",
    name: "Dana Kim",
    lines: [{ coffee: "blue-door/ethiopia-guji-hambela" }],
  });
  await given.until(number, "handed_over");
  await given.ask("noBank", { shop: "blue-door" });
  await given.clock({ to: "2027-04-23T15:00:00Z" });
  await given.mail("ana@bluedoorroasters.example", "money_waits");
  await given.signedIn(page.context(), stand.url, { email: "ana@bluedoorroasters.example" });
  await page.goto("/roaster/blue-door/payouts");
  await expect(page.getByText("No bank is connected yet")).toBeVisible();
  await open(page, "Connect your bank");
  await expect(title(page)).toHaveText("Where should we send your money?");
  await expect(page.getByText("Connect by Tue, Apr 27 and it arrives Fri, Apr 30.")).toBeVisible();
  await expect(page.getByText(/If no bank is here by Fri, Apr 30/)).toBeVisible();
  await see("6.8");
  await press(page, "Start");
  await page.getByLabel("Account number").fill("000123456789");
  await press(page, "Connect this bank");
  await expect(page.getByText("Your money goes to the account ending 6789")).toBeVisible();
  await see("6.8");
});
