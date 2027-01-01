import { only } from "../src/lists";
import { byAnother, expect, itLeaves, TEAM, test, workAs } from "../src/roasters";

// Boxes, and bags for cafés, with the app for roasteries (docs/FLOWS.md, situations 106 and 132).

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const LEE = { email: "lee@example.com", name: "Lee Park", lines: [{ coffee: RWANDA }], ship: ["blue-door"] };
const GRACE = {
  email: "grace@example.com",
  name: "Grace Hall",
  lines: [{ coffee: GUJI }],
  ship: ["blue-door"],
};

test("all boxes with one button, and the labels of USPS", { tag: ["@s132"] }, async ({ phone, given }) => {
  const lee = await given.order(LEE);
  const grace = await given.order({ ...GRACE, gift: { to: "Ruth Hall", note: "Happy birthday!" } });
  await given.until(lee.number, "roasted");
  await workAs(phone, "ana", "/orders?show=ship");
  await expect(phone.button(/^Lee P\./)).toBeVisible();
  await phone.see("3.10");
  // Nobody has said when the mail comes, so the list asks once.
  await phone.press(/^When does the mail usually come/);
  await phone.press("Later");
  await phone.press("Save");
  await expect(phone.text(/^The mail comes .* at 1:45\spm$/)).toBeVisible();
  await expect(phone.button(/^When does the mail/)).toHaveCount(0);
  await phone.press(/^Lee P\./);
  await expect(phone.title(/^Lee P/)).toBeVisible();
  await expect(phone.text("USPS Ground")).toBeVisible();
  await phone.press("More");
  await phone.press(/^Box of/);
  await phone.see("3.11");
  await phone.open("/orders?show=ship");
  await phone.press(/^Print 2 labels/);
  await expect(phone.title(/^2 labels are|^Two labels are/i)).toBeVisible();
  await phone.see("3.12");
  await phone.tick(/^Lee P\.: /);
  await phone.press("Done");
  await expect(phone.text("The label is printed")).toBeVisible();

  // Two days later USPS has not seen one of them.
  await phone.clock({ days: 2 });
  await phone.open("/orders?show=ship");
  await expect(phone.button(/^Lee P\./)).toBeVisible();
  await phone.see("3.24");
  expect(grace.number).toMatch(/^EB-/);
});

test("a box came back, and goes on the shelf", { tag: ["@s132"] }, async ({ phone, given }) => {
  const { number } = await given.order(LEE);
  await given.until(number, "shipped");
  await given.ask("box", { number, what: "returning", note: "Address not complete" });
  await given.ask("box", { number, what: "returned" });
  await workAs(phone, "jamie", `/order/${number}`);
  await expect(phone.text("The box came back")).toBeVisible();
  await phone.see("3.13");
  await phone.press("The bag is fine");
  await expect(phone.text("Keep it here. We tell you what Lee chooses.")).toBeVisible();
  await phone.open(`/order/${number}`);
  await phone.press("The bag is damaged");
  await itLeaves(phone, /^We write to Lee in \d+ seconds\.$/);
  await expect(phone.text("Thank you. It costs you nothing.")).toBeVisible();
});

test("bags for a café go out, and can be taken back for ten minutes", { tag: ["@s106"] }, async ({
  phone,
  given,
  browser,
}) => {
  await given.ask("wholesale");
  await phone.clock({ to: "2027-04-23T14:00:00Z" });
  await workAs(phone, "jamie", "/orders?show=ship");
  await expect(phone.text("Cafés and offices")).toBeVisible();
  await phone.press(/^Fullerton Studio/);
  await expect(phone.title("Fullerton Studio")).toBeVisible();
  await phone.see("3.17");
  await phone.press(/^It went out|^It is shipped|^They have it/);
  await phone.press(/^Take it back/);
  await expect(phone.button(/^It went out|^It is shipped|^They have it/)).toBeVisible();
  const day = await byAnother<{ forBusinesses: { number: string; company: string }[] }>(
    phone,
    browser,
    given,
    TEAM.ana,
    "GET /roaster/blue-door/today",
  );

  // One that picks up says its name at the counter like everybody else, so it stands below the people on the shelf.
  const [one] = day.forBusinesses;
  // It is in the shop again, so it stands there.
  expect(one).toBeDefined();
  await given.ask("change", {
    table: "wholesale_order",
    where: { number: one?.number },
    set: { gets_there: "pickup" },
  });
  await phone.open("/orders?show=shelf");
  await expect(phone.text("Cafés that pick up")).toBeVisible();
  await phone.press(new RegExp(`^${one?.company}`));
  await phone.press("They have it");
  await expect(phone.button(/^Take it back/)).toBeVisible();
});

test("the roast of a café’s bags was stopped: they stay here, and no button lets them go", {
  tag: ["@s106"],
}, async ({ phone, given }) => {
  await given.ask("wholesale");
  const { number } = await given.ask<{ number: string }>("order", {
    email: "mei@example.com",
    name: "Mei Chen",
    lines: [{ coffee: "blue-door/house-espresso" }],
  });
  await given.ask("until", { number, status: "handed_over" });
  await given.ask("report", { number, kind: "foreign_object", note: "A tin tie", phone: "+13125550142" });
  await phone.clock({ minutes: 1 });
  await workAs(phone, "jamie");
  await expect(phone.text("Keep the 5 lb for Fullerton Studio here")).toBeVisible();
  await phone.open("/orders?show=ship");
  await expect(phone.text("Keep it here. House Espresso was stopped").first()).toBeVisible();
  await phone.press(/^Fullerton Studio/);
  await expect(phone.title("Fullerton Studio")).toBeVisible();
  await expect(
    phone.text(/^Keep it here\. The House Espresso roasted .* was stopped\. Nobody should drink it\./),
  ).toBeVisible();
  await expect(phone.button(/^It went out/)).toHaveCount(0);
});

test("a box for a café goes by mail, and the camera reads its number", { tag: ["@s106"] }, async ({
  phone,
  given,
}) => {
  await given.ask("wholesale");
  const at = "cedar-and-sons";
  const account = await given.ask<string>("accountOf", { company: "fullerton-studio", shop: at });
  const { id } = await given.ask<{ id: string }>("regular", {
    account,
    shop: at,
    everyWeeks: 2,
    firstOn: "2027-04-16",
    lines: { "Peru San Ignacio": 1 },
  });
  expect(id).toBeTruthy();
  await phone.clock({ to: "2027-04-16T19:00:00Z" });
  await workAs(phone, "theo", "/orders?show=ship");
  await phone.press(/^Fullerton Studio/);
  await expect(phone.page.getByLabel("Number on the label of USPS")).toBeVisible();
  await phone.press("Read it with the camera");
  await expect(phone.text("Hold the bars of the label in the frame.")).toBeVisible();
  await phone.scan("X003ABCDEF");
  await expect(phone.text(/^These are other bars/)).toBeVisible();
  await phone.scan("420606149400100000000000000057");
  await expect(phone.page.getByLabel("Number on the label of USPS")).toHaveValue(
    "9400 1000 0000 0000 0000 57",
  );
  await phone.press("It is shipped");
  await expect(phone.button(/^Take it back/)).toBeVisible();
  await phone.clock({ minutes: 11 });
  const letter = await given.mail("sam@fullertonstudio.example", "business_out");
  expect(letter.text).toContain("9400100000000000000057");
});

test("roasted, and not on the shelf yet: somebody comes early", { tag: ["@s113"] }, async ({
  phone,
  given,
}) => {
  const { number } = await given.order({
    email: "dana@example.com",
    name: "Dana Kim",
    lines: [{ coffee: GUJI }],
  });
  await given.until(number, "roasted");
  await workAs(phone, "jamie", "/orders");
  await expect(phone.text("Roasted, not on the shelf yet")).toBeVisible();
  await phone.see("3.29");
  await phone.open(`/order/${number}?more=yes`);
  await expect(phone.text("Not on the shelf yet")).toBeVisible();
  await phone.open("/orders");
  await phone.press(/^Dana K\./);
  await expect(phone.text("Nobody has pressed “On the shelf”.")).toBeVisible();
  await phone.press("Hand over");
  await expect(phone.text("Dana has the coffee.")).toBeVisible();
});

test("a shop that only sends boxes has no shelf, no camera button and no closed door", {
  annotation: only("No page speaks of a counter that this shop does not have."),
  tag: ["@s132"],
}, async ({ phone, given }) => {
  await given.ask("onlySends");
  const lee = await given.order(LEE);
  await given.until(lee.number, "roasted");
  await workAs(phone, "ana", "/");
  await expect(phone.text(/^You are closed today/)).toHaveCount(0);
  await expect(phone.button("Scan a code")).toHaveCount(0);
  await phone.isSound();
  await phone.open("/orders");
  await expect(phone.button(/^Lee P\./)).toBeVisible();
  await expect(phone.page.getByRole("radio", { name: /^Ship/ })).toBeChecked();
  await expect(phone.page.getByRole("radio", { name: /^Shelf/ })).toHaveCount(0);
  await phone.isSound();
  await phone.open("/shop");
  await expect(phone.button(/^Pickup/)).toBeVisible();
  await phone.isSound();
});
