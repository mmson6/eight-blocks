import {
  atCounter,
  chooseAfterStop,
  getApplePass,
  getFriendPickup,
  getLockScreen,
  getOrder,
  getReport,
  handOver,
  keepLiveCard,
  keepPhone,
  type LiveCard,
  listOrders,
  listShopOrders,
  lookAtCode,
  makeFriendLink,
  reportProblem,
  sayHere,
  sendTaps,
  undoHandOver,
} from "@eightblocks/contracts";
import type { WalletCard } from "@eightblocks/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// An order can be over although nobody had its bag: another one goes out instead. Nobody reads "picked up" then, and nobody hands over the first
// one. And with two coffees of which one was stopped, somebody still comes for the other one.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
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

  const ready = async (coffees = [GUJI]) => {
    const dana = await stage.customer();
    await dana.browser.call(keepPhone, { body: { platform: "ios", ...IPHONE } });
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: coffees.map((coffee) => ({ coffee })),
    });
    await stage.given.until({ number, status: "ready" });
    return { ...dana, number, at: { params: { number } } };
  };
  const stopGuji = (kind: "quality" | "safety", roastedOn: string | null) =>
    stage.given.stopBatch({
      shop: params.shop,
      coffee: "ethiopia-guji-hambela",
      roastedOn: roastedOn ?? "",
      kind,
      message: kind === "quality" ? "It came out too dark. Sorry!" : "A piece of metal may be in it.",
    });
  const says = (file: string) =>
    (JSON.parse(Buffer.from(file, "base64").toString("utf8")) as { card: WalletCard }).card.when;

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

    const { stopId } = await stopGuji("quality", before.roastedOn);
    expect(await friend()).toBe("stays");
    await dana.browser.call(chooseAfterStop, {
      params: { number: dana.number, id: stopId },
      body: { option: "new_bag" },
    });
    expect(await dana.browser.call(getOrder, dana.at)).toMatchObject({
      status: "fulfilled",
      isReplaced: true,
      gotItAt: null,
      wallet: null,
    });
    const { now, earlier } = await dana.browser.call(listOrders, { query: {} });
    expect(earlier).toMatchObject([{ number: dana.number, isReplaced: true, gotItAt: null }]);
    expect(now).toMatchObject([{ isNewBag: true, isReplaced: false }]);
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
    expect(await line()).toMatchObject({ status: "fulfilled", neverLeft: true, handed: null });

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
    expect(await line()).toMatchObject({ neverLeft: false, handed: { by: "Jamie" } });
    expect((await dana.browser.call(getOrder, dana.at)).gotItAt).not.toBeNull();
  });

  it("they still come for the other one of two coffees, on the lock screen and in the wallet", async () => {
    const dana = await ready([GUJI, RWANDA]);
    await stage.given.clock({ to: "2027-04-21T10:30:00-05:00" });
    /** The phone tells where its card is, and from then on changes go there. */
    const [first] = (await dana.browser.call(getLockScreen, {})).cards;
    const token = "the-address-of-the-first-card-there";
    await dana.browser.call(keepLiveCard, { body: { key: first?.key ?? "", phone: IPHONE.token, token } });
    await stage.settle();
    const card = () => stage.outside.notices.card<LiveCard>(token)?.now ?? null;
    const wallet = async () => says((await dana.browser.call(getApplePass, dana.at)).file);
    expect(first?.now).toMatchObject({ title: "Ready at Blue Door", line: "2 bags" });
    expect((await wallet()).says).toBe("Ready");

    const { roastedOn } = await dana.browser.call(getOrder, dana.at);
    await stopGuji("quality", roastedOn);
    await stage.given.clock({ minutes: 1 });
    expect(card()).toMatchObject({ title: "Ready at Blue Door", line: null });
    expect((await wallet()).says).toBe("Ready");
    expect(await dana.browser.call(getOrder, dana.at)).toMatchObject({ wallet: { apple: true } });

    await stage.given.stopBatch({
      shop: params.shop,
      coffee: "rwanda-nyamasheke",
      roastedOn: roastedOn ?? "",
      kind: "safety",
      message: "A piece of metal may be in it.",
    });
    await stage.given.clock({ minutes: 1 });
    expect(card()).toBeNull();
    expect(await dana.browser.call(getOrder, dana.at)).toMatchObject({ wallet: null });
    // The shop may have forgotten to press "Hand over", and then she has it at home.
    const mail = (await stage.given.mails({ to: dana.email })).find((m) => m.template === "do_not_drink");
    expect(mail?.text).toContain("It stays in the shop");
    expect(mail?.text).toContain("If you have it already, please do not drink it.");
  });

  it("they did not like it, and the shop had forgotten to press: they have it, and nobody promises another one", async () => {
    const dana = await ready();
    const { reportId } = await dana.browser.call(reportProblem, {
      ...dana.at,
      body: { kind: "not_my_taste", answers: { off: "too_sour", tip: "tried" } },
    });
    expect(
      await dana.browser.call(getReport, { params: { number: dana.number, id: reportId } }),
    ).toMatchObject({ status: "approved" });
    expect(await dana.browser.call(getOrder, dana.at)).toMatchObject({
      status: "fulfilled",
      isReplaced: false,
      newBags: [],
    });
  });
});
