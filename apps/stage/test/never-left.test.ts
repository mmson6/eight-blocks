import {
  atCounter,
  chooseAfterStop,
  getFriendPickup,
  getOrder,
  handOver,
  keepPhone,
  listOrders,
  listShopOrders,
  lookAtCode,
  makeFriendLink,
  reportProblem,
  sayHere,
  sendTaps,
  undoHandOver,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// An order can be over although nobody had its bag: another one goes out instead. Nobody reads "picked up" then, and nobody hands over the first one.

const GUJI = "blue-door/ethiopia-guji-hambela";
const params = { shop: "blue-door" };
const IPHONE = { token: "the-address-of-the-iphone-of-dana", liveToken: "the-address-that-begins-a-card" };

describe.skipIf(!adminUrl)("a bag that never left the shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const ready = async () => {
    const dana = await stage.customer();
    await dana.browser.call(keepPhone, { body: { platform: "ios", ...IPHONE } });
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    await stage.given.until({ number, status: "ready" });
    return { ...dana, number, at: { params: { number } } };
  };

  it("reads nowhere as picked up, and stays there", async () => {
    const dana = await ready();
    const jamie = await stage.team("jamie");
    const before = await dana.browser.call(getOrder, dana.at);
    const code = before.pickup?.code ?? "";
    const { url } = await dana.browser.call(makeFriendLink, { ...dana.at, body: {} });
    const token = url.split("/").at(-1) ?? "";
    const friend = async () =>
      (await (await stage.browser()).call(getFriendPickup, { params: { token } })).state;
    expect(await friend()).toBe("ready");

    const { stopId } = await stage.given.stopBatch({
      shop: params.shop,
      coffee: "ethiopia-guji-hambela",
      roastedOn: before.roastedOn ?? "",
      kind: "quality",
      message: "It came out too dark. Sorry!",
    });
    expect(await friend()).toBe("stays");
    await dana.browser.call(chooseAfterStop, {
      params: { number: dana.number, id: stopId },
      body: { option: "new_bag" },
    });
    expect(await dana.browser.call(getOrder, dana.at)).toMatchObject({
      state: { is: "never_had_it", because: "never_left" },
      gotItAt: null,
      wallet: null,
    });
    const { now, earlier } = await dana.browser.call(listOrders, { query: {} });
    expect(earlier).toMatchObject([{ number: dana.number, state: { is: "never_had_it" } }]);
    expect(now).toMatchObject([{ isNewBag: true, state: { is: "in_a_roast" } }]);
    expect(await friend()).toBe("over");

    // The new bag has the same code. So the picture of the first one is good for it, too.
    for (const body of [{ code }, { code, number: dana.number }])
      expect((await jamie.call(lookAtCode, { params, body })).found).toMatchObject([
        { state: "waits", number: `${dana.number}-B` },
        { state: "replaced", number: dana.number, at: null },
      ]);
    const of = { params: { ...params, number: dana.number } };
    for (const { status } of [
      await jamie.ask(handOver, { ...of, body: { proof: "code", code } }),
      await jamie.ask(undoHandOver, of),
      await jamie.ask(atCounter, { ...of, body: { what: "still_here", because: "forgot" } }),
      await dana.browser.ask(sayHere, { ...dana.at, body: { what: "counter" } }),
      await dana.browser.ask(reportProblem, { ...dana.at, body: { kind: "given_to_someone_else" } }),
    ])
      expect(status).toBe(409);
    const line = async () =>
      (await jamie.call(listShopOrders, { params, query: { show: "done" } })).orders.find(
        (o) => o.number === dana.number,
      );
    expect(await line()).toMatchObject({ state: { is: "never_had_it" }, handed: null });

    // A tablet without a signal had given it away before she chose. Then she has both, and everybody reads it.
    const tap = {
      id: crypto.randomUUID(),
      ago: 300,
      what: "hand_over" as const,
      numbers: [dana.number],
      proof: "name" as const,
      code: null,
      idSeen: false,
    };
    const { taps } = await jamie.call(sendTaps, { params, body: { taps: [tap] } });
    expect(taps).toMatchObject([{ state: "done", code: null }]);
    expect(await line()).toMatchObject({ state: { is: "with_them" }, handed: { by: "Jamie" } });
    expect((await dana.browser.call(getOrder, dana.at)).gotItAt).not.toBeNull();
  });
});
