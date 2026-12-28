import { expect, test } from "../src/app";
import { DANA } from "../src/test";

// The first opening (App 1.3 to 1.12, 1.21), and whoever comes from a friend (1.4).

/** Two places of the pretend world: one in the middle of the roasters, and one far away from all of them. */
const NEAR = { latitude: 41.9284, longitude: -87.7076 };
const FAR = { latitude: 44.9778, longitude: -93.265 };

test.describe("somebody opens the app for the first time", () => {
  test.use({ isNew: true });

  test("where they are, what they like, and three coffees", async ({ phone, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation(NEAR);
    await phone.open("/");
    await expect(phone.text("with a date on it.")).toBeVisible();
    await phone.see("1.3");
    await phone.press("Get started");
    await expect(phone.text("Which roasters are close to you?")).toBeVisible();
    await phone.see("1.5");
    await phone.press("Use my location");

    await expect(phone.text("What do you like in a cup?")).toBeVisible();
    await phone.see("1.8");
    await phone.pick(/^Fruity and bright/);
    await expect(phone.text("How do you make it?")).toBeVisible();
    await phone.see("1.9");
    await phone.pick(/^Pour-over or drip/);
    await expect(phone.text("How long does a bag last you?")).toBeVisible();
    await phone.see("1.10");
    await phone.pick(/^Two weeks/);

    await expect(phone.title("Three for you")).toBeVisible();
    await expect(phone.text("Fruity and bright, for pour-over")).toBeVisible();
    await phone.see("1.11");
    await phone.press("Continue");
    await expect(phone.text("Know the moment it is ready.")).toBeVisible();
    await phone.see("1.12");
    await phone.press("Turn on notifications");
    await expect(phone.title("Today")).toBeVisible();
    // The next time they are here at once.
    await phone.open("/");
    await expect(phone.title("Today")).toBeVisible();
  });

  test("they say where they are, and skip the questions", async ({ phone }) => {
    await phone.open("/");
    await phone.press("Get started");
    await phone.press("Type a neighborhood");
    await phone.type("Area", "zzz");
    await expect(phone.text("We do not know “zzz”. Try a ZIP code or another name.")).toBeVisible();
    await phone.type("Area", "logan");
    await phone.see("1.7");
    await phone.press(/^Logan Square/);
    await phone.press("Skip the questions");
    await phone.press("Not now");
    await expect(phone.title("Today")).toBeVisible();
    await phone.tab("Shop");
    await expect(phone.button(/Logan Square/)).toBeVisible();
  });

  test("a phone that keeps its place to itself, and one that is far away", async ({
    phone,
    context,
    given,
  }) => {
    await phone.open("/");
    await phone.press("Get started");
    await phone.press("Use my location");
    await expect(phone.text("That is fine: type your area.")).toBeVisible();
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation(FAR);
    await phone.press("Use my location");
    await expect(phone.title("Not near you yet")).toBeVisible();
    await phone.press("Tell me when you open here");
    await phone.type("Email", "far@example.com");
    await phone.see("1.21");
    await phone.press("Tell me when you open here");
    await expect(phone.button("You are on the list")).toBeVisible();
    await given.mail("far@example.com", "waitlist_joined").catch(() => undefined);
    await phone.press("Look around anyway");
    await expect(phone.title("Today")).toBeVisible();
  });

  test("a friend has sent them", async ({ phone, given }) => {
    const { cookies } = await given.ask<{ cookies: { name: string; value: string }[] }>("signedIn", {
      email: DANA,
      name: "Dana Kim",
    });
    // Dana has looked at her link, and there it is.
    await phone.page.request.get("/v1/shop/me/invite", {
      headers: { cookie: cookies.map((c) => `${c.name}=${c.value}`).join("; ") },
    });
    await phone.open("/hi/dana");
    await expect(phone.text("From Dana")).toBeVisible();
    await expect(phone.text("Your first bag comes with 150 points.")).toBeVisible();
    await phone.see("1.4");
    await phone.press("Get started");
    await expect(phone.text("Which roasters are close to you?")).toBeVisible();
  });
});
