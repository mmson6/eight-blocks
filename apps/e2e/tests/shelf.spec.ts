import path from "node:path";
import { DOOR, GUJI, open, press, title, workAs } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// The coffees of a shop (Web group 8): one coffee, a size, a photo, a recipe, sold out, several at once, a set, a mug.

const PHOTO = path.resolve(import.meta.dirname, "../../web/public/pictures/cup.jpg");
const GUJI_PAGE = "/chicago/coffee/blue-door/ethiopia-guji-hambela";
const coffee = (name: string) => new RegExp(`^(Edit|Sold out\\?) ${name}`);

test("a new price and a new word are on the page at once", { tag: ["@s59", "@s60"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("costs");
  await workAs(page, given, stand.url, "ana", "/coffees");
  await expect(title(page)).toHaveText("Coffees");
  await see("8.1");
  await open(page, coffee("Ethiopia Guji Hambela"));
  await expect(title(page)).toHaveText("Ethiopia Guji Hambela");
  await see("8.2");
  await page.getByLabel("Three tasting notes").fill("jasmine, apricot, black tea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.", { exact: true })).toBeVisible();

  await press(page, /^Edit 12 oz/);
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("What you keep")).toBeVisible();
  await see("8.14");
  await sheet.getByLabel("Price").fill("23.50");
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toBeHidden();

  await open(page, "See it as a customer");
  await expect(page.getByText("$23.50").first()).toBeVisible();
  await expect(page.getByText(/apricot/).first()).toBeVisible();
});

test("a photo is cut to the shape of the page, and a recipe gets its steps", { tag: "@s59" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/coffees");
  await open(page, coffee("Ethiopia Guji Hambela"));
  await open(page, "Change photos");
  await expect(title(page)).toHaveText("Photos of Ethiopia Guji Hambela");
  const photos = page.getByRole("list", { name: "Photos" }).getByRole("img");
  const before = await photos.count();
  await page.locator('input[type="file"]').setInputFiles(PHOTO);
  const cut = page.getByRole("img", { name: /^Your photo in the shape/ });
  await expect(cut).toBeVisible();
  await page.getByLabel("Larger").fill("1.6");
  await cut.press("ArrowLeft");
  await press(page, "Turn");
  await see("8.13");
  await press(page, "Save");
  await expect(photos).toHaveCount(before + 1);
  await press(page, `Move photo ${before + 1} forward`);
  await press(page, `Remove photo ${before + 1}`);
  await expect(photos).toHaveCount(before);

  await page.goto(`${DOOR}/coffees`);
  await open(page, coffee("Ethiopia Guji Hambela"));
  await open(page, "Add a recipe");
  await expect(title(page)).toBeVisible();
  await page.getByLabel("With").selectOption("french_press");
  await page.getByLabel("Coffee, g").fill("30");
  await page.getByLabel("Water, g").fill("500");
  await page.getByRole("textbox", { name: "Step 1, at" }).fill("0:00");
  await page.getByRole("textbox", { name: "Step 1, what to do" }).fill("Pour all of the water");
  await press(page, "Add a step");
  await page.getByRole("textbox", { name: "Step 2, at" }).fill("4:00");
  await page.getByRole("textbox", { name: "Step 2, what to do" }).fill("Press slowly");
  await see("8.15");
  await press(page, "Save");
  await expect(title(page)).toHaveText("Ethiopia Guji Hambela");
  await expect(page.getByText(/^French press, 30 g to 500 g/)).toBeVisible();
  await page.goto(GUJI_PAGE);
  await page.getByText(/^French press: 30 g coffee/).click();
  await expect(page.getByText("Press slowly")).toBeVisible();
});

test("sold out by anybody of the team, and away for good by the owner", { tag: ["@s61", "@s62"] }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.order({ email: DANA, name: "Dana Kim", lines: [{ coffee: GUJI }] });
  await workAs(page, given, stand.url, "jamie", "/coffees");
  await open(page, coffee("Ethiopia Guji Hambela"));
  await page.getByRole("radio", { name: /^Sold out for now/ }).check();
  await see("8.11");
  await press(page, "Save");
  await expect(title(page)).toHaveText("Coffees");
  await page.goto(GUJI_PAGE);
  await expect(page.getByRole("button", { name: /^Tell me/ }).first()).toBeVisible();

  await workAs(page, given, stand.url, "ana", "/coffees");
  await open(page, coffee("Ethiopia Guji Hambela"));
  await press(page, "Archive");
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("1 bag is in the next roasts")).toBeVisible();
  await expect(sheet.getByRole("radio", { name: /^Delete it/ })).toBeDisabled();
  await see("8.17");
  await sheet.getByRole("button", { name: "Archive" }).click();
  await expect(title(page)).toHaveText("Coffees");
  await open(page, "Archived, 1");
  await open(page, coffee("Ethiopia Guji Hambela"));
  await press(page, "Bring it back");
  await expect(page.getByRole("button", { name: "Archive" })).toBeVisible();
});

test("a new coffee from a photo of its bag", { tag: "@s59" }, async ({ page, given, stand, see }) => {
  await given.ask("label");
  await workAs(page, given, stand.url, "ana", "/coffees/new");
  await expect(page.getByRole("heading", { name: "Four things are enough" })).toBeVisible();
  await see("8.12");
  await page.locator('input[type="file"]').setInputFiles(PHOTO);
  await expect(page.getByText("This is what we read. Please check it.")).toBeVisible();
  await expect(page.getByLabel("Name")).toHaveValue("Peru La Coipa");
  await page.getByLabel("Taste").selectOption("chocolate_nutty");
  await page.getByLabel(/^Price of a 12 oz bag/).fill("21");
  await press(page, "Put it on sale");
  await expect(title(page)).toHaveText("Coffees");
  await page.goto("/chicago/roasters/blue-door");
  await expect(page.getByRole("link", { name: /Peru La Coipa/ }).first()).toBeVisible();
});

test("one dollar more for three coffees, and bags that are left over", { tag: ["@s60", "@s62"] }, async ({
  page,
  given,
  stand,
  see,
  small,
}) => {
  await given.ask("costs");
  await workAs(page, given, stand.url, "ana", "/coffees");
  if (small) {
    await open(page, "Change several");
    for (const name of ["Ethiopia Guji Hambela", "Rwanda Nyamasheke"]) {
      await page.getByRole("checkbox", { name }).check();
    }
  } else {
    for (const name of ["Ethiopia Guji Hambela", "Rwanda Nyamasheke"]) {
      await page.getByRole("checkbox", { name: `Choose ${name}` }).check();
    }
    await open(page, /^Change/);
  }
  await page.getByLabel("What", { exact: true }).selectOption({ label: "Price of the 12 oz bag" });
  await page.getByLabel("How", { exact: true }).selectOption("add");
  await page.getByLabel("Dollars").fill("1.00");
  await expect(page.getByText("$23.00").filter({ visible: true }).first()).toBeVisible();
  await see("8.16");
  await press(page, /^Change \d+ prices?$/);
  await expect(title(page)).toHaveText("Coffees");
  await expect(page.getByText("$23").filter({ visible: true }).first()).toBeVisible();

  await open(page, /ready bags/i);
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Coffee").selectOption({ label: "Ethiopia Guji Hambela" });
  await sheet.getByLabel("How many bags").fill("4");
  await sheet.getByLabel("Roasted on").fill("2027-04-13");
  await expect(sheet.getByText(/Ready, roasted Tue, Apr 13/)).toBeVisible();
  await see("8.3");
  await sheet.getByRole("button", { name: "Put 4 bags on sale" }).click();
  await expect(sheet).toBeHidden();
  await page.goto(GUJI_PAGE);
  await expect(page.getByText(/Roasted Tue, Apr 13/i).first()).toBeVisible();
});

test("a set of three, and the mug next to the coffee", { tag: "@s63" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/coffees/sets");
  await page.getByLabel("Name").fill("The Tuesday Three");
  const add = page.getByLabel("Add a coffee");
  for (const name of ["Ethiopia Guji Hambela", "Rwanda Nyamasheke", "Honduras Marcala"]) {
    await add.selectOption({ label: `${name}, Tue` });
    await expect(page.getByRole("button", { name: `Remove ${name}` })).toBeVisible();
  }
  await page.getByLabel("Price of the set").fill("52");
  await see("8.21");
  await press(page, "Put it on sale");
  await expect(page.getByRole("button", { name: "Put it on sale" })).toBeHidden();
  await page.goto("/chicago/roasters/blue-door");
  await page
    .getByRole("link", { name: /The Tuesday Three/ })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "What is in it" })).toBeVisible();

  // Two are packed. With other coffees in the set they are something else.
  await given.ask("change", {
    table: "product_variant",
    where: { price_cents: 5200, size_label: "3 × 6 oz" },
    set: { ready_quantity: 2, ready_roasted_on: "2027-04-13" },
  });
  await page.goto(`${DOOR}/coffees`);
  await page
    .getByRole("link", { name: /The Tuesday Three/ })
    .filter({ visible: true })
    .first()
    .click();
  await press(page, "Remove Honduras Marcala");
  await expect(
    page.getByText(
      "Two sets are packed already, with the coffees as they were. They leave your page when you save.",
    ),
  ).toBeVisible();
  await press(page, "Save");
  await expect(page).toHaveURL(new RegExp(`${DOOR}/coffees$`));

  await page.goto(`${DOOR}/coffees/things`);
  await page.getByLabel("What", { exact: true }).fill("Blue Door mug");
  await page.getByLabel("Price", { exact: true }).fill("16");
  await press(page, "Add it");
  await expect(page.getByRole("button", { name: "Edit Blue Door mug" })).toBeVisible();
  await see("8.22");
  await press(page, "I would");
  await expect(page.getByText("Noted. You are on the list.")).toBeVisible();
  await page.goto("/chicago/roasters/blue-door");
  await expect(page.getByText("Blue Door mug")).toBeVisible();
});
