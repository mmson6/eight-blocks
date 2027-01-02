import { only } from "../src/lists";
import { workAsUs } from "../src/ours";
import { press, title } from "../src/shop";
import { expect, isSound, type Page, test } from "../src/test";

// "That is our mistake, and we already know about it" (Web 10.30). That it is true, and that there is a way on.

const broke = (page: Page) => expect(page.getByRole("heading", { name: "This did not load." })).toBeVisible();

test("the API breaks: the page loads again once it is well", {
  annotation: only("A page comes back by itself after we were down."),
  tag: "@s41",
}, async ({ page, given }) => {
  await given.down(true, "broken");
  await page.goto("/help");
  await broke(page);
  await expect(page.getByText("Your bag and your orders are safe.")).toBeVisible();
  await isSound(page);
  await press(page, "Try again");
  await broke(page);
  await given.down(false);
  await press(page, "Try again");
  await expect(page.getByRole("heading", { level: 1, name: "Help" })).toBeVisible();
});

test("a page that we could not make stands on our list, until somebody has fixed it", {
  tag: "@s41",
}, async ({ page, given, stand }) => {
  await given.down(true, "nonsense");
  await page.goto("/chicago/roasters/blue-door");
  await broke(page);
  await given.down(false);
  await press(page, "Try again");
  await expect(page.getByRole("heading", { level: 1, name: "Blue Door Roasters" })).toBeVisible();

  await workAsUs(page, given, stand.url);
  await page.getByRole("link", { name: /^Look: .* of ours broke$/ }).click();
  await expect(title(page)).toHaveText("What broke");
  const open = page.getByRole("list", { name: "Open" });
  const line = open.getByRole("listitem").filter({ hasText: "/[market]/roasters/[slug]" }).first();
  await expect(line).toContainText("TypeError: Cannot read properties of undefined");
  await expect(line).toContainText("The website, while it made the page · ");
  await expect(line).toContainText(/look for [\w-]{36} in the log/);
  // The address of a shop is no secret, but here only the pattern of the page stands.
  await expect(open).not.toContainText("blue-door");
  await isSound(page);

  const buttons = open.getByRole("button", { name: /^It is fixed/ });
  for (let left = await buttons.count(); left > 0; left--) {
    await buttons.first().click();
    if (left > 1) await expect(buttons).toHaveCount(left - 1);
  }
  await expect(page.getByText("Nothing is open.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Fixed" }).getByRole("listitem").first()).toContainText(
    "fixed today,",
  );
  await page.goto("/admin");
  await expect(page.getByRole("link", { name: "Nothing broke" })).toBeVisible();
});

test("a script that stops in three browsers reaches us, and nothing about them", {
  annotation: only("We hear of a broken script, and nothing about who saw it."),
  tag: "@s41",
}, async ({ page, given, stand, browser }) => {
  for (let visitor = 0; visitor < 3; visitor++) {
    const context = await browser.newContext();
    const theirs = await context.newPage();
    await theirs.goto(`${stand.url}/chicago/roasters/blue-door?from=friend`);
    await expect(theirs.getByRole("heading", { level: 1, name: "Blue Door Roasters" })).toBeVisible();
    const asked: string[] = [];
    // Once we have it: whoever closes the window before that takes it along.
    theirs.on("response", (r) => {
      if (r.url().endsWith("/v1/shop/mistakes")) asked.push(r.request().postData() ?? "");
    });
    await expect(async () => {
      await theirs.evaluate(() => {
        const stop = (from: string, message: string) => {
          const error = new TypeError(message);
          error.stack = `TypeError: ${message}\n    at t (${from}/_next/static/chunks/a.js:1:2)`;
          window.dispatchEvent(new ErrorEvent("error", { error, message }));
        };
        // Twice the same, and one of something that the visitor added to the browser.
        stop(window.location.origin, "x is not a function");
        stop(window.location.origin, "x is not a function");
        stop("chrome-extension://abc", "y is not a function");
      });
      expect(asked).toHaveLength(1);
    }).toPass();
    expect(JSON.parse(asked[0] ?? "{}")).toEqual({
      side: "browser",
      place: "/[market]/roasters/[slug]",
      said: "TypeError: x is not a function",
    });
    await context.close();
  }
  await workAsUs(page, given, stand.url, "/mistakes");
  const line = page.getByRole("list", { name: "Open" }).getByRole("listitem");
  await expect(line).toHaveCount(1);
  await expect(line).toContainText("In the visitor’s browser, ");
  await expect(line).toContainText("3 times, first today,");
});
