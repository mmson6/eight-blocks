import { only } from "../src/lists";
import { open, press, title } from "../src/shop";
import { expect, test } from "../src/test";

// The desk of `pnpm demo`: whoever looks at the product for the first time is everybody in it.

test("be somebody, move the clock, read an email", {
  annotation: only("The page with which we show the product."),
}, async ({ page }) => {
  await page.goto("/test/demo");
  await expect(page.getByText("Thursday, April 15, 2027 at 9:12 AM in Chicago")).toBeVisible();
  await press(page, "Five orders for Tuesday’s roast");
  await press(page, "Be Ana");
  await expect(title(page)).toHaveText("Thursday, Apr 15");
  await page.goto("/test/demo");
  await press(page, "Be Dana Kim");
  await expect(
    page
      .getByRole("link", { name: "Your account" })
      .or(page.getByRole("button", { name: "Menu" }))
      .first(),
  ).toBeVisible();
  await page.goto("/test/demo");
  await press(page, "Tomorrow, 8:05 am");
  await expect(page.getByText("Friday, April 16, 2027 at 8:05 AM in Chicago")).toBeVisible();
  await page.getByRole("link", { name: /order/i }).first().click();
  await expect(page.getByRole("heading").first()).toBeVisible();
});

test("the very first day of the site", {
  annotation: only("Going to the first day and back, on the page with which we show the product."),
}, async ({ page }) => {
  await page.goto("/test/demo");
  await press(page, "The very first day");
  await press(page, "Be Mike");
  await expect(title(page)).toHaveText("Thursday, April 15");
  await page.goto("/admin/cities");
  await press(page, "Say that Chicagoland opens soon");
  await expect(page.getByText("Everybody reads “Opening soon”, and can ask to hear when.")).toBeVisible();
  await page.goto("/");
  await expect(title(page)).toHaveText("Fresh coffee from Chicago roasters, soon.");
  // And back to the shop with everything in it.
  await page.goto("/test/demo");
  await press(page, "Start from the beginning");
  await page.goto("/");
  await expect(title(page)).toHaveText("Fresh coffee from Chicagoland roasters.");
  await open(page, "Terms");
});
