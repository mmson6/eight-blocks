import { GUJI, press, title } from "../src/shop";
import { DANA, expect, test } from "../src/test";

// Three questions, and what the first page makes of the answers (Web 12.3 to 12.5).

test("three questions without an account, then remembered in one", { tag: "@s6" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await page.goto("/chicago/coffee");
  await page.getByRole("link", { name: "Three questions" }).click();
  await expect(title(page)).toHaveText("How do you make coffee?");
  await press(page, "Next");
  await expect(page.getByText("Pick one, or skip it.")).toBeVisible();
  await page.getByRole("radio", { name: /^Pour-over or drip/ }).check();
  await see("12.3");
  await press(page, "Next");
  await expect(title(page)).toHaveText("What do you like in a cup?");
  await page.goBack();
  await expect(page.getByText("Question 1 of 3")).toBeVisible();
  await page.goForward();
  await page.getByRole("radio", { name: /^Fruity and bright/ }).check();
  await press(page, "Next");
  await expect(title(page)).toHaveText("How long does a bag last you?");
  await press(page, "Skip");
  await expect(title(page)).toHaveText("You like fruity and bright");
  await expect(page.getByRole("link", { name: "See all fruity and bright" })).toHaveAttribute(
    "href",
    "/chicago/coffee?taste=fruity_bright",
  );
  await expect(page.getByRole("button", { name: /^Add .* to bag$/ })).toHaveCount(3);
  await see("12.4");
  await expect(page.getByRole("link", { name: "Sign in, and we remember this" })).toBeVisible();

  // Signed in, the same address asks once more, because a link must never change anything by itself.
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  await page.reload();
  await press(page, "Remember this");
  await expect(page.getByText(/We remember this and put these first\.$/)).toBeVisible();
  await page.goto("/account");
  await expect(
    page.getByText("Fruity and bright, from your answers. You make pour-over or drip coffee."),
  ).toBeVisible();
});

test("the first page knows what somebody likes, and when a bag runs out", { tag: "@s34" }, async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const { number } = await given.order({ lines: [{ coffee: GUJI }] });
  await given.until(number, "handed_over");
  await page.goto("/");
  await expect(title(page)).toHaveText("Welcome back, Dana.");
  await page.getByRole("link", { name: "Answer three questions" }).click();
  await press(page, "Skip");
  await page.getByRole("radio", { name: /^Fruity and bright/ }).check();
  await press(page, "Next");
  await page.getByRole("radio", { name: /^About a week/ }).check();
  await press(page, "Show me coffee");
  await expect(title(page)).toHaveText("You like fruity and bright");

  await given.clock({ to: "2027-04-25T15:00:00Z" });
  await given.signedIn(page.context(), stand.url, { email: DANA });
  await page.goto("/");
  await expect(page.getByText("Your Ethiopia Guji Hambela runs out around Wed, Apr 28")).toBeVisible();
  await expect(
    page.getByText("Blue Door roasts it on Tuesday. Order by Mon, Apr 26, 6:00 pm."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "For your taste" })).toBeVisible();
  await expect(page.getByText("Fruity and bright, from your answers and your last orders.")).toBeVisible();
  await expect(page.getByRole("link", { name: "19P" })).toBeVisible();
  await see("12.5");
  await page.getByRole("link", { name: "Reorder, $22" }).click();
  await expect(title(page)).toHaveText("Ethiopia Guji Hambela");

  await page.goto("/account");
  const learn = page.getByRole("switch", { name: /^Learn from what I buy/ });
  await learn.click();
  await expect(learn).not.toBeChecked();
  await expect(
    page.getByText("Fruity and bright, from your answers. A bag lasts you about a week."),
  ).toBeVisible();
  // Nothing answered is nothing remembered.
  await page.getByRole("link", { name: "Change my answers" }).click();
  await expect(title(page)).toHaveText("How do you make coffee?");
  await press(page, "Skip");
  await expect(title(page)).toHaveText("What do you like in a cup?");
  await press(page, "Skip");
  await expect(title(page)).toHaveText("How long does a bag last you?");
  await press(page, "Skip");
  await expect(title(page)).toHaveText("Coffee in Chicagoland");
  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Answer three questions" })).toBeVisible();
});
