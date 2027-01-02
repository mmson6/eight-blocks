import { only } from "../src/lists";
import { expect, type Given, test, workAs } from "../src/roasters";

// A roast is stopped while its bags are on the table, on the shelf, or in a box with a label on it (docs/FLOWS.md, situation 75; docs/PROBLEMS.md,
// part 4). Whoever works there reads which bag stays and which one goes, on every page on which they would take one into their hands.

const [GUJI, RWANDA] = ["blue-door/ethiopia-guji-hambela", "blue-door/rwanda-nyamasheke"];
const DANA = { email: "dana@example.com", name: "Dana Kim", lines: [{ coffee: GUJI }, { coffee: RWANDA }] };
const LEE = { email: "lee@example.com", name: "Lee Park", lines: [{ coffee: RWANDA }], ship: ["blue-door"] };
const smoke = (given: Given) =>
  given.ask("stopBatch", {
    shop: "blue-door",
    coffee: "rwanda-nyamasheke",
    roastedOn: "2027-04-20",
    kind: "quality",
    message: "It tastes of smoke. We are sorry.",
  });

test("one of two coffees is stopped: nobody packs it, and the other one goes over the counter", {
  annotation: only("The stopped bag stays, and the rest is handed over."),
  tag: ["@s75", "@s120"],
}, async ({ phone, given }) => {
  const { number } = await given.order(DANA);
  await given.until(number, "roasted");
  await smoke(given);
  await workAs(phone, "jamie", "/pack/2027-04-20");
  await expect(phone.text("Rwanda Nyamasheke is stopped")).toBeVisible();
  await expect(phone.text("Its bag stays here. Nobody packs it")).toBeVisible();
  await expect(phone.page.getByText(/Guji/).first()).toBeVisible();
  await phone.isSound();
  await phone.open("/shelf-ready");
  await phone.press("All of them are here");
  await phone.press("Tell 1 person it is ready");
  await phone.open("/orders");
  await expect(phone.text("The Rwanda Nyamasheke stays here. Its roast was stopped")).toBeVisible();
  await phone.press(/^Dana K\./);
  await expect(phone.text("The Rwanda Nyamasheke stays here.")).toBeVisible();
  await expect(phone.text("Its roast was stopped. Give them only the rest")).toBeVisible();
  await phone.isSound();
  await phone.press("Hand over the rest");
  await expect(phone.text("Dana has the coffee.")).toBeVisible();
});

test("a box of a stopped roast has its label already: the first page says so, and it comes out of the mail", {
  tag: ["@s75", "@s132"],
}, async ({ phone, given }) => {
  const lee = await given.order(LEE);
  const dana = await given.order({ ...DANA, ship: ["blue-door"] });
  await given.until(lee.number, "label");
  await given.until(dana.number, "label");
  await phone.clock({ minutes: 20 });
  await smoke(given);
  await workAs(phone, "ana", "/");
  await expect(phone.text("Do not send Lee’s box")).toBeVisible();
  await expect(phone.text("Take the Rwanda Nyamasheke out of Dana’s box")).toBeVisible();
  await phone.isSound();
  await phone.press(/^Do not send Lee’s box/);
  await expect(phone.text(/^Do not send Lee’s box\. Its roast was stopped\./)).toBeVisible();
  await expect(phone.button("Print it again")).toHaveCount(0);
  await phone.isSound();
  await phone.press("Cancel the label");
  await expect(phone.text(/label is cancelled/i)).toBeVisible();
  await expect(phone.title("Do not send this one.")).toBeVisible();
  await expect(phone.text("Lee knows it, and chooses: a new bag or the money.")).toBeVisible();
  await phone.open("/");
  await expect(phone.text("Do not send Lee’s box")).toHaveCount(0);
  // The page of the stop has the other one on its list, too.
  await phone.open("/problems");
  await phone.press(/^Rwanda Nyamasheke/);
  await expect(phone.text("A box with it is packed")).toBeVisible();
  await expect(phone.text("It has a label. Take this coffee out, and the rest can go")).toBeVisible();
  await phone.isSound();
});
