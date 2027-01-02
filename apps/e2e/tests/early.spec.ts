import { only } from "../src/lists";
import { press, title } from "../src/shop";
import { DANA, expect, type Page, test } from "../src/test";

// On a slow phone the page is there some seconds before its scripts. What somebody types and presses in that time is not lost.

/** Holds back every script of the page. The answer lets them through. */
async function withoutScripts(page: Page, address: string): Promise<() => Promise<void>> {
  let release = () => {};
  const held = new Promise<void>((now) => {
    release = now;
  });
  const scripts = /\/_next\/static\/.+\.js/;
  await page.route(scripts, async (route) => {
    await held;
    await route.continue();
  });
  // Playwright waits for the last script otherwise.
  await page.goto(address, { waitUntil: "commit" });
  return async () => {
    release();
    await page.waitForLoadState("load");
  };
}

test("an email that was typed and sent too early arrives, and never stands in the address", {
  annotation: only("No email stands in an address, also before the page is ready."),
}, async ({ page, given }) => {
  await given.ask("pause", { shop: "blue-door", until: "2027-04-16", why: "We are catching up." });
  const go = await withoutScripts(page, "/chicago/roasters/blue-door");
  await page.getByLabel("Email").fill("lea@example.com");
  await press(page, "Tell me when they are back");
  expect(new URL(page.url()).search).toBe("");
  await go();
  await expect(page.getByRole("heading", { name: "We will tell you." })).toBeVisible();
});

test("the fields of one form are all kept, not only the last one", {
  annotation: only("A form that is sent before the page is ready arrives whole."),
}, async ({ page, given, stand }) => {
  await given.signedIn(page.context(), stand.url, { email: DANA, name: "Dana Kim" });
  const go = await withoutScripts(page, "/account/addresses/edit");
  await page.getByLabel("Name", { exact: true }).fill("Dana B. Kim");
  await page.getByLabel("Street address").fill("1901 W Division St");
  await page.getByLabel("City").fill("Chicago");
  await page.getByLabel("ZIP").fill("60622");
  await press(page, "Save");
  await go();
  await expect(title(page)).not.toHaveText("Add an address");
  await expect(page.getByText("Dana B. Kim").first()).toBeVisible();
  await expect(page.getByText(/1901 W Division St/).first()).toBeVisible();
});

test("every kind of field is kept", {
  annotation: only("What is typed before the page is ready stays, in each kind of field."),
}, async ({ page }) => {
  const go = await withoutScripts(page, "/gallery");
  const grind = page.getByLabel("Grind", { exact: true });
  const machine = page.getByRole("radio", { name: "In a drip machine" });
  const search = page.getByLabel("A coffee, a roaster or a taste");
  await grind.selectOption({ label: "Drip" });
  await machine.check();
  await page.getByRole("checkbox", { name: "Remember this address" }).uncheck();
  await search.fill("Guji");
  await go();
  // Something else changes on the same page. What React does not know of would go back to how it was.
  await page.getByRole("switch", { name: /^Look every night/ }).click();
  await expect(page.getByRole("switch", { name: /^Look every night/ })).not.toBeChecked();
  await expect(grind.locator("option:checked")).toHaveText("Drip");
  await expect(machine).toBeChecked();
  await expect(page.getByRole("checkbox", { name: "Remember this address" })).not.toBeChecked();
  await expect(search).toHaveValue("Guji");
});

test("a button that was pressed too early does its work once", {
  annotation: only("A press before the page is ready is done once it is."),
}, async ({ page, given, context }) => {
  await given.ask("secondCity", { state: "open" });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 43.04, longitude: -87.91 });
  const go = await withoutScripts(page, "/cities");
  await press(page, "Use my location");
  await expect(page.getByRole("radio", { name: /Chicagoland/ })).toBeChecked();
  await go();
  await expect(page.getByRole("radio", { name: /Milwaukee/ })).toBeChecked();
});
