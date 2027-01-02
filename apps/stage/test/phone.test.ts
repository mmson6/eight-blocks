import {
  getAccount,
  getCoffee,
  listBoxes,
  listMistakes,
  lookAtBag,
  setOldestApp,
  setShopHabits,
  startCheckout,
  tellMistake,
  tickPacked,
  whoAmI,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// What is different when the caller is our app on a phone.

describe.skipIf(!adminUrl)("our app", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(() => stage.close());

  const phone = (version: string) =>
    stage
      .browser()
      .with({ "x-app": `iphone ${version}`, "user-agent": `EightBlocks/${version} (iPhone; iOS 19.2)` });

  it("still looks around when it is too old, and is asked to update before it orders", async () => {
    const mike = await stage.us();
    await mike.call(setOldestApp, { body: { version: "1.4" } });
    const old = phone("1.3.9");
    const params = { shop: "blue-door", coffee: "ethiopia-guji-hambela" };
    const coffee = await old.call(getCoffee, { params, query: {} });
    const variantId = coffee.sizes[0]?.variantId ?? "";
    const line = { variantId, grind: "whole_bean" as const, quantity: 1, from: "roast" as const, saw: null };
    const shops = [{ roasteryId: coffee.shop.id, get: "pickup" as const }];
    const bag = await old.call(lookAtBag, { body: { lines: [line], shops, usePoints: false } });
    expect(bag.totalCents).toBeGreaterThan(0);
    const order = {
      lines: [line],
      shops,
      name: "Dana Kim",
      email: "dana@example.com",
      address: null,
      usePoints: false,
    };
    const no = await old.ask(startCheckout, { body: order });
    expect([no.status, no.code]).toEqual([426, "update_needed"]);
    expect((await phone("1.4").ask(startCheckout, { body: order })).status).toBe(200);
    // The website has no version, and what nobody can read is no version.
    expect((await stage.browser().ask(startCheckout, { body: order })).status).toBe(200);
  });

  it("an old app for roasteries still packs, and asks for the new one before it changes anything else", async () => {
    const params = { shop: "blue-door" };
    const jamie = (await stage.team("jamie")).with({ "x-app": "roaster-ios 1.0.0" });
    await (await stage.us()).call(setOldestApp, { body: { version: "1.2", app: "roaster" } });
    expect((await jamie.ask(listBoxes, { params })).status).toBe(200);
    expect((await jamie.ask(setShopHabits, { params, body: { mailComesAt: 800 } })).code).toBe(
      "update_needed",
    );
    const bags = [{ item: "0c9f7f0e-3f2a-4c56-9d0c-0d5f0f3b7a11", bag: 1 }];
    expect((await jamie.ask(tickPacked, { params, body: { bags, packed: true } })).status).toBe(200);
    // The app for customers has a number of its own.
    const newer = (await stage.team("jamie")).with({ "x-app": "roaster-android 1.2.0" });
    expect((await newer.ask(setShopHabits, { params, body: { mailComesAt: 800 } })).status).toBe(200);
  });

  it("signs in with a code, without a page that asks for it", async () => {
    const dana = phone("1.0.0");
    const auth = (path: string, body: unknown) =>
      dana.raw({ method: "POST", url: `/v1/auth${path}`, body }).then((r) => r.statusCode);
    expect(
      await auth("/email-otp/send-verification-otp", { email: "dana@example.com", type: "sign-in" }),
    ).toBe(200);
    const [mail] = await stage.given.mails({ to: "dana@example.com" });
    const otp = /\d{3} \d{3}/.exec(mail?.subject ?? "")?.[0]?.replace(" ", "") ?? "";
    expect(await auth("/sign-in/email-otp", { email: "dana@example.com", otp })).toBe(200);
    expect((await dana.call(whoAmI, {})).me?.email).toBe("dana@example.com");
    const { here } = await dana.call(getAccount, {});
    expect(here).toBe("Our app 1.0 on iPhone");
    expect(await auth("/sign-out", {})).toBe(200);
    expect((await dana.call(whoAmI, {})).me).toBeNull();
  });

  it("only the app may leave out where it comes from", async () => {
    const dana = await stage.customer();
    const out = (headers: Record<string, string>) =>
      dana.browser.with(headers).raw({ method: "POST", url: "/v1/auth/sign-out", body: {} });
    expect((await out({})).statusCode).toBe(403);
    expect((await out({ origin: "https://evil.example", "x-app": "iphone 1.0.0" })).statusCode).toBe(403);
    expect((await out({ "x-app": "iphone 1.0.0" })).statusCode).toBe(200);
  });

  it("tells us what stopped in it, and we hear of it when it happens on three phones", async () => {
    const broken = { side: "app" as const, place: "/shop/[shop]/[coffee]", said: "TypeError: x is null" };
    const titles = async () => (await stage.given.alarms()).map((a) => a.title);
    for (const times of [1, 2, 3]) {
      await phone("1.0.0").call(tellMistake, { body: broken });
      await stage.given.clock({ minutes: 6 });
      expect((await titles()).includes("Something of ours broke")).toBe(times === 3);
    }
    const { mistakes } = await (await stage.us()).call(listMistakes, {});
    expect(mistakes).toEqual([
      expect.objectContaining({ ...broken, times: 3, device: "Our app 1.0 on iPhone", trace: null }),
    ]);
  });
});
