import { expect, type Phone, test } from "../src/app";
import { only } from "../src/lists";
import type { Given } from "../src/test";

// "I am here", from the phone of the customer (App C.2 to C.13). What the shop sees of it is in tests/counter.spec.ts.

const GUJI = "blue-door/ethiopia-guji-hambela";
/** Wednesday, 10:12 am, in Chicago. */
const TEN = "2027-04-21T15:12:00Z";

/** Dana has a bag on the shelf, and an iPad stands at the counter. */
async function ready(
  { phone, given }: { phone: Phone; given: Given },
  o: { name?: string; isDeaf?: boolean; at?: string } = {},
): Promise<string> {
  await phone.signIn({ email: "dana@example.com", name: o.name ?? "Dana Kim" });
  await given.ask("change", {
    table: "roastery",
    where: { slug: "blue-door" },
    set: { pickup_note: "At the end of the bar." },
  });
  const { number } = await given.order({
    lines: [{ coffee: GUJI }],
    ...(o.name ? { name: o.name } : {}),
  });
  await given.until(number, "ready");
  await phone.clock({ to: o.at ?? TEN });
  if (!o.isDeaf) await given.ask("listens", {});
  await phone.open(`/order/${number}`);
  return number;
}
/** The page asks every four seconds. */
const SOON = { timeout: 15_000 };

test("“I am here” rings, somebody sees it, and hands it over", { tag: ["@s113"] }, async ({
  phone,
  given,
}) => {
  const number = await ready({ phone, given });
  await expect(phone.text("Come by until 3:00 pm.")).toBeVisible();
  await expect(phone.text("At the end of the bar.")).toBeVisible();
  await phone.see("C.2");
  await phone.press("I am here");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  await expect(phone.text("At the end of the bar. No need to stand in line.")).toBeVisible();
  await expect(phone.text(`Paid. ${number}`)).toBeVisible();
  await phone.see("C.3");
  await given.ask("taps", { number, says: "one_minute" });
  await expect(phone.title("They saw it.")).toBeVisible(SOON);
  await phone.see("C.4");
  await given.ask("handOver", { number });
  await expect(phone.text("Enjoy it, Dana.")).toBeVisible(SOON);
  await expect(phone.text("Handed over at 10:12 am")).toBeVisible();
  await phone.see("C.6");
});

test("nobody taps, nobody finds it, and they have their coffee", { tag: ["@s114"] }, async ({
  phone,
  given,
}) => {
  const number = await ready({ phone, given });
  await phone.press("I am here");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  await phone.clock({ minutes: 4 });
  await given.ask("listens", {});
  await expect(phone.title("Say your name.")).toBeVisible(SOON);
  await expect(phone.text("At the end of the bar. Your coffee is under that name.")).toBeVisible();
  await phone.see("C.5");
  await phone.press("They cannot find it");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  // Their hands are full, so the customer says it. A slip of the finger is taken back.
  await phone.press("I have my coffee");
  await expect(phone.text("Enjoy it, Dana.")).toBeVisible(SOON);
  await phone.press("I do not have it yet");
  await expect(phone.text("Come by until 3:00 pm.")).toBeVisible();

  // Pressed on the way there: the shop looked for them, and the button is there again.
  await phone.clock({ minutes: 1 });
  await given.ask("listens", {});
  await phone.press("I am here");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  await given.ask("taps", { number, says: "not_here" });
  await expect(phone.title("They looked for you.")).toBeVisible(SOON);
  await phone.press("Close");
  await expect(phone.text("They looked for you.")).toBeVisible();
  await phone.see("C.12");
});

test("a ready bag that they have just bought, and they stand in the shop already", {
  tag: ["@s113", "@s119"],
}, async ({ phone, given }) => {
  await phone.signIn();
  await given.ask("listens", {});
  const { number } = await given.order({ lines: [{ coffee: "blue-door/honduras-marcala" }] });
  for (const page of ["/orders", `/order/${number}`]) {
    await phone.open(page);
    await expect(phone.text("Set aside for you")).toBeVisible();
  }
  await phone.isSound();
  await phone.press("I am here");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  await phone.isSound();
  await given.ask("handOver", { number });
  await expect(phone.text("Enjoy it, Dana.")).toBeVisible(SOON);
});

test("“I am not there yet”, and nobody looks for them", {
  annotation: only("“I am here” is taken back"),
  tag: ["@s114"],
}, async ({ phone, given }) => {
  await ready({ phone, given });
  await phone.press("I am here");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  await phone.press("I am not there yet");
  await expect(phone.text("Come by until 3:00 pm.")).toBeVisible();
  await expect(phone.text("We told Blue Door.")).toHaveCount(0);
});

test("nobody has heard the press, because there is no signal", {
  annotation: only("“I am here” without a signal"),
  tag: ["@s114"],
}, async ({ phone, given }) => {
  await ready({ phone, given });
  await given.down(true, "gone");
  await phone.press("I am here");
  await expect(phone.title("Say your name.")).toBeVisible(SOON);
  // With the next answer it can ring after all.
  await given.down(false);
  await expect(phone.button("I am here")).toBeVisible(SOON);
});

test("a friend picks it up, and then this phone does not ring", { tag: ["@s115"] }, async ({
  phone,
  given,
}) => {
  const number = await ready({ phone, given });
  await phone.press(/^A friend picks it up/);
  await phone.press("Email it to them");
  await phone.type("Their email", "min@example.com");
  await phone.press("Send");
  await expect(phone.text("Sent")).toBeVisible();
  await expect(phone.button("Your friend picks it up")).toBeVisible();
  await expect(phone.button("I am here")).toHaveCount(0);
  await given.mail("min@example.com", "friend_picks_up");
  await phone.press("Your friend picks it up");
  await expect(phone.text(/^min@example\.com has the link since/)).toBeVisible();
  await phone.isSound();
  // One order has one page for a friend, so a new link ends the one that Min has.
  await phone.press("Send a new link");
  await expect(phone.text("The page that they have now ends with it.")).toBeVisible();
  await phone.press("Not now");
  await phone.press("I pick it up myself");
  await expect(phone.button("I am here")).toBeVisible();
  await phone.look(`/order/${number}`);
});

test("the shop needs longer, and says when", { tag: ["@s116"] }, async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "roasted");
  await phone.clock({ to: "2027-04-21T15:20:00Z" });
  await given.ask("newTime", { number, at: "2027-04-21T18:00:00Z" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Blue Door needs a little longer")).toBeVisible();
  await expect(phone.text("Ready at 1:00 pm.")).toBeVisible();
  await expect(phone.text("Instead of 10:00 am")).toBeVisible();
  await expect(phone.text("Please wait for our notice before you go.")).toBeVisible();
  await phone.see("C.9");
});

test("the power is out, and the shop closes earlier", { tag: ["@s117"] }, async ({ phone, given }) => {
  const number = await ready({ phone, given });
  await given.ask("otherDay", {
    day: "2027-04-21",
    closes: 13 * 60,
    note: "The power is out. See you tomorrow!",
  });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Other hours today")).toBeVisible();
  await expect(phone.text("Come by until 1:00 pm.")).toBeVisible();
  await expect(phone.text("The power is out. See you tomorrow!")).toBeVisible();
  await phone.see("C.10");
});

test("a closed door, and somebody comes to open it", { tag: ["@s118"] }, async ({ phone, given }) => {
  const number = await ready({ phone, given });
  await phone.press(/^The shop is closed/);
  await expect(phone.text("Sorry, this is not on you.")).toBeVisible();
  await given.ask("taps", { number, says: "opens_soon" });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Blue Door opens in a moment.")).toBeVisible();
  await expect(phone.text("At 10:17 am. Somebody is on the way to the door.")).toBeVisible();
  await phone.isSound();
});

test("a name in Korean, and one that the counter can read", { tag: ["@s120"] }, async ({ phone, given }) => {
  await ready({ phone, given }, { name: "박지훈" });
  await phone.press(/^How may they call you out\?/);
  await expect(phone.sheet("How may they call you out?")).toBeVisible();
  await phone.press("Save");
  await expect(phone.text("Type your name in letters from A to Z.")).toBeVisible();
  await phone.type("Name", "Jihoon Park");
  await phone.isSound();
  await phone.press("Save");
  await expect(phone.text("It is on your bag now")).toBeVisible();
  await phone.press("I am here");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  await expect(phone.text("박지훈")).toBeVisible();
  await expect(phone.text(/Jihoon\s+Park/)).toBeVisible();
  await phone.see("C.13");
});

test("two orders at one shop ring once", { tag: ["@s113"] }, async ({ phone, given }) => {
  const number = await ready({ phone, given });
  const second = await given.order({ lines: [{ coffee: "blue-door/rwanda-nyamasheke", quantity: 2 }] });
  await given.until(second.number, "ready");
  await phone.tellTime();
  await given.ask("listens", {});
  await phone.open(`/order/${number}`);
  await phone.press("I am here");
  await expect(phone.title("We told Blue Door.")).toBeVisible();
  await expect(phone.text("3 bags")).toBeVisible();
  await expect(phone.text("Two orders. Both are paid.")).toBeVisible();
  await phone.see("C.11");
});

test("on another day: “I am coming today”", async ({ phone, given }) => {
  await ready({ phone, given }, { at: "2027-04-23T13:20:00Z" });
  await expect(phone.text(/^Ready since Wed/)).toBeVisible();
  await expect(phone.text("It waits until April 28.")).toBeVisible();
  await phone.see("C.7");
  await phone.press("I am coming today");
  await expect(phone.text("Come by until 3:00 pm.")).toBeVisible();
  await expect(phone.button("Directions")).toBeVisible();
});
