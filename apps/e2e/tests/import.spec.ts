import path from "node:path";
import { DOOR, press, title, workAs } from "../src/shop";
import { expect, test } from "../src/test";

// How the coffees of a shop come in: from its own store, or from a file (Web 8.4, 8.5, 8.20, 8.23, 8.24).

const BLANK = path.resolve(import.meta.dirname, "../../web/public/files-to-fill/eightblocks-coffees.csv");
const STORE = [
  {
    name: "Kenya Nyeri",
    sizes: { "12 oz": "24.00", "2 lb": "56.00" },
    words: "Tasting notes: blackcurrant, grapefruit, tomato",
    photo: "nyeri",
  },
  { name: "Mexico Chiapas", sizes: { lg: "44.00" }, words: "Tasting notes: milk chocolate, almond, fig" },
  { name: "Blue Door Mug", kind: "Merch", sizes: { "Default Title": "16.00" } },
];

test("the store on the web, looked at every night", { tag: "@s57" }, async ({
  page,
  given,
  stand,
  see,
  seeMail,
}) => {
  await given.ask("store", { products: STORE });
  await workAs(page, given, stand.url, "ana", "/coffees/import");
  await see("8.4");
  await page.getByLabel("Store address").fill("nobody-lives-here.example");
  await press(page, "Find my coffees");
  await expect(page.getByText(/does not answer|find no Shopify store/)).toBeVisible();
  await page.getByLabel("Store address").fill("bluedoorroasters.example");
  await press(page, "Find my coffees");
  await expect(page.getByText(/2 coffees/).first()).toBeVisible();
  await page.getByLabel("“lg”").fill("2 lb");
  await press(page, "Remember this");
  await expect(page.getByRole("button", { name: "Remember this" })).toBeHidden();
  await see("8.5");
  await page.getByRole("button", { name: /^Publish \d/ }).click();
  await expect(title(page)).toHaveText("Coffees");
  await expect(page.getByText("Kenya Nyeri").filter({ visible: true }).first()).toBeVisible();

  // The night after, the store has another price. We look at 2:10 in the morning and write when people are awake.
  await given.ask("store", {
    products: [{ ...STORE[0], sizes: { "12 oz": "25.00", "2 lb": "56.00" } }, ...STORE.slice(1)],
  });
  await given.clock({ to: "2027-04-16T14:15:00Z" });
  await seeMail("5.69", "ana@bluedoorroasters.example", "store_changed");
  await page.goto(`${DOOR}/coffees/changed`);
  await expect(page.getByText("$25.00").filter({ visible: true }).first()).toBeVisible();
  await see("8.20");
  await press(page, "Take it");
  await expect(page.getByText("Nothing is different. We look again tonight.")).toBeVisible();
});

test("a spreadsheet, and a file whose columns we do not know", { tag: "@s58" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await workAs(page, given, stand.url, "ana", "/coffees/import/file");
  await see("8.23");
  await page.locator('input[type="file"]').setInputFiles({
    name: "photo.jpg",
    mimeType: "image/jpeg",
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]),
  });
  await expect(page.getByText(/^This is a picture/)).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "ours.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("Kaffee,Beutel,Was es kostet\nSumatra Gayo,12 oz,20.00\nSumatra Gayo,2 lb,47.00\n"),
  });
  await expect(title(page)).toHaveText(/columns/i);
  await page.getByLabel("Kaffee").selectOption({ label: "Name" });
  await page.getByLabel("Beutel").selectOption({ label: "Size" });
  await page.getByLabel("Was es kostet").selectOption({ label: "Price" });
  await expect(page.getByRole("link", { name: "Bring in 1 coffee" })).toBeVisible();
  await see("8.24");
  await page.getByRole("link", { name: "Bring in 1 coffee" }).click();
  await expect(page.getByText("Sumatra Gayo").filter({ visible: true }).first()).toBeVisible();
  await press(page, "Keep all as drafts");
  await expect(title(page)).toHaveText("Coffees");

  await page.goto(`${DOOR}/coffees/import/file`);
  await page.locator('input[type="file"]').setInputFiles(BLANK);
  await expect(page.getByText("Ethiopia Guji").filter({ visible: true }).first()).toBeVisible();
});
