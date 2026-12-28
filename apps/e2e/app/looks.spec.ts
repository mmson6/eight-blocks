import { expect, test } from "../src/app";

// At night, and in the largest letters that the settings of a phone offer to everybody (App, group 11). One page of each kind: what they
// are made of is the same on all others.

const GUJI = "blue-door/ethiopia-guji-hambela";
const LOOKS = [
  { name: "at night", look: "dark", text: 1 },
  { name: "in large letters", look: "light", text: 1.6 },
] as const;

for (const { name, look, text } of LOOKS)
  test.describe(name, () => {
    test.use({ look, text });
    test("everything that is for sale", async ({ phone }) => {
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

    test("everything that belongs to somebody", async ({ phone, given }) => {
      test.slow();
      await phone.signIn();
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
