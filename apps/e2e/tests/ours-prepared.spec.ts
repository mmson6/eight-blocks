import path from "node:path";
import { workAsUs } from "../src/ours";
import { open, press, title } from "../src/shop";
import { expect, type Page, type SentMail, test } from "../src/test";

// We were at a roastery and type its shop in at the counter. Its owner gets one button, looks through it line by line, and
// signs, keeps only the page, or wants none of it (Web 10.23, 5.56, 6.20). It is Thursday, April 15, 2027.

const KEDZIE = "kedzie-roasting-works";
const NAME = "Kedzie Roasting Works";
const PAGE = `/chicago/roasters/${KEDZIE}`;
const KIM = "kim@kedzie-roasting.example";
const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");

/** The page behind the button of the email. */
const behind = (mail: SentMail): string => {
  const link = /\/prepared\/[^\s?]+/.exec(mail.text)?.[0];
  if (!link) throw new Error("There is no button in this email");
  return link;
};
const line = (page: Page, name: string) => page.getByRole("listitem").filter({ hasText: name });

test("one of us types a shop in at the counter, with a phone", { tag: "@s94" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAsUs(page, given, stand.url, `/listings/${KEDZIE}`);
  await press(page, "Prepare their shop");
  await page.getByRole("dialog").getByLabel("When were you there?").fill("2027-04-14");
  await see("10.10");
  await page.getByRole("dialog").getByRole("button", { name: "Begin" }).click();
  await expect(title(page)).toHaveText(`Prepare ${NAME}`);
  await expect(page.getByText(/Visited Wed, Apr 14/)).toBeVisible();
  await expect(line(page, "Coffees").getByText("Not yet")).toBeVisible();
  await see("10.23");

  await open(page, "Open Coffees");
  await expect(page.getByText(`You type this for ${NAME}.`)).toBeVisible();
  // What stands in their own store comes in only when they start it themselves.
  await expect(page.getByRole("link", { name: /Import|Bring in/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Add one by hand" }).click();
  await page.getByLabel("Name").fill("Colombia Huila");
  await page.getByLabel("Taste").selectOption("chocolate_nutty");
  await page.getByLabel(/^Price of a 12 oz bag/).fill("21");
  await press(page, "Put it on sale");
  // It waits for a roast day, and comes with it.
  await expect(title(page)).toHaveText("Colombia Huila");
  await open(page, "Back to the list");
  await expect(line(page, "Coffees").getByText("0 on sale, 1 not yet")).toBeVisible();
  await open(page, "Open Roast days");
  await open(page, "Add Monday");
  await expect(page.getByRole("checkbox", { name: "Colombia Huila" })).toBeChecked();
  await press(page, "Save");
  await expect(page.getByText("Colombia Huila is on sale from the day you open")).toBeVisible();
  await open(page, "Back to the list");
  await expect(line(page, "Coffees").getByText("1 on sale")).toBeVisible();

  await open(page, "Open Page");
  await page.getByLabel("About you").fill("We roast on Mondays, and the door is open while we do.");
  await page.locator('input[type="file"]').first().setInputFiles(PHOTO);
  await expect(page.getByRole("img", { name: NAME })).toHaveCount(1);
  await press(page, "Save");
  await expect(page.getByText("Saved. Nobody else sees it yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "See it as a customer" })).toHaveCount(0);
  await open(page, "Back to the list");
  await expect(line(page, "Page").getByText("Done")).toBeVisible();

  await open(page, "Open License and tax number");
  await expect(title(page)).toHaveText("Business details");
  await page.goto(`/admin/roasteries/${KEDZIE}/prepare`);
  await page.getByLabel("Who is it for?").fill("Kim");
  await press(page, "Send it to Kim");
  await expect(page.getByText("Type the email address that they read every day.")).toBeVisible();
  await press(page, "Save and finish later");
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();
  // Nobody outside knows about it.
  await page.context().clearCookies();
  await page.goto(PAGE);
  await expect(title(page)).toHaveText(NAME);
  await expect(page.getByText("the door is open while we do")).toHaveCount(0);
  await page.goto(`/roaster/${KEDZIE}/coffees`);
  await expect(page).toHaveURL(/\/signin/);
});

test("the owner looks at each line, changes one, and signs", { tag: "@s48" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await given.ask("typedIn", { listing: KEDZIE });
  await workAsUs(page, given, stand.url, `/roasteries/${KEDZIE}/prepare`, "jamie");
  await page.getByLabel("Who is it for?").fill("Kim");
  await page.getByLabel("Send it to").fill(KIM);
  await page.getByLabel(/^A line from you/).fill("Thank you for the espresso.");
  await press(page, "Send it to Kim");
  await expect(page.getByText("Kim has not opened it yet")).toBeVisible();
  await expect(page.getByText(/The button works until Apr 29/)).toBeVisible();
  await see("10.23");
  const mail = await seeMail("5.56", KIM, "shop_is_prepared");
  expect(mail.subject).toBe("Your page is ready to check, Kim");

  // No account and no code: the button went to this inbox.
  await page.context().clearCookies();
  await page.goto(behind(mail));
  await expect(title(page)).toHaveText(`${NAME} is ready for you`);
  await expect(page.getByText("Prepared by Mike on Apr 14, after the visit")).toBeVisible();
  await expect(page.getByText(/20% of a first order until Oct 18, then 25%/)).toBeVisible();
  await see("6.20");
  await press(page, "It is right: Your page");
  await expect(page).toHaveURL(new RegExp(`/roaster/${KEDZIE}/prepared$`));
  await expect(line(page, "Your page").getByText("Right", { exact: true })).toBeVisible();
  await press(page, "It is right: Two coffees");
  await expect(line(page, "Two coffees").getByText("Right", { exact: true })).toBeVisible();
  await press(page, "Change: Your page");
  await page.getByLabel("About you").fill("We roast on Mondays. Come and smell it.");
  await press(page, "Save");
  await expect(page.getByText("Saved. Nobody else sees it yet.")).toBeVisible();

  await page.goto(`/roaster/${KEDZIE}/open`);
  await open(page, "Look through it on one page, and sign");
  await press(page, "Sign and open on Apr 19");
  await expect(page.getByText("Check the first box when you have looked at everything.")).toBeVisible();
  await page.getByRole("checkbox", { name: "I looked at everything and it is right" }).check();
  await page.getByRole("checkbox", { name: /^I can sign for Kedzie Roasting Works LLC/ }).check();
  await press(page, "Sign and open on Apr 19");
  await expect(page.getByText("Type your name to sign.")).toBeVisible();
  await page.getByLabel("Type your name to sign").fill("Kim Park");
  await see("6.20");
  await press(page, "Sign and open on Apr 19");
  await expect(page).toHaveURL(new RegExp(`/roaster/${KEDZIE}/open/wait$`));
  await see("6.21");
  await page.goto(PAGE);
  await expect(page.getByText("We roast on Mondays. Come and smell it.").first()).toBeVisible();

  // For us it is a shop like every other one now.
  await workAsUs(page, given, stand.url, `/roasteries/${KEDZIE}/prepare`);
  await expect(page).toHaveURL(new RegExp(`/admin/roasteries/${KEDZIE}$`));
  await expect(page.getByText("They want to open Mon, Apr 19.")).toBeVisible();
});

test("somebody with an account signs in first, and keeps only the page", { tag: "@s48" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: KIM, name: "Kim Park" });
  await page.context().clearCookies();
  await given.ask("typedIn", { listing: KEDZIE, to: KIM });
  const button = behind(await given.mail(KIM, "shop_is_prepared"));

  await given.signedIn(page.context(), stand.url, { email: "dana@example.com", name: "Dana Kim" });
  await page.goto(button);
  await expect(page.getByText(/you are signed in as/)).toContainText("dana@example.com");
  await see("6.20");
  await press(page, "Go on with the other address");
  await expect(page.getByLabel("Email")).toHaveValue(KIM);
  await press(page, "Email me a code");
  const code = (await given.mail(KIM, "sign_in_code")).subject.replace(/\D/g, "");
  await page.getByLabel("Code").fill(code);
  await expect(title(page)).toHaveText(`${NAME} is ready for you`);
  await press(page, "Only keep my page, no orders");
  await expect(page).toHaveURL(new RegExp(`/roaster/${KEDZIE}$`));
  await see("6.19");
  await page.goto(button);
  await expect(title(page)).toHaveText(`${NAME} is yours already`);
  await open(page, "Open it");
  await expect(page).toHaveURL(new RegExp(`/roaster/${KEDZIE}$`));
});

test("they do not want it, and it is gone the same minute", { tag: "@s48" }, async ({
  page,
  given,
  stand,
}) => {
  await given.ask("typedIn", { listing: KEDZIE, to: KIM });
  const button = behind(await given.mail(KIM, "shop_is_prepared"));
  await page.goto(`${button}?no=1`);
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Delete what we typed?")).toBeVisible();
  await sheet.getByRole("button", { name: "Keep it" }).click();
  await press(page, "I do not want it");
  await sheet.getByRole("button", { name: "Delete it" }).click();
  await expect(sheet.getByText("It is deleted")).toBeVisible();
  await page.goto(button);
  await expect(title(page)).toHaveText("This button does not work any more");
  await workAsUs(page, given, stand.url, `/listings/${KEDZIE}`);
  await expect(page.getByText(/They did not want the shop that we had typed in/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Prepare their shop" })).toBeVisible();
});

test("somebody began, and does not want it after all", { tag: "@s48" }, async ({ page, given }) => {
  await given.ask("typedIn", { listing: KEDZIE, to: KIM });
  await page.goto(behind(await given.mail(KIM, "shop_is_prepared")));
  await press(page, "It is right: Your page");
  await expect(line(page, "Your page").getByText("Right", { exact: true })).toBeVisible();
  // Another day they are signed in, and come without the button.
  await page.goto(`/roaster/${KEDZIE}/prepared`);
  await press(page, "I do not want it");
  await page.getByRole("dialog").getByRole("button", { name: "Delete it" }).click();
  await expect(page.getByRole("dialog").getByText("It is deleted")).toBeVisible();
  await page.goto(`/roaster/${KEDZIE}`);
  await expect(title(page)).toHaveText("There is no page here.");
  await page.goto(PAGE);
  await expect(page.getByText("Not on Eight Blocks yet")).toBeVisible();
});
