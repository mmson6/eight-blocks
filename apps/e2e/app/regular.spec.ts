import type { Phone } from "../src/app";
import { expect, test } from "../src/app";
import type { Given } from "../src/test";

// The same coffee again and again (App 7.1 to 7.12). Today is Thursday, April 15, 2027. Cedar & Sons roasts on Fridays, and orders close
// on Thursday at 6:00 pm.

const PINK = "cedar-and-sons/colombia-pink-bourbon";
/** Eight in the morning of the day before orders close, in Chicago. */
const DAY_BEFORE = "2027-04-28T13:01:00Z";
/** A card whose bank says yes now and no later. */
const FAILS_LATER = "4000000000000341";

/** Dana gets two bags of Pink Bourbon every two weeks, and the first ones are paid. */
async function regular(phone: Phone, given: Given, o: { card?: string } = {}): Promise<string> {
  await phone.signIn();
  const { regular: id } = await given.order({
    lines: [{ coffee: PINK, quantity: 2 }],
    ship: ["cedar-and-sons"],
    everyWeeks: 2,
    ...o,
  });
  return `/regular/${id}`;
}

test("send it regularly: the days and the price first, then the first one is paid", async ({ phone }) => {
  await phone.signIn();
  await phone.open("/regulars");
  await expect(phone.text("Never run out.")).toBeVisible();
  await phone.see("7.2");
  await phone.open(`/coffee/${PINK}`);
  await phone.press(/^Send it regularly/);
  await expect(phone.sheet("Send it regularly")).toBeVisible();
  await phone.pick("2 weeks");
  await phone.see("7.3");
  await phone.pick("Pick up");
  await phone.press(/^Pay with/);
  await phone.card("4242424242426411");
  await phone.press(/^Start and pay \$/);
  await expect(phone.title("Pink Bourbon, every two weeks.")).toBeVisible();
  await phone.see("7.4");
  await phone.press("Done");
  await expect(phone.title("Today")).toBeVisible();
});

test("the next ones: skip, take it after all, and change it", async ({ phone, given }) => {
  const here = await regular(phone, given);
  await phone.open("/regulars");
  await expect(phone.text("Next one roasts")).toBeVisible();
  await phone.see("7.1");
  await phone.open(here);
  await phone.see("7.5");
  await phone.press(/^Skip Fri, May 14/);
  await expect(phone.button(/^Undo, take Fri, May 14/)).toBeVisible();
  await phone.see("7.6");
  await phone.press(/^Undo, take Fri, May 14/);
  await expect(phone.button(/^Skip Fri, May 14/)).toBeVisible();

  await phone.press("Change coffee, grind, or how often");
  await expect(phone.sheet("Change")).toBeVisible();
  await phone.pick("4 weeks");
  await expect(phone.button("Save, $47.50 each time")).toBeVisible();
  await phone.see("7.7");
  await phone.press("Save, $47.50 each time");
  await expect(phone.text(/^Saved, from the roast on/)).toBeVisible();
});

test("pause it, turn it on again, and stop it with one more tap", async ({ phone, given }) => {
  await phone.open(await regular(phone, given));
  await phone.press("Pause");
  await expect(phone.sheet("Pause")).toBeVisible();
  await phone.pick(/^Eight weeks/);
  await phone.see("7.8");
  await phone.press("Pause", phone.sheet("Pause"));
  await expect(phone.text("Paused. Nothing is charged")).toBeVisible();
  await phone.press(/^Turn it on/);
  await expect(phone.button(/^Skip Fri, Apr 30/)).toBeVisible();
  await phone.press("Stop");
  await expect(phone.text("Stop Pink Bourbon?")).toBeVisible();
  await phone.see("7.11");
  await phone.press("Stop", phone.page.getByRole("alertdialog"));
  await expect(phone.text("Nothing regular now.")).toBeVisible();
  await phone.see("7.12");
});

test("a card that does not work: another one in time, and the coffee keeps its place", async ({
  phone,
  given,
}) => {
  const here = await regular(phone, given, { card: FAILS_LATER });
  await phone.clock({ to: DAY_BEFORE });
  await phone.open(here);
  await expect(phone.text("The card did not work.")).toBeVisible();
  await phone.see("7.9");
  await phone.press("Use another card");
  await expect(phone.sheet("Pay with")).toBeVisible();
  await phone.press("Add a card");
  await phone.card("4242424242424242");
  await expect(phone.text("This card pays from now on")).toBeVisible();
});

test("the shop stops mailing: it waits, and goes on as a pickup", async ({ phone, given }) => {
  const here = await regular(phone, given);
  await given.ask("change", { table: "roastery", where: { slug: "cedar-and-sons" }, set: { ships: false } });
  await phone.clock({ to: DAY_BEFORE });
  await phone.open("/regulars");
  await expect(phone.text("It waits for you")).toBeVisible();
  await phone.open(here);
  await expect(phone.text("Cedar & Sons does not mail coffee anymore.")).toBeVisible();
  await phone.press("Pick it up instead");
  await expect(phone.sheet("Change")).toBeVisible();
  await phone.press(/^Save, \$42\.00 each time/);
  await expect(phone.text("Cedar & Sons does not mail coffee anymore.")).toHaveCount(0);
  await expect(phone.button(/^Skip Fri, Apr 30/)).toBeVisible();
});

test("the coffee is over, and another one takes its place", async ({ phone, given }) => {
  const here = await regular(phone, given);
  await given.ask("change", {
    table: "product",
    where: { slug: "colombia-pink-bourbon" },
    set: { status: "archived" },
  });
  await phone.clock({ to: DAY_BEFORE });
  await phone.open(here);
  await expect(phone.text("Pick another one")).toBeVisible();
  await phone.see("7.10");
});
