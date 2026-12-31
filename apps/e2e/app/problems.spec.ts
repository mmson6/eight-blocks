import path from "node:path";
import type { Phone } from "../src/app";
import { expect, test } from "../src/app";

// What goes wrong with an order (App 5.23 to 5.26, 5.35 to 5.44).

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");
const pickup = { lines: [{ coffee: GUJI }] };
const box = { lines: [{ coffee: PINK, grind: "drip" }], ship: ["cedar-and-sons"] };

/** A photo that is on the phone already. */
async function photo(phone: Phone, press: string | RegExp): Promise<void> {
  const chosen = phone.page.waitForEvent("filechooser");
  await phone.press(press);
  await (await chosen).setFiles(PHOTO);
}

test("the wrong grind: a photo, and a new bag comes", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(box);
  await given.until(number, "delivered");
  await phone.tellTime();
  await phone.open(`/order/${number}`);
  await phone.press(/^Something is wrong/);
  await expect(phone.title("What went wrong?")).toBeVisible();
  await phone.see("5.23");
  await phone.press("Wrong coffee or grind");
  await expect(phone.title("How should we fix it?")).toBeVisible();
  await phone.press(/^Add a photo/);
  await expect(phone.text("Put the label and roast date in the frame")).toBeVisible();
  await phone.see("5.24");
  await phone.press("Take the photo");
  await expect(phone.title("How should we fix it?")).toBeVisible();
  await phone.press(/^Add another/);
  await photo(phone, "Choose a photo");
  await expect(phone.title("How should we fix it?")).toBeVisible();
  await phone.see("5.25");
  await phone.press("Send");
  await expect(phone.title(/^Sorted/)).toBeVisible();
  await phone.see("5.26");
});

test("it says delivered, but it is not here", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({
    ...box,
    lines: [{ coffee: PINK, grind: "drip", quantity: 2 }],
  });
  await given.until(number, "delivered");
  await phone.tellTime();
  await phone.open(`/order/${number}`);
  await phone.press(/^It is not here/);
  await expect(phone.title("Let us find it")).toBeVisible();
  await phone.see("5.35");
  await phone.press("I looked. It is not here");
  await expect(phone.title("A person is looking at it")).toBeVisible();
  await phone.see("5.38");
  await phone.press("It turned up");
  await expect(phone.text("Two bags at your door.")).toBeVisible();
});

test("not their taste: a tip, and the money back", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(box);
  await given.until(number, "delivered");
  await phone.tellTime();
  await phone.open(`/problem/${number}`);
  await phone.press("I do not like the taste");
  await expect(phone.title("Not your taste?")).toBeVisible();
  await phone.see("5.36");
  await phone.pick("Too sour");
  await phone.press("Go on");
  await expect(phone.title(/^Too sour\? Try this/)).toBeVisible();
  await phone.see("5.40");
  await phone.press("It is still not for me");
  await phone.press("Refund $18.32");
  await expect(phone.title("$18.32 is on its way back")).toBeVisible();
  await phone.see("5.37");
});

test("burnt or stale, and too early for it", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await phone.tellTime();
  await phone.open(`/problem/${number}`);
  await phone.press("It tastes burnt or stale");
  await expect(phone.title("What is off?")).toBeVisible();
  await phone.pick("Burnt or smoky");
  await phone.see("5.39");
  // They looked at the other page first and came back. The photo belongs to this one.
  await phone.press("A strange smell, or something in it");
  await expect(phone.title("Please stop drinking it")).toBeVisible();
  await phone.press("Back");
  await expect(phone.title("What is off?")).toBeVisible();
  await phone.press(/^Add a photo/);
  await photo(phone, "Choose a photo");
  await expect(phone.button("Take photo 1 away")).toBeVisible();
  await phone.pick(/^Refund \$19\.33/);
  const sent = phone.page.waitForRequest(
    (r) => r.method() === "POST" && r.url().endsWith(`/orders/${number}/reports`),
  );
  await phone.press("Send");
  expect((await sent).postDataJSON().photos).toHaveLength(1);
  await expect(phone.title("$19.33 is on its way back")).toBeVisible();
});

test("something is in it: nobody else drinks it, and one of us calls", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await phone.tellTime();
  await phone.open(`/problem/${number}`);
  await phone.press(/^Something is in it/);
  await expect(phone.title("Please stop drinking it")).toBeVisible();
  await phone.press("Send now");
  await expect(phone.text("Please tell us whether somebody felt ill.")).toBeVisible();
  await phone.pick("Nobody felt ill");
  await phone.pick("Something is in it");
  await phone.type("You found", "A small piece of metal.");
  await phone.type("Your phone", "(773) 555-0118");
  await phone.see("5.41");
  await phone.press("Send now");
  await expect(phone.title("We call you today")).toBeVisible();
  expect((await given.ask<unknown[]>("alarms")).length).toBeGreaterThan(0);
});

test("a roast is stopped: please do not drink it", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "handed_over");
  await phone.clock({ days: 1 });
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "safety",
    message: "Something went wrong in this batch, and Blue Door found out today.",
  });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Please do not drink this one.")).toBeVisible();
  await phone.press(/^Please do not drink your Ethiopia Guji Hambela/);
  await expect(phone.title("Please do not drink your Ethiopia Guji Hambela")).toBeVisible();
  await phone.see("5.42");
  await phone.press("Send me a new one instead");
  await expect(phone.text("You asked for a new bag")).toBeVisible();
});

test("nobody should drink it, and they have given it away", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({
    lines: [{ coffee: GUJI }],
    gift: { to: "Joon Lee", note: "For the long nights." },
    address: { street: "1417 Oak St", city: "Evanston", postalCode: "60201" },
  });
  await given.until(number, "delivered");
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "safety",
    message: "A piece of metal was in one of these bags.",
  });
  await phone.open(`/order/${number}`);
  await expect(phone.text("Please tell Joon not to drink it.")).toBeVisible();
  await phone.press(/^Please tell Joon not to drink it/);
  await expect(phone.title("Please tell Joon not to drink it")).toBeVisible();
  await expect(phone.text(/We cannot write to Joon, so please call/)).toBeVisible();
});

test("a ready bag did not turn out right: nobody goes there for it", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await phone.clock({ to: "2027-04-21T15:41:00Z" });
  await phone.open("/");
  await expect(phone.text("Your Guji Hambela is ready.")).toBeVisible();
  await given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "ethiopia-guji-hambela",
    roastedOn: "2027-04-20",
    kind: "quality",
    message: "This batch came out too dark, and yours may be from it. Sorry! Ana",
  });
  await phone.open("/");
  await expect(phone.text("This bag stays in the shop.")).toBeVisible();
  await expect(phone.button("I am here")).toHaveCount(0);
  await expect(phone.text("Your Guji Hambela is ready.")).toHaveCount(0);
  await phone.open(`/order/${number}`);
  await expect(phone.text("This bag stays in the shop.")).toBeVisible();
  await expect(phone.text("You choose: a new bag, or your money back.")).toBeVisible();
  await expect(phone.button("I am here")).toHaveCount(0);
  await expect(phone.button("Directions")).toHaveCount(0);
  // The page at the counter has nothing for them either.
  await phone.open(`/counter/${number}`);
  await expect(phone.text("This bag stays in the shop.")).toBeVisible();
  await phone.press("Choose");
  await expect(phone.title("Your Ethiopia Guji Hambela did not turn out right")).toBeVisible();
  await expect(phone.text("It stays in the shop")).toBeVisible();
  await phone.press("A new bag");
  await expect(phone.text("You asked for a new bag")).toBeVisible();
});

test("trouble at the counter, and the shop finds the bag", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await phone.clock({ to: "2027-04-21T15:41:00Z" });
  await phone.open(`/problem/${number}`);
  await phone.press("Trouble at the counter");
  await expect(phone.title("Trouble at the counter")).toBeVisible();
  await phone.pick(/^They cannot find my bag/);
  await phone.see("5.44");
  await phone.press("Send");
  await expect(phone.title("They could not find your bag")).toBeVisible();
  await phone.clock({ minutes: 3 });
  await given.ask("shopAnswers", {
    number,
    answer: "still_here",
    note: "Found it. It was on the shelf for Thursday.",
  });
  // The line appears by itself.
  await expect(phone.text("Found it. It was on the shelf for Thursday.")).toBeVisible({ timeout: 25_000 });
});

test("charged once, and it says so", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order(pickup);
  await given.until(number, "ready");
  await phone.tellTime();
  await phone.open(`/problem/${number}`);
  await phone.press("Something about the payment");
  await expect(phone.title("You were charged once")).toBeVisible();
  await phone.press("Something is still wrong");
  await expect(phone.title("A person is looking at it")).toBeVisible();
});
