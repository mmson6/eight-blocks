import { workAsUs } from "../src/ours";
import { open, press, title } from "../src/shop";
import { expect, type Page, test } from "../src/test";

// "Where are you?" once there is a second city (Web 12.11). Today is Thursday, April 15, 2027.

const footer = (page: Page) => page.getByRole("contentinfo");

test("with one city there is nothing to choose, and nothing leads to a choice", async ({ page }) => {
  await page.goto("/");
  await expect(footer(page).getByText("Chicagoland")).toBeVisible();
  await expect(footer(page).getByRole("link", { name: /Chicagoland/ })).toHaveCount(0);
  await page.goto("/cities");
  await expect(page.getByRole("radio")).toHaveCount(1);
  await press(page, "Show me coffee");
  await expect(title(page)).toHaveText("Fresh coffee from Chicagoland roasters.");
});

test("a city opens soon: we say it, and whoever wants to hears it on the day", async ({
  page,
  given,
  stand,
  see,
}) => {
  await given.ask("secondCity", { state: "soon" });
  await page.goto("/");
  await footer(page).getByRole("link", { name: "Chicagoland, choose another city" }).click();
  await expect(title(page)).toHaveText("Where are you?");
  await expect(page.getByText("9 roasters, 3 take orders")).toBeVisible();
  await see("12.11");
  // The ZIP code of Milwaukee picks it.
  await page.getByLabel("City or ZIP code").fill("53202");
  await expect(page.getByRole("radio", { name: /Milwaukee/ })).toBeChecked();
  await page.getByLabel("Email").fill("wim@example.com");
  await see("12.11");
  await press(page, "Tell me when Milwaukee opens");
  await expect(title(page)).toHaveText("We will tell you.");

  await workAsUs(page, given, stand.url, "/cities");
  await expect(page.getByText("Everybody reads “Opening soon”, and can ask to hear when.")).toBeVisible();
  await press(page, "Open Milwaukee");
  await expect(page.getByText("Milwaukee is open. One person who waited hears it now.")).toBeVisible();
  expect((await given.mail("wim@example.com", "city_opens")).subject).toBe("We are in Milwaukee now");
});

test("two cities: the ZIP code, the device, and a town that is far from both", async ({
  page,
  given,
  see,
  stand,
  context,
}) => {
  await given.ask("secondCity", { state: "open" });
  await page.goto("/cities");
  await page.getByLabel("City or ZIP code").fill("Milwau");
  await expect(page.getByRole("radio", { name: /Milwaukee/ })).toBeChecked();
  await press(page, "Show me coffee");
  await expect(title(page)).toHaveText("Fresh coffee from Milwaukee roasters.");
  await expect(footer(page).getByRole("link", { name: /^Milwaukee/ })).toBeVisible();

  // A new address begins in their state, and not in the one of our first city.
  await given.signedIn(context, stand.url, { email: "maya@example.com", name: "Maya Reed" });
  await page.goto("/account/addresses/edit");
  await expect(page.getByLabel("State")).toHaveValue("WI");

  // The address of a page says which city it is about, whatever somebody chose before.
  await page.goto("/chicago/roasters");
  await expect(footer(page).getByRole("link", { name: /^Chicagoland/ })).toBeVisible();
  await page.goto("/milwaukee/roasters");
  await expect(page.getByText("Lakeside Roasters").filter({ visible: true }).first()).toBeVisible();

  await page.goto("/cities");
  await page.getByLabel("City or ZIP code").fill("Zzyzx");
  await expect(page.getByText("We do not know “Zzyzx”. Try a ZIP code or another name.")).toBeVisible();
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 40.71, longitude: -74.0 });
  await page.getByLabel("City or ZIP code").fill("");
  await press(page, "Use my location");
  await expect(page.getByText(/^No city of ours is near you yet\./)).toBeVisible();
  await see("12.11");
});

// On its own: a browser may answer with a place that is ten minutes old (`maximumAge`), and Safari's does.
test("the device is near one of our cities", async ({ page, given, context }) => {
  await given.ask("secondCity", { state: "open" });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 43.04, longitude: -87.91 });
  await page.goto("/cities");
  await expect(page.getByRole("radio", { name: /Chicagoland/ })).toBeChecked();
  await press(page, "Use my location");
  await expect(page.getByRole("radio", { name: /Milwaukee/ })).toBeChecked();
});

test("the sheet with the neighborhoods leads to the other city", async ({ page, given, small }) => {
  await given.ask("secondCity", { state: "open" });
  await page.goto("/");
  if (small) {
    await press(page, "Menu");
    await page.getByRole("button", { name: /Chicagoland/ }).click();
  } else {
    await page.getByRole("button", { name: "Chicagoland" }).click();
  }
  await open(page, "Choose another city");
  await expect(title(page)).toHaveText("Where are you?");
});
