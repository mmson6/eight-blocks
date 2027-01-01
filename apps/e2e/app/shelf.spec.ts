import path from "node:path";
import { expect, test } from "../src/app";
import { only } from "../src/lists";

// The coffee at home (App 6.1 to 6.17).

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";
const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");
/** What stands on a label, as the phone reads it. */
const label = (...lines: readonly [text: string, size: number][]) =>
  lines.map(([text, size], i) => ({ text, size, top: 0.1 + i * 0.1 }));

test("an empty shelf, and a bag from somewhere else, typed in", { tag: "@s36" }, async ({ phone }) => {
  await phone.signIn();
  await phone.open("/shelf");
  await expect(phone.text("Your coffee shows up here.")).toBeVisible();
  await phone.see("6.2");
  await phone.press("Scan a bag");
  await expect(phone.text("Point at the label")).toBeVisible();
  await phone.see("6.6");
  const picture = phone.page.locator("video");
  await expect(picture).toHaveCount(1);
  await phone.press("Type it in");
  await expect(phone.title("Add a bag")).toBeVisible();
  // Nobody types beside a camera that still looks.
  await expect(picture).toHaveCount(0);
  await phone.press("Put it on my shelf");
  await expect(phone.text("Which coffee is it?")).toBeVisible();
  await phone.type("Coffee", "Kenya Gichathaini");
  await phone.type("Roaster", "Sweet Bloom");
  await phone.press(/^Roasted/);
  await phone.pick(/^Roasted Monday, April 5/);
  await phone.see("6.8");
  await phone.press("Put it on my shelf");
  await expect(phone.text("On your shelf")).toBeVisible();
  await expect(phone.text("Kenya Gichathaini")).toBeVisible();
});

const GUJI_LABEL = label(
  ["Blue Door", 0.03],
  ["Ethiopia Guji Hambela", 0.08],
  ["Roasted on Apr 6, 2027", 0.03],
  ["12 oz", 0.03],
);

test("the camera reads a label: the coffee is known, and only a yes is missing", { tag: "@s36" }, async ({
  phone,
}) => {
  await phone.signIn();
  await phone.page.addInitScript((lines) => Object.assign(window, { onThePicture: lines }), GUJI_LABEL);
  await phone.open("/scan");
  await expect(phone.sheet("Is this it?")).toBeVisible();
  await expect(phone.page.locator("video")).toHaveCount(1);
  await expect(phone.text("Ethiopia Guji Hambela")).toBeVisible();
  await phone.see("6.7");
  await phone.press("Put it on my shelf");
  await expect(phone.text("On your shelf")).toBeVisible();
});

test("somebody says no to the camera: a photo does as well", {
  annotation: only("the camera is off"),
  tag: "@s36",
}, async ({ phone }) => {
  await phone.signIn();
  await phone.page.context().clearPermissions();
  await phone.page.addInitScript((lines) => Object.assign(window, { onThePicture: lines }), GUJI_LABEL);
  await phone.open("/scan");
  await expect(phone.title("The camera is off for Eight Blocks.")).toBeVisible();
  await expect(phone.button("Type it in")).toBeVisible();
  await phone.isSound();
  const chosen = phone.page.waitForEvent("filechooser");
  await phone.press("Choose a photo");
  await (await chosen).setFiles(PHOTO);
  await expect(phone.sheet("Is this it?")).toBeVisible();
  await phone.press("Put it on my shelf");
  await expect(phone.text("On your shelf")).toBeVisible();
});

test("one bag, day by day: brewing it, a note, and what can happen to it", async ({ phone, given }) => {
  test.slow();
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  const box = await given.order({ lines: [{ coffee: PINK }] });
  await given.until(box.number, "handed_over");
  await phone.clock({ minutes: 5 });
  await phone.open("/shelf");
  await expect(phone.button(/^Guji Hambela/)).toBeVisible();
  await phone.see("6.1");
  await phone.press(/^Guji Hambela/);
  await expect(phone.title("Guji Hambela")).toBeVisible();
  await phone.see("6.3");
  await phone.press("More");
  await phone.see("6.5");
  await phone.choose("I froze it");
  await expect(phone.text(/froze|freezer/i)).toBeVisible();
  await phone.press("More");
  await phone.choose("Out of the freezer");

  // At its best, and then a cup of it.
  await phone.clock({ to: "2027-05-02T13:00:00Z" });
  await phone.open("/shelf");
  await phone.press(/^Guji Hambela/);
  await expect(phone.title("Guji Hambela")).toBeVisible();
  await phone.see("6.4");
  await phone.press(/^Your usual brew/);
  await expect(phone.title("Brew")).toBeVisible();
  await phone.see("6.9");
  await phone.press(/^Pour-over/);
  await expect(phone.button("Start")).toBeVisible();
  await phone.see("6.10");
  await phone.press("Start");
  await expect(phone.button("Pause")).toBeVisible();
  await phone.see("6.11");
  await phone.page.clock.fastForward(50_000);
  await phone.press("Pause");
  await expect(phone.button("Go on")).toBeVisible();
  await phone.see("6.12");
  await phone.press("Go on");
  await phone.page.clock.fastForward(190_000);
  await phone.press("Done");
  await expect(phone.text(/^How was it\?/)).toBeVisible();
  await phone.pick("Bitter");
  await phone.type("A note for yourself", "Peachy. A little too fine.");
  await phone.see("6.13");
  await phone.press("Save");
  await expect(phone.text("Saved with this bag")).toBeVisible();

  await phone.press(/^My note/);
  await expect(phone.page.getByLabel("My note")).toHaveValue("Peachy. A little too fine.");
  await phone.pick("Again");
  await phone.see("6.17");
  await phone.press("Done");
  await expect(phone.title("Guji Hambela")).toBeVisible();
  await phone.press("More");
  await phone.choose("Finished it");
  await expect(phone.sheet("Finished")).toBeVisible();
  await phone.see("6.15");
  await phone.press("Close");
  await expect(phone.title("Shelf")).toBeVisible();
  await phone.open("/tried");
  await expect(phone.text("Peachy. A little too fine.")).toBeVisible();
  await phone.see("6.16");
});

test("a bag that runs out while a roast is still in time", async ({ phone, given }) => {
  await phone.signIn();
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  await phone.clock({ to: "2027-05-03T14:00:00Z" });
  await phone.open("/shelf");
  await expect(phone.button(/^Buy again, \$22/)).toBeVisible();
  await phone.see("6.14");
  await phone.press(/^Buy again, \$22/);
  await expect(phone.sheet("Buy again")).toBeVisible();
  await phone.see("3.21");
  await phone.press(phone.by("Pay with Apple Pay", "Pay with Google Pay"));
  await expect(phone.title("You are in the next roast.")).toBeVisible();
});
