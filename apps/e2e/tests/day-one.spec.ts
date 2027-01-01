import path from "node:path";
import { openLink } from "../src/letters";
import { only } from "../src/lists";
import { passkeyDevice } from "../src/ours";
import { open, press, title } from "../src/shop";
import { expect, isSound, type Page, test } from "../src/test";

// A new installation: the migrations have run and nothing else has happened. This is what the site looks like on the day it goes
// online, and every step from there to an open city, in the order of docs/DEPLOY.md.

const LIST = path.resolve(import.meta.dirname, "../../../data/chicagoland_roasteries_2026-11-12.csv");
const MIKE = { email: "mike@eightblocks.example", name: "Mike Son" };

/** Pages that anybody may open. None of them may fail, whatever is there or is not there yet. */
const EVERYBODY = [
  "/bag",
  "/business",
  "/chicago",
  "/chicago/coffee",
  "/chicago/roasters",
  "/chicago/search?q=kenya",
  "/chicago/told",
  "/cities",
  "/claim",
  "/for-roasteries",
  "/for-roasteries/calculator",
  "/for-roasteries/example",
  "/gift",
  "/help",
  "/how-it-works",
  "/orders",
  "/privacy",
  "/refunds",
  "/shipping-and-pickup",
  "/signin",
  "/sitemap.xml",
  "/taste",
  "/taste/result?family=fruity_bright",
  "/terms",
];

async function nothingFails(page: Page, addresses: readonly string[]): Promise<void> {
  for (const to of addresses) {
    const answer = await page.request.get(to);
    expect(answer.status(), to).toBeLessThan(500);
  }
}

test("before the first city opens there is one page, the policies and a way to sign in", {
  annotation: only("Without any shop, and without errors."),
}, async ({ page, given }) => {
  await given.nothing();
  await nothingFails(page, EVERYBODY);
  await page.goto("/");
  await expect(title(page)).toHaveText("Fresh coffee from Chicago roasters, soon.");
  await expect(page.getByRole("link", { name: "Coffee", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "For roasteries" })).toHaveCount(0);
  await expect(page.getByLabel("Email")).toHaveCount(0);
  await isSound(page);
  // What sells something leads back here.
  await page.goto("/for-roasteries");
  await expect(title(page)).toHaveText("Fresh coffee from Chicago roasters, soon.");
  await open(page, "Terms");
  await expect(title(page)).toHaveText("Terms");
  await open(page, "Sign in");
  await expect(title(page)).toHaveText("Sign in or join");
  await isSound(page);
});

test("from nothing to an open city: the first of us, the list, and the people who waited", {
  annotation: only(
    "The very first day, from an empty database, with every page of ours opened while nothing is there.",
  ),
}, async ({ page, given, browserName, browser, stand, small }) => {
  test.skip(browserName !== "chromium", "only Chromium lends a test a device for passkeys");
  test.setTimeout(120_000);
  await given.nothing();
  await given.ask("firstOfUs", MIKE);
  // Only one person becomes the first.
  expect(await given.ask("firstOfUs", { ...MIKE, email: "eve@example.com" })).toEqual({
    is: "somebody_is_there",
  });

  await passkeyDevice(page);
  await page.goto("/admin/signin");
  await page.getByLabel("Work email").fill(MIKE.email);
  await press(page, "Email me a code");
  const code = await given.mail(MIKE.email, "sign_in_code");
  await page.getByLabel("Code").fill(/\b(\d{3}) ?(\d{3})\b/.exec(code.text)?.slice(1).join("") ?? "");
  await expect(title(page)).toHaveText("Make your passkey");
  await press(page, "Make a passkey");
  await expect(title(page)).toHaveText("Thursday, April 15");
  await isSound(page);

  // Every page of ours opens although there is nothing on it. On a phone the menu is a page of its own.
  if (small) await page.goto("/admin/menu");
  const menu = await page
    .getByRole("link")
    .evaluateAll((all) =>
      all.map((a) => a.getAttribute("href") ?? "").filter((to) => to.startsWith("/admin")),
    );
  expect(menu.length).toBeGreaterThan(8);
  await nothingFails(page, [...new Set(menu)]);

  // The city still lacks its roasteries. We say that it opens soon.
  await page.goto("/admin/cities");
  await expect(page.getByRole("button", { name: "Open Chicagoland" })).toHaveCount(0);
  await press(page, "Say that Chicagoland opens soon");
  await expect(page.getByText("Everybody reads “Opening soon”, and can ask to hear when.")).toBeVisible();

  const { viewport, isMobile, hasTouch, userAgent } = test.info().project.use;
  const somebodyElse = await browser.newContext({
    baseURL: stand.url,
    ...(viewport ? { viewport } : {}),
    ...(isMobile ? { isMobile, hasTouch: hasTouch ?? true } : {}),
    ...(userAgent ? { userAgent } : {}),
  });
  const visitor = await somebodyElse.newPage();
  await visitor.goto("/");
  await visitor.getByLabel("Email").fill("wim@example.com");
  await press(visitor, "Tell me when Chicagoland opens");
  await expect(title(visitor)).toHaveText("We will tell you.");

  // `pnpm places`, before the list comes in, so each page knows its part of the city.
  await given.ask("places");
  await page.goto("/admin/listings/import");
  await page.locator("input[type=file]").setInputFiles(LIST);
  await press(page, "Bring in 123 listings");
  await expect(page.getByText("123 listings brought in")).toBeVisible();
  await open(page, "Start with the first one");
  await page
    .getByRole("link", { name: /^Open / })
    .locator("visible=true")
    .first()
    .click();
  await expect(page.getByText("Not public yet. Compare it with their website, and it is.")).toBeVisible();
  const name = (await title(page).textContent()) ?? "";
  await page.getByRole("checkbox", { name: /compared/i }).check();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(/^Checked/).first()).toBeVisible();

  await page.goto("/admin/cities");
  await press(page, "Open Chicagoland");
  await expect(page.getByText("Chicagoland is open. One person who waited hears it now.")).toBeVisible();

  // Everybody sees a city with one roastery and no coffee yet.
  const news = await given.mail("wim@example.com", "city_opens");
  await openLink(visitor, news, "See Chicagoland");
  await visitor.goto("/");
  await expect(title(visitor)).toHaveText("Fresh coffee from Chicagoland roasters.");
  await isSound(visitor);
  await visitor.goto("/chicago/near/logan-square");
  await expect(title(visitor)).toBeVisible();
  await isSound(visitor);
  await visitor.goto("/chicago/roasters");
  await expect(visitor.getByText(name).filter({ visible: true }).first()).toBeVisible();
  await isSound(visitor);
  await visitor.goto("/chicago/coffee");
  await expect(title(visitor)).toBeVisible();
  await isSound(visitor);
  await nothingFails(visitor, EVERYBODY);
  await somebodyElse.close();
});
