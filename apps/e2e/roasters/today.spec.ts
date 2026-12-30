import {
  AT,
  byAnother,
  expect,
  type Given,
  itLeaves,
  type PhoneAtWork,
  shopTablet,
  sixOrders,
  TEAM,
  test,
  workAs,
} from "../src/roasters";

// The first tab: what is to be done now, and what comes after it (docs/FLOWS.md, situations 65 to 67, 113, 116, 118 and 128). Blue Door roasts on
// Tuesday, April 20, 2027, and people pick up on Wednesday from ten o'clock on.

const DANA = { email: "dana@example.com", name: "Dana Kim" };
const at = (hour: string, day = "2027-04-20") => `${day}T${hour}:00Z`;

test("a roast day begins, and in the evening nobody has pressed the button", {
  tag: ["@s65", "@s67"],
}, async ({ phone, given }) => {
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana");
  await expect(phone.text("lb green")).toBeVisible();
  await phone.see("2.1");
  await phone.press("Open the roast plan");
  await expect(phone.text(/batch/).first()).toBeVisible();

  // Six in the evening: four people have a bag in it, and Elena is one of them, although her other bag is roasted on Thursday.
  await phone.clock({ to: at("23:04") });
  await phone.open("/");
  await expect(phone.title("Did you roast today?")).toBeVisible();
  await expect(phone.text("4 people still wait to hear it")).toBeVisible();
  await phone.see("2.4");
  await phone.press("Later tonight. Ask me again");
  await expect(phone.text(/^We ask you again at 9:00/)).toBeVisible();
  // Somebody roasts in the evening, so the plan is back until then.
  await expect(phone.text("lb green")).toBeVisible();
  await phone.clock({ to: at("02:01", "2027-04-21") });
  await phone.open("/");
  await phone.press("Yes, all of it");
  await expect(phone.text(/hear/).first()).toBeVisible();
});

test("a button that leads to a tab shows the tab, whatever was left open in it", { tag: ["@s65"] }, async ({
  phone,
  given,
}) => {
  test.skip(!phone.isTablet, "On a phone a page lies over the tabs, so nothing is left open.");
  await sixOrders(given);
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana");
  await phone.tab("Roast");
  await phone.press("All roast days");
  await expect(phone.title("Roast days")).toBeVisible();
  await phone.tab("Today");
  await phone.press("Open the roast plan");
  await expect(phone.title("Roast days")).toHaveCount(0);
  await expect(phone.button("Everything is roasted")).toBeVisible();
  // Whoever only changes the tab finds it as they have left it. In the moment in which a page appears it takes no press: nobody has read it yet.
  await phone.page.waitForTimeout(500);
  await phone.press("All roast days");
  await expect(phone.title("Roast days")).toBeVisible();
  await phone.tab("Today");
  await phone.tab("Roast");
  await expect(phone.title("Roast days")).toBeVisible();
});

test("the morning of a pickup day, somebody at the counter, and what happened", {
  tag: ["@s66", "@s113"],
}, async ({ phone, given, browser }) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "roasted");
  await phone.clock({ to: AT.morning });
  await workAs(phone, "ana");
  await expect(phone.text("For the shelf")).toBeVisible();
  await phone.see("2.13");
  await phone.press("Put them on the shelf");
  await phone.press("All of them are here");
  await phone.press("Tell 3 people it is ready");

  await phone.clock({ to: AT.counter });
  await byAnother(phone, browser, given, DANA, `POST /shop/orders/${n.Dana}/here`, { what: "counter" });
  // The own phone of the owner rings for nobody, but Today says who waits.
  await phone.open("/");
  await expect(phone.text(/^Here since/)).toBeVisible();
  await phone.see("2.2");
  await workAs(phone, "jamie");
  await expect(phone.text(/^Here since/)).toBeVisible();
  // Money is not for everybody of the team.
  await expect(phone.page.getByRole("tab", { name: "Numbers" })).toHaveCount(0);
  await phone.see("2.7");
  if (phone.isTablet) await phone.press(/^What happened/);
  else await phone.open("/notices");
  await expect(phone.text("Dana K. is at the counter").first()).toBeVisible();
  await phone.see("2.8");
});

test("nothing to do, and orders that are paused", { tag: ["@s66", "@s128"] }, async ({ phone, given }) => {
  for (const number of Object.values(await sixOrders(given))) await given.until(number, "handed_over");
  await phone.clock({ to: AT.monday });
  await workAs(phone, "ana");
  await expect(phone.title("Nothing waits for you.")).toBeVisible();
  await phone.see("2.3");
  await given.ask("pause", { shop: "blue-door", until: "2027-05-03", why: "We move the roaster." });
  await phone.open("/");
  await expect(phone.title("Until Monday, May 3.")).toBeVisible();
  await expect(phone.text(/“We move the roaster\.”/)).toBeVisible();
  await phone.see("2.5");
  await phone.press("Take orders again");
  await expect(phone.title("Nothing waits for you.")).toBeVisible();
  // Staff reads why, and has no button for it.
  await given.ask("pause", { shop: "blue-door", until: "2027-05-03" });
  await workAs(phone, "jamie");
  await expect(phone.title("Until Monday, May 3.")).toBeVisible();
  await expect(phone.button("Take orders again")).toHaveCount(0);
});

test("the license ran out, and what is paid goes on", { tag: ["@s56"] }, async ({ phone, given }) => {
  await sixOrders(given);
  await given.ask("license", { shop: "blue-door", until: "2027-04-19" });
  await phone.clock({ to: AT.roast });
  await workAs(phone, "ana");
  await expect(phone.title("Your food license ran out.")).toBeVisible();
  await phone.see("2.10");
  // On a tablet the license has the large half, and the roast of today stands beside it.
  if (phone.isTablet) await expect(phone.button(/^Roast today/)).toBeVisible();
  await phone.press("Send the license");
  await expect(phone.page).toHaveURL(/\/web\?/);

  // They have sent it, so the page says since when we have it. And if we could not use it, it says why.
  await given.ask("newLicense", { shop: "blue-door" });
  await phone.open("/");
  await expect(phone.title("We have your new license.")).toBeVisible();
  await expect(phone.text(/^You sent it today\. We look at it within one working day/)).toBeVisible();
  await given.ask("paper", { shop: "blue-door", yes: false, note: "The lower half is not in the picture." });
  await phone.open("/");
  await expect(phone.title("We could not use the license.")).toBeVisible();
  await expect(phone.text(/^“The lower half is not in the picture\.”/)).toBeVisible();
  await expect(phone.button("Send it once more")).toBeVisible();
});

test("a shop before its first order, and one that is not open yet", { tag: ["@s49"] }, async ({
  phone,
  given,
}) => {
  await workAs(phone, "theo");
  await expect(phone.title("You are open.")).toBeVisible();
  await phone.see("2.6");
  await phone.press("Place a test order");
  await expect(phone.button("It is roasted")).toBeVisible();

  const ben = { email: "ben@halstedcoffee.example", name: "Ben Halsted" };
  await given.ask("almostOpen", { listing: "halsted-street-coffee", ...ben, asks: false });
  await phone.page.goto("about:blank");
  await phone.page.context().clearCookies();
  await phone.signIn(ben);
  await phone.open("/");
  await expect(phone.title(/until you open\.$/)).toBeVisible();
  await phone.see("2.11");
});

test("a shop that only sends boxes tries its printer with a label that says Test", { tag: ["@s50"] }, async ({
  phone,
  given,
}) => {
  await given.ask("onlySends", { shop: "cedar-and-sons" });
  await workAs(phone, "theo");
  await phone.press("Place a test order");
  await phone.press("It is roasted");
  await phone.press("Print the label");
  await expect(phone.text(/^It has “Test” on it and costs nothing/)).toBeVisible();
  await expect(phone.text("USPS Ground")).toHaveCount(0);
  await phone.press("Print the test label");
  await expect(phone.title(/^1 label is (ready|printed)\.$/)).toBeVisible();
  await expect(phone.button(/^Or let USPS collect/)).toHaveCount(0);
  await phone.isSound();
  await phone.open("/orders?show=ship");
  await expect(phone.text(/Its label costs nothing/)).toBeVisible();
});

test("a shop that wants to open reads until when we look, and what has to change first", {
  tag: ["@s49"],
}, async ({ phone, given }) => {
  const ben = { email: "ben@halstedcoffee.example", name: "Ben Halsted" };
  await given.ask("almostOpen", { listing: "halsted-street-coffee", ...ben });
  await phone.signIn(ben);
  await phone.open("/");
  await expect(phone.title("You open on Monday, April 19.")).toBeVisible();
  await expect(phone.text(/^You sent it to us today at .* We look at everything once, until /)).toBeVisible();
  await phone.isSound();
  await given.ask("opening", {
    shop: "halsted-street-coffee",
    yes: false,
    change: "Your page has no photo of the shop yet.",
  });
  await phone.open("/");
  await expect(phone.title("Something has to change first.")).toBeVisible();
  await expect(phone.text("“Your page has no photo of the shop yet.”")).toBeVisible();
  await expect(phone.button("Choose a day again")).toBeVisible();
});

test("the promised hour is over: not all of it is there, and the rest hears a new time", {
  tag: ["@s116"],
}, async ({ phone, given }) => {
  const n = await sixOrders(given);
  await given.until(n.Dana ?? "", "roasted");
  await phone.clock({ to: at("15:20", "2027-04-21") });
  await workAs(phone, "ana");
  await expect(phone.title("Are their bags on the shelf?")).toBeVisible();
  await expect(phone.text("3 people see “It is not ready yet”")).toBeVisible();
  await phone.see("2.12");
  await phone.press("11:30 am");
  await itLeaves(phone, /^3 people hear it in/);
  await given.mail("dana@example.com", "new_time");
  await expect(phone.title("Are their bags on the shelf?")).toHaveCount(0);
});

async function atTheDoor(given: Given, phone: PhoneAtWork): Promise<void> {
  const n = await sixOrders(given);
  for (const name of ["Dana", "Priya", "Owen"]) await given.until(n[name] ?? "", "ready");
  // Eight o'clock is over, and the door is still closed.
  await phone.clock({ to: at("13:12", "2027-04-22") });
  await given.ask("report", { number: n.Dana, kind: "shop_closed" });
}
test("somebody stands at a closed door, and the others hear the new hours", {
  tag: ["@s117", "@s118"],
}, async ({ phone, given }) => {
  await atTheDoor(given, phone);
  await workAs(phone, "ana");
  await expect(phone.title("Dana stands at your door.")).toBeVisible();
  await phone.see("2.14");
  await phone.press("We open later");
  await expect(phone.title("Other hours")).toBeVisible();
  // They are just answering it, so no line about Dana lies over the sheet.
  await expect(phone.page.getByRole("alert")).toBeHidden();
  await phone.see("8.16");
  await phone.press("Open at 8:30 am today");
  await itLeaves(phone, /^\w+ (person|people) hears? it in/);
  await given.mail("priya@example.com", "other_hours");
});

test("the tablet of the shop shows what the shift needs", { tag: ["@s125"] }, async ({
  phone,
  given,
  browser,
}) => {
  test.skip(!phone.isTablet, "a tablet of the shop");
  const n = await sixOrders(given);
  for (const name of ["Dana", "Priya", "Owen"]) await given.until(n[name] ?? "", "ready");
  await phone.clock({ to: AT.counter });
  await shopTablet(phone, browser, given, { place: "all" });
  await expect(phone.page.getByRole("tab", { name: "Orders" })).toBeVisible();
  await expect(phone.page.getByRole("tab", { name: "Numbers" })).toHaveCount(0);
  await expect(phone.page.getByText(/\$\d/).filter({ visible: true })).toHaveCount(0);
  await phone.see("12.7");
  await byAnother(phone, browser, given, TEAM.mia, "GET /roaster/blue-door/devices");
});
