import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { DOOR, GUJI, open, press, TEAM, title, workAs } from "../src/shop";
import { DANA, expect, type Page, type SentMail, test } from "../src/test";

// Who works at a shop, the page behind an invite, handing it over, leaving, and the question of January
// (Web 9.4, 9.6, 9.7, 9.9, 6.15, 6.22).

const ANA = "ana@bluedoorroasters.example";
const sam = { email: "sam@example.com" };
const seen = (page: Page, text: string | RegExp) => page.getByText(text).filter({ visible: true }).first();
/** The page behind the button of an email. */
const behind = (mail: SentMail): string => {
  const link = /href="[^"]*(\/(?:join|roaster)\/[^"]+)"/.exec(mail.html)?.[1];
  if (!link) throw new Error(`No button in "${mail.subject}"`);
  return link.replaceAll("&amp;", "&");
};

test("somebody is invited, joins, may do more, and is out", { tag: "@s71" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/team");
  await page.getByLabel("Email", { exact: true }).fill("mia@bluedoorroasters.example");
  await press(page, "Send an invite");
  await expect(page.getByText("They are on your team already.")).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill(sam.email);
  await press(page, "Send an invite");
  await expect(page.getByText(/The invite is on its way to sam@example.com/)).toBeVisible();
  await expect(seen(page, /^Invited Apr 15, staff/)).toBeVisible();
  await see("9.4");
  const invite = behind(await given.mail(sam.email, "team_invite"));

  // The link was passed on to somebody who is signed in as another person.
  await page.goto(invite);
  await expect(title(page)).toHaveText("This invite is for somebody else");
  await see("6.15");
  await page.context().clearCookies();
  await page.goto(invite);
  await expect(title(page)).toHaveText("Join Blue Door Roasters");
  await expect(page.getByText(/Ana Reyes invited you as staff/)).toBeVisible();
  await open(page, "Sign in and join");
  await expect(page.getByLabel("Email")).toHaveValue(sam.email);
  await press(page, "Email me a code");
  const code = /\b(\d{3})\s?(\d{3})\b/.exec((await given.mail(sam.email, "sign_in_code")).subject);
  await page.getByLabel("Code").fill(`${code?.[1]}${code?.[2]}`);
  await expect(page.getByLabel("Your name")).toBeVisible();
  await page.getByLabel("Your name").fill("Sam Okafor");
  await see("6.15");
  await press(page, "Join");
  await expect(title(page)).toHaveText("Thursday, Apr 15");
  await expect(page).toHaveURL(new RegExp(`${DOOR}$`));
  await given.mail(ANA, "joined_the_team");
  await page.goto(invite);
  await expect(title(page)).toHaveText("This invite was used already");

  await workAs(page, given, stand.url, "ana", "/team");
  await page.getByRole("link", { name: "Edit Sam Okafor" }).filter({ visible: true }).click();
  await expect(title(page)).toHaveText("Sam Okafor");
  await see("9.7");
  await page.getByRole("radio", { name: /^Manager/ }).check();
  await press(page, "Save");
  await expect(title(page)).toHaveText("Team");
  await expect(
    page.getByRole("listitem").or(page.getByRole("row")).filter({ hasText: "Sam Okafor", visible: true }),
  ).toContainText("Manager");
  await page.getByRole("link", { name: "Edit Sam Okafor" }).filter({ visible: true }).click();
  await press(page, "Remove Sam");
  await page.getByRole("dialog").getByRole("button", { name: "Remove Sam" }).click();
  await expect(title(page)).toHaveText("Team");
  await expect(page.getByText("Sam Okafor")).toHaveCount(0);
});

test("an invite has ended, and whoever has it still wants to come in", { tag: "@s71" }, async ({
  page,
  given,
  stand,
}) => {
  await workAs(page, given, stand.url, "ana", "/team");
  await page.getByLabel("Email", { exact: true }).fill(sam.email);
  await press(page, "Send an invite");
  await expect(page.getByText(/The invite is on its way to sam@example.com/)).toBeVisible();
  const invite = behind(await given.mail(sam.email, "team_invite"));
  await given.clock({ days: 8 });
  await page.context().clearCookies();
  await page.goto(invite);
  await expect(title(page)).toHaveText("This invite has ended");
  await press(page, "Ask for a new one");
  await expect(page.getByText(/Blue Door Roasters knows it now/)).toBeVisible();
  const asks = await given.mail(ANA, "invite_wanted");
  expect(asks.text).toContain(sam.email);
});

test("everybody has their own alerts, and nobody but an owner the team", async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "mia", "/team");
  await expect(title(page)).toHaveText("Alerts");
  await expect(page.getByText("Ana Reyes")).toHaveCount(0);
  const each = page.getByRole("switch", { name: "New orders" });
  const daily = page.getByRole("switch", { name: "One email a day instead" });
  // The owner's phone rings for each order. A manager asks for it.
  await expect(each).not.toBeChecked();
  await each.click();
  await expect(each).toBeChecked();
  const saved = page.waitForResponse((r) => r.request().postData()?.includes("new_orders_daily") === true);
  await daily.click();
  await expect(each).not.toBeChecked();
  await saved;
  await see("9.4");
  await page.reload();
  await expect(daily).toBeChecked();
  await expect(each).not.toBeChecked();
  await given.order({ email: DANA, name: "Dana Kim", lines: [{ coffee: GUJI }] });
  await given.clock({ to: "2027-04-15T23:20:00Z" });
  const evening = await given.mail(TEAM.mia.email, "orders_of_the_day");
  expect(evening.subject).toBe("One new order today");
  await openLink(page, evening, "Change it");
  await expect(daily).toBeChecked();

  // These emails say what the shop gets for an order, so staff is not asked.
  await workAs(page, given, stand.url, "jamie", "/team");
  await expect(page.getByRole("switch", { name: "Sound in the browser" })).toBeChecked();
  await expect(each).toHaveCount(0);
  await expect(daily).toHaveCount(0);
});

test("an open screen hears a new order", {
  annotation: only("A new order comes onto the open page."),
}, async ({ page, given, stand, small }) => {
  await given.order({ email: DANA, name: "Dana Kim", lines: [{ coffee: GUJI }] });
  await page.clock.install();
  await workAs(page, given, stand.url, "ana");
  const next = await given.order({ email: "lee@example.com", name: "Lee Park", lines: [{ coffee: GUJI }] });
  await page.clock.fastForward(61_000);
  await expect(page.getByText(`A new order is here: ${next.number}`)).toBeAttached();
  // A phone has no room for the list of what came in, only for what is to do.
  if (!small) await expect(seen(page, /Lee P\./)).toBeVisible();
});

test("somebody asks to come in, and the owner answers", { tag: "@s53" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("asks", { listing: "blue-door", email: "rob@example.com", name: "Rob Lane" });
  const mail = await given.mail(ANA, "someone_asks");
  await workAs(page, given, stand.url, "ana", "/team");
  await expect(page.getByText("Rob Lane asks to join")).toBeVisible();
  await page.goto(behind(mail));
  await expect(title(page)).toHaveText("Rob Lane asks to join");
  await expect(page.getByText("“I work there”", { exact: true })).toBeVisible();
  await see("6.22");
  await press(page, "Send my answer");
  await expect(title(page)).toHaveText("Team");
  await expect(seen(page, "Rob Lane")).toBeVisible();
  await page.goto(behind(mail));
  await expect(page.getByText("You said yes, as staff.")).toBeVisible();
});

test("the roastery changes hands after two yeses", { tag: "@s71" }, async ({ page, given, stand, see }) => {
  const lee = "lee@example.com";
  await workAs(page, given, stand.url, "ana", "/team");
  await open(page, "Hand over the roastery");
  await page.getByLabel("Email of the new owner").fill(ANA);
  await press(page, "Hand over the roastery");
  await expect(page.getByText("This is your own address.")).toBeVisible();
  await page.getByLabel("Email of the new owner").fill(lee);
  await press(page, "Hand over the roastery");
  await expect(page.getByRole("button", { name: "Yes, hand it over" })).toBeVisible();
  const asked = await given.mail(ANA, "hand_over_asked");
  expect(await given.mails(lee)).toHaveLength(0);
  await page.goto(behind(asked));
  await see("9.7");
  await press(page, "Yes, hand it over");
  await expect(page.getByText(/^We wrote to lee@example.com/)).toBeVisible();

  const link = behind(await given.mail(lee, "new_owner_invite"));
  await page.context().clearCookies();
  await given.signedIn(page.context(), stand.url, { email: lee, name: "Lee Park" });
  await page.goto(link);
  await expect(title(page)).toHaveText("Take over Blue Door Roasters");
  await see("6.15");
  await press(page, "Yes, take it over");
  await expect(page).toHaveURL(new RegExp(`${DOOR}/open/agreement$`));
  await given.mail(lee, "handed_over_roastery");
  // Who sells from now on comes before the signature.
  await expect(page.getByText("First say who sells from now on")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Sign/ })).toBeHidden();
  await open(page, "Your business");
  await page.getByLabel("Legal business name").fill("Lee Park LLC");
  await page.getByLabel("Illinois tax account").fill("4417-3300");
  await press(page, "Save");
  await page.goto(`${DOOR}/open/agreement`);
  await expect(page.getByRole("button", { name: /^Sign/ })).toBeVisible();
  expect((await given.mail(ANA, "handed_over_roastery")).text).toContain("Lee Park");
  // The old owner is out, on every page that was still open.
  await page.context().clearCookies();
  await given.signedIn(page.context(), stand.url, { email: ANA });
  await page.goto(`${DOOR}/team`);
  await expect(title(page)).toHaveText("There is no page here.");
});

test("a shop gives notice, reads every date first, and stays after all", async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/team");
  await open(page, "Stop selling here");
  await expect(page.getByText("Sat, May 15", { exact: true })).toBeVisible();
  await expect(page.getByText(/Two weeks later than usual/)).toBeVisible();
  await see("9.6");
  await page.getByLabel("Remove my page completely").check();
  await expect(page.getByText("Your page goes away")).toBeVisible();
  await press(page, "Give notice");
  await press(page, "Yes, give notice");
  await expect(page.getByText("You gave notice on Thu, Apr 15")).toBeVisible();
  await given.mail(ANA, "notice_given");
  await see("9.6");
  await page.goto(`${DOOR}/team`);
  await expect(page.getByText(/The last day for new orders is Sat, May 15/)).toBeVisible();
  await page.goto(`${DOOR}/leave`);
  await press(page, "Stay after all");
  await expect(page.getByRole("button", { name: "Give notice" })).toBeVisible();
});

test("in January: is this still right?", { tag: "@s90" }, async ({ page, given, stand, see }) => {
  await given.clock({ to: "2028-01-03T15:01:00Z" });
  const mail = await given.mail(ANA, "still_right");
  await workAs(page, given, stand.url, "mia", "/check");
  await expect(page.getByText("Only an owner can say yes to it.")).toBeVisible();
  await workAs(page, given, stand.url, "ana", "/team");
  await expect(page.getByText("Is this still right?")).toBeVisible();
  await page.goto(behind(mail));
  await expect(page.getByText("Please answer by Thu, Jan 13")).toBeVisible();
  await expect(page.getByText("Account ending 2207")).toBeVisible();
  await see("9.9");
  await press(page, "Yes, all of it is right");
  await expect(page.getByText("Ana Reyes said yes on Mon, Jan 3")).toBeVisible();
  await see("9.9");
});
