import { expect, type Page } from "./test";

// What a customer does over and over, said once.

export const GUJI = { shop: "blue-door", coffee: "ethiopia-guji-hambela", name: "Ethiopia Guji Hambela" };
export const MARCALA = { shop: "blue-door", coffee: "honduras-marcala", name: "Honduras Marcala" };
export const PINK = {
  shop: "cedar-and-sons",
  coffee: "colombia-pink-bourbon",
  name: "Colombia Pink Bourbon",
};
export const HUEHUE = {
  shop: "north-branch",
  coffee: "guatemala-huehuetenango",
  name: "Guatemala Huehuetenango",
};
type Coffee = typeof GUJI;

/** Opens the page of a coffee, picks, and puts it into the bag. Ends in the bag. */
export async function addToBag(
  page: Page,
  c: Coffee,
  o: { readonly grind?: string; readonly size?: string; readonly quantity?: number } = {},
): Promise<void> {
  await page.goto(`/chicago/coffee/${c.shop}/${c.coffee}`);
  await expect(page.getByRole("heading", { level: 1, name: c.name })).toBeVisible();
  if (o.size) await page.getByRole("group", { name: "Size" }).getByRole("button", { name: o.size }).click();
  if (o.grind)
    await page.getByRole("group", { name: "Grind" }).getByRole("button", { name: o.grind }).click();
  for (let n = 1; n < (o.quantity ?? 1); n++) {
    await page
      .getByRole("group", { name: `How many: ${c.name}` })
      .first()
      .getByRole("button", { name: "One more" })
      .click();
  }
  await page.getByRole("button", { name: /^Add to bag/ }).click();
  await expect(page.getByRole("heading", { name: "Your bag" })).toBeVisible();
}

export const GOOD_CARD = "4242424242424242";

export async function fillCard(page: Page, number = GOOD_CARD): Promise<void> {
  await page.getByLabel("Card number").fill(number);
  await page.getByLabel("Expires").fill("12 / 30");
  await page.getByLabel("CVC").fill("123");
}

export async function fillAddress(
  page: Page,
  o: Partial<Record<"street" | "city" | "state" | "zip", string>> = {},
) {
  await page.getByLabel("Street address").fill(o.street ?? "2718 W Palmer St, Apt 2");
  await page.getByLabel("City").fill(o.city ?? "Chicago");
  await page.getByLabel("State").fill(o.state ?? "IL");
  await page.getByLabel("ZIP").fill(o.zip ?? "60647");
}

export const payButton = (page: Page) => page.getByRole("button", { name: /^Pay \$/ });
