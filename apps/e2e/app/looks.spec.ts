import { expect, test } from "../src/app";
import { only } from "../src/lists";
import { DANA, type Given } from "../src/test";

// At night, in the largest letters that the settings of a phone offer to everybody (App, group 11), and on the smallest phone with the
// longest names. One page of each kind: what they are made of is the same on all others.

const GUJI = "blue-door/ethiopia-guji-hambela";
const LONG = "Maria-Fernanda Konstantinopoulos-Wolfeschlegel";
const LOOKS = [
  { name: "at night", use: { look: "dark" } },
  { name: "in large letters", use: { text: 1.6 } },
  { name: "on a small phone, with long names", use: { viewport: { width: 360, height: 640 } }, isLong: true },
] as const;

/** Names of real coffees and real companies are like this. */
async function makeLong(given: Given): Promise<void> {
  for (const [table, slug, name] of [
    ["product", "ethiopia-guji-hambela", "Colombia Finca El Paraíso Double Anaerobic Thermal Shock Lychee"],
    ["roastery", "blue-door", "The Northwestern Avenue Coffee Roasting Company"],
  ])
    await given.ask("change", { table, where: { slug }, set: { name } });
}

for (const { name, use, ...more } of LOOKS)
  test.describe(name, () => {
    const isLong = "isLong" in more;
    test.use(use);
    test.beforeEach(async ({ given }) => {
      if (isLong) await makeLong(given);
    });
    test("everything that is for sale", {
      annotation: only("pages for sale at night, in large letters and on a small phone"),
    }, async ({ phone }) => {
      test.slow();
      for (const address of [
        "/",
        "/shop",
        "/coffees",
        `/coffee/${GUJI}`,
        "/options?shop=blue-door&coffee=ethiopia-guji-hambela",
        "/roasters",
        "/map",
        "/roaster/blue-door",
        "/about/blue-door",
        "/schedule/blue-door",
        "/directions?shop=blue-door",
        "/area",
        phone.by("/search", "/find"),
        "/brew",
        "/brewing/pour_over",
        "/signin",
        "/signin/email",
        "/help",
        "/legal/terms",
      ])
        await phone.look(address);
      await phone.open(`/coffee/${GUJI}`);
      await phone.press(/^Add, /);
      await expect(phone.text("Added to your bag")).toBeVisible();
      for (const address of ["/bag-line?at=0", "/checkout", "/new-address", "/bag"])
        await phone.look(address);
      await phone.press(/^Pick up from/);
      await expect(phone.text("Ship home")).toBeVisible();
      await phone.isSound();
    });

    test("everything that belongs to somebody", {
      annotation: only("pages of a customer at night, in large letters and on a small phone"),
    }, async ({ phone, given }) => {
      test.slow();
      await phone.signIn({ email: DANA, name: isLong ? LONG : "Dana Kim" });
      const old = await given.order({ lines: [{ coffee: "blue-door/honduras-marcala" }] });
      await given.until(old.number, "handed_over");
      const { number } = await given.order({ lines: [{ coffee: GUJI }] });
      for (const address of [`/order/${number}`, `/change/${number}`, `/cancel?number=${number}`])
        await phone.look(address);
      await given.until(number, "ready");
      await phone.tellTime();
      for (const address of [
        "/",
        "/orders",
        `/order/${number}`,
        `/counter/${number}`,
        `/code/${number}`,
        `/friend?number=${number}`,
        `/receipt/${number}`,
        `/talk/${number}`,
        `/problem/${number}`,
        `/problem/${old.number}`,
        "/shelf",
        "/tried",
        "/regulars",
        "/start-regular?shop=blue-door&coffee=ethiopia-guji-hambela",
        "/gift?shop=blue-door&coffee=ethiopia-guji-hambela",
        "/you",
        "/details",
        "/points",
        "/following",
        "/my-taste",
        "/invite",
        "/addresses",
        "/cards",
        "/notices",
        "/notice-settings",
        "/settings",
        "/look",
        "/brew-settings",
        "/sign-in-ways",
        "/privacy-settings",
        "/leave",
      ])
        await phone.look(address);
    });
  });
