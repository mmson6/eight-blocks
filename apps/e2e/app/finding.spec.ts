import { expect, test } from "../src/app";
import { only } from "../src/lists";

// Finding a coffee (App 3.1 to 3.36, 10.7).

const GUJI = "/coffee/blue-door/ethiopia-guji-hambela";

test("the shop, its shelves and what the buttons above them do", async ({ phone }) => {
  await phone.open("/shop");
  await expect(phone.title("Shop")).toBeVisible();
  await expect(phone.text("Roasting tomorrow")).toBeVisible();
  await phone.see("3.1");
  await phone.page.mouse.move(200, 500);
  await phone.page.mouse.wheel(0, 500);
  await phone.see("3.2");

  await phone.open("/shop");
  await phone.press("Ready now");
  await expect(phone.title("Ready now")).toBeVisible();
  await expect(phone.text("Roasted in the last few days")).toBeVisible();
  await phone.see("3.3");
  await phone.open("/coffees?when=week");
  await expect(phone.title("This week")).toBeVisible();
  await phone.see("3.4");

  await phone.open("/coffees");
  await expect(phone.title("All coffees")).toBeVisible();
  await phone.press("Taste");
  await phone.see("3.6");
  await phone.choose("Fruity and bright");
  await expect(phone.title("Fruity and bright")).toBeVisible();
  await phone.see("3.5");
  await phone.press("Distance");
  await phone.choose("2 miles");
  await expect(phone.button("2 miles")).toBeVisible();
});

test("another area sorts everything anew", async ({ phone }) => {
  await phone.open("/shop");
  await phone.press("Logan Square");
  const sheet = phone.sheet("Your area");
  await expect(sheet).toBeVisible();
  await phone.see("3.7");
  await phone.type("Neighborhood or ZIP", "pilsen");
  await phone.pick(/^Pilsen/);
  await expect(phone.button("Pilsen")).toBeVisible();
});

test("without an area the shop still shows what there is", async ({ phone }) => {
  await phone.page.addInitScript(() => {
    if (location.protocol !== "about:") localStorage.setItem("area", "null");
  });
  await phone.open("/shop");
  await expect(phone.text("Choose an area to see who is close.")).toBeVisible();
  await expect(phone.button("All of Chicago")).toBeVisible();
  await phone.see("10.7");
});

test("the map and the list of all roasters", async ({ phone }) => {
  await phone.open("/map");
  await expect(phone.text("3 take orders here")).toBeVisible();
  await phone.see("3.8");
  await phone.page
    .getByRole("button", { name: /^Blue Door Roasters/ })
    .first()
    .click();
  await expect(phone.button("See coffees")).toBeVisible();
  await phone.see("3.9");
  await phone.press("See coffees");
  await expect(phone.title("Blue Door Roasters")).toBeVisible();

  await phone.open("/roasters");
  await expect(phone.text("Not here yet")).toBeVisible();
  await phone.see("3.10");
});

test("a roastery: its dates, its shop and how to get there", async ({ phone }) => {
  await phone.open("/roaster/blue-door");
  await expect(phone.title("Blue Door Roasters")).toBeVisible();
  await expect(phone.text("Ready now")).toBeVisible();
  await phone.see("3.11");
  await phone.press(/^Full schedule/);
  await expect(phone.title("Roast schedule")).toBeVisible();
  await expect(phone.text("Every Tuesday and Thursday.")).toBeVisible();
  await phone.see("3.12");
  await phone.press("Back");
  await phone.press(/^About Blue Door/);
  await expect(phone.text("Shipping")).toBeVisible();
  await phone.see("3.34");
  await phone.press(/Palmer|Milwaukee|St\b|Ave\b/);
  await expect(phone.sheet("Directions")).toBeVisible();
  await phone.see("3.14");
  await phone.press("Close");
  await phone.press("Report a concern");
  await phone.pick("The roast date is not true");
  await phone.press("Send");
  await expect(phone.text("Tell us what you saw.")).toBeVisible();
  await phone.type("You saw", "A bag from last month stood on the shelf as new.");
  await phone.see("3.36");
  await phone.press("Send");
  await expect(phone.text("Thank you. We have it.")).toBeVisible();
});

test("somebody without an account follows a roaster, and signs in on the way", {
  annotation: only("what somebody pressed before they signed in"),
}, async ({ phone }) => {
  await phone.open("/roaster/blue-door");
  await phone.press("Follow");
  await expect(phone.title("Sign in or join")).toBeVisible();
  await phone.signInWithCode("ana@example.com", "Ana Lopez");
  await expect(phone.title("Blue Door Roasters")).toBeVisible();
});

test("a coffee, the next one beside it, and what is written about it", async ({ phone }) => {
  await phone.open(GUJI);
  await expect(phone.title("Ethiopia Guji Hambela")).toBeVisible();
  await expect(phone.text("Roasts Tuesday")).toBeVisible();
  await phone.see("3.15");
  await phone.page.mouse.move(200, 500);
  await phone.page.mouse.wheel(0, 700);
  await expect(phone.text("Grown at")).toBeVisible();
  await phone.see("3.17");

  await phone.open(GUJI);
  await phone.press(/^12 oz, whole bean Change$/);
  const sheet = phone.sheet("Ethiopia Guji Hambela");
  await expect(sheet).toBeVisible();
  await phone.pick("Drip");
  await phone.see("3.18");
  await phone.press(/^Add to bag, /, sheet);
  await expect(phone.text("Added to your bag")).toBeVisible();
  await phone.see("3.19");

  await phone.open("/coffee/cedar-and-sons/colombia-pink-bourbon");
  await expect(phone.title("Colombia Pink Bourbon")).toBeVisible();
  await phone.see("3.31");
  await phone.open("/coffee/blue-door/honduras-marcala");
  await expect(phone.text("Roasted Tuesday")).toBeVisible();
  await phone.see("3.32");
});

test("keeping the finger on a coffee, and swiping to the next one", async ({ phone }) => {
  await phone.open("/shop");
  await phone.hold(/^Honduras Marcala/);
  await expect(phone.page.getByRole("menu")).toBeVisible();
  await phone.see("3.20");
  await phone.choose(/^Add to bag, \$/);
  await expect(phone.sheet("Honduras Marcala")).toBeVisible();

  await phone.open(GUJI);
  await phone.page.mouse.move(200, 500);
  await phone.page.mouse.wheel(360, 0);
  await expect(phone.title("Ethiopia Guji Hambela")).toBeHidden();
  // A screen reader finds only the one that is shown, and its name comes first.
  const next = await phone.page.getByRole("heading").first().textContent();
  await phone.see("3.16");
  // What stands below belongs to the one that is shown.
  await phone.press(/ Change$/);
  await expect(phone.sheet(next ?? "")).toBeVisible();
});

test("a coffee that is gone for this year, and one whose roast is full", async ({ phone, given }) => {
  await given.ask("fullRoast", { shop: "blue-door", coffee: "ethiopia-guji-hambela", on: "2027-04-20" });
  await phone.signIn();
  await phone.open(GUJI);
  await expect(phone.text("Apr 20 is full. This is the next one")).toBeVisible();
  await phone.see("3.33");

  await given.ask("change", {
    table: "product",
    where: { slug: "ethiopia-guji-hambela" },
    set: { sale_state: "season_over" },
  });
  await phone.open(GUJI);
  await expect(phone.button("Tell me when it is back")).toBeVisible();
  await phone.see("3.22");
  await phone.press("Tell me when it is back");
  await expect(phone.text("We will tell you")).toBeVisible();
  await expect(phone.button("You are on the list")).toBeDisabled();
  await phone.see("3.23");
});

test("a roastery that is not here yet, and one that takes a break", async ({ phone, given }) => {
  await phone.open("/roaster/halsted-street-coffee");
  await expect(phone.text("Not on Eight Blocks yet")).toBeVisible();
  await expect(phone.text("$18 to $24")).toBeVisible();
  await phone.see("3.24");
  await phone.press("Tell me");
  await phone.type("Email", "lea@example.com");
  await phone.press("Tell me");
  await expect(phone.text("You are on the list")).toBeVisible();
  await phone.see("3.25");
  await given.mail("lea@example.com", "tell_me_when");

  await given.ask("pause", { shop: "blue-door", until: "2027-06-03", why: "They are away for Memorial Day" });
  await phone.open("/roaster/blue-door");
  await expect(phone.text("Back on Thursday, June 3")).toBeVisible();
  await expect(phone.text(/^They are away for Memorial Day\. You can order again/)).toBeVisible();
  await phone.see("3.35");
  // The coffee says so, too, and nobody can put it into the bag.
  await phone.open(GUJI);
  await expect(phone.button(/^Add to bag/)).toBeHidden();
});

test("looking for a word: the first few, all of them, and nothing", async ({ phone }) => {
  await phone.signIn();
  await phone.open("/shop");
  await phone.by(
    () => phone.tab("Search"),
    () => phone.press("Search"),
  )();
  const box = phone.page.getByRole("searchbox").filter({ visible: true });
  await box.fill("guji");
  await expect(phone.button(/^Ethiopia Guji Hambela/)).toBeVisible();
  await phone.see("3.27");
  await phone.press("“guji”");
  await expect(phone.text("1 coffee")).toBeVisible();
  await expect(phone.text("1 roaster")).toBeVisible();
  await phone.see("3.28");

  await box.fill("geisha");
  await box.press("Enter");
  await expect(phone.text("No “geisha” this week.")).toBeVisible();
  await phone.see("3.29");
  await phone.press("Tell me if one appears");
  await expect(phone.button("You are on the list")).toBeDisabled();

  // What they looked for is still there the next time.
  await box.fill("");
  await expect(phone.text("Recent")).toBeVisible();
  await phone.see("3.26");
  await phone.press("guji");
  await expect(phone.text("1 coffee")).toBeVisible();
});
