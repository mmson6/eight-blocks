import {
  answerChoice,
  chooseAfterStop,
  getOrder,
  getToday,
  home,
  keepPhone,
  listOrders,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Between the shop and the door a box can be late, lost, sent back, or stopped when it is with the mail already. Each time all pages and letters say
// the same, nobody is asked twice, and no shop pays for something that the mail did. We had promised Friday, April 23, or Saturday.

const GUJI = "blue-door/ethiopia-guji-hambela";
const shop = "blue-door";
const PHONE = "the-address-of-the-iphone-of-dana";

describe.skipIf(!adminUrl)("a box on its way", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const ships = async (status: "label" | "shipped") => {
    const dana = await stage.customer();
    await dana.browser.call(keepPhone, { body: { platform: "ios", token: PHONE } });
    const { number } = await stage.given.order({
      email: dana.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
      ship: [shop],
    });
    await stage.given.until({ number, status });
    const at = { params: { number } };
    const letters = async (template: string) =>
      (await stage.given.mails({ to: dana.email })).filter((m) => m.template === template).reverse();
    return {
      ...dana,
      number,
      at,
      letters,
      order: () => dana.browser.call(getOrder, at),
      list: () => dana.browser.call(listOrders, { query: {} }),
      live: async () => (await dana.browser.call(home, { query: {} })).live,
      says: (option: "wait" | "new_bag" | "refund" | "pick_up") =>
        dana.browser.call(answerChoice, { ...at, body: { option } as never }),
    };
  };
  type Dana = Awaited<ReturnType<typeof ships>>;
  /** Every day with its hours, as the jobs see them. */
  const until = async (from: number, day: number) => {
    for (let d = from; d <= day; d++)
      for (const hour of ["08:04", "10:10", "21:02"])
        await stage.given.clock({ to: `2027-04-${String(d).padStart(2, "0")}T${hour}:00-05:00` });
  };
  const box = (
    d: Dana,
    what: "scanned" | "delivered" | "returning" | "returned" | "late",
    more: object = {},
  ) => stage.given.box({ number: d.number, what, ...more });
  const stop = async (d: Dana, kind: "quality" | "safety") =>
    (
      await stage.given.stopBatch({
        shop,
        coffee: "ethiopia-guji-hambela",
        roastedOn: (await d.order()).roastedOn ?? "",
        kind,
        message: kind === "safety" ? "A piece of metal may be in it." : "It came out too dark. Sorry!",
      })
    ).stopId;
  const newBag = (d: Dana, id: string) =>
    d.browser.call(chooseAfterStop, { params: { number: d.number, id }, body: { option: "new_bag" } });
  const toTheShop = async (template: string) =>
    (await stage.given.mails({})).filter(
      (m) => m.to.endsWith("bluedoorroasters.example") && m.template === template,
    );

  it("USPS says nothing for days: they are asked, and with another bag nobody waits for it anymore", async () => {
    const dana = await ships("shipped");
    await until(22, 25);
    expect((await dana.list()).now).toMatchObject([
      { number: dana.number, status: "shipped", box: { status: "in_transit", expectedOn: null } },
    ]);
    expect(await dana.live()).toMatchObject({ state: "on_the_way", today: "2027-04-25" });

    await until(26, 27);
    expect((await dana.letters("box_late")).map((m) => m.subject)).toEqual([
      "Your Ethiopia Guji Hambela is three days late",
    ]);
    await dana.says("new_bag");
    await stage.settle();
    expect(await dana.order()).toMatchObject({ status: "shipped", isReplaced: true, choice: null });
    const { now, earlier } = await dana.list();
    expect(now.map((o) => o.number)).toEqual([`${dana.number}-B`]);
    expect(earlier).toMatchObject([{ number: dana.number, isReplaced: true }]);
    expect(await dana.live()).toMatchObject({ number: `${dana.number}-B` });
    // They would have got a third bag, or their money on top.
    await until(28, 30);
    await stage.given.clock({ to: "2027-05-04T10:10:00-05:00" });
    expect(await dana.letters("box_late")).toHaveLength(1);
    expect((await dana.order()).choice).toBeNull();
    // It turns up after all, and it is theirs.
    await box(dana, "delivered", { note: "Left at the front door" });
    expect(await dana.order()).toMatchObject({ status: "fulfilled", isReplaced: false });
  });

  it("whoever waits is asked once more, with the days as they are then", async () => {
    const dana = await ships("shipped");
    await until(22, 27);
    await dana.says("wait");
    await until(28, 30);
    await stage.given.clock({ to: "2027-05-03T09:00:00-05:00" });
    expect((await dana.letters("box_late")).map((m) => m.subject)).toEqual([
      "Your Ethiopia Guji Hambela is three days late",
      "Your Ethiopia Guji Hambela is nine days late",
    ]);
  });

  it("the mail brings it back: the shop is not late with it, whatever they choose and however long they take", async () => {
    const dana = await ships("shipped");
    await box(dana, "returning", { note: "Address not found" });
    await stage.given.clock({ to: "2027-04-23T10:10:00-05:00" });
    await box(dana, "returned", { postalCode: "60647", note: "Back at the shop" });
    // It stands in the shop, and nobody knows yet where it goes.
    expect(await dana.order()).toMatchObject({
      status: "roasted",
      late: "on_time",
      shippedAt: null,
      choice: { kind: "returned" },
    });
    await until(24, 25);
    expect(await toTheShop("did_you_roast")).toEqual([]);
    // Two days without an answer: it waits there. The hour of its roast is long over, and the shop has a new one.
    const waits = await dana.order();
    expect(waits).toMatchObject({ get: "pickup", choice: null, newTime: null, late: "on_time" });
    expect(Date.parse(waits.pickupFrom ?? "")).toBeGreaterThan(Date.parse("2027-04-25T00:00:00-05:00"));
    await stage.given.until({ number: dana.number, status: "ready" });
    expect(await dana.letters("ready")).toHaveLength(1);
    expect(await dana.letters("not_ready")).toEqual([]);
  });

  it("they said “I pick it up” while it was on its way back", async () => {
    const dana = await ships("shipped");
    await box(dana, "returning", { note: "Address not found" });
    await dana.says("pick_up");
    expect((await dana.list()).now).toMatchObject([{ box: { status: "returning" }, asks: false }]);
    await stage.given.clock({ to: "2027-04-22T17:00:00-05:00" });
    await box(dana, "returned", { postalCode: "60647", note: "Back at the shop" });
    // Blue Door is closed by then. It opens at 8:00 am, and has an hour to put it on the shelf.
    expect(await dana.order()).toMatchObject({
      status: "roasted",
      get: "pickup",
      late: "on_time",
      pickupFrom: "2027-04-23T14:00:00.000Z",
    });
  });

  it("nobody asks where a box goes for which they have another bag", async () => {
    const dana = await ships("shipped");
    await until(22, 27);
    await dana.says("new_bag");
    await box(dana, "returning", { note: "Address not found" });
    expect(await dana.letters("box_back")).toEqual([]);
    await box(dana, "returned", { postalCode: "60647", note: "Back at the shop" });
    expect(await dana.order()).toMatchObject({ status: "fulfilled", isReplaced: true, choice: null });
    const jamie = await stage.team("jamie");
    // It stands in the shop again, and belongs to nobody.
    const { offShelf } = await jamie.call(getToday, { params: { shop } });
    expect(offShelf.map((b) => b.number)).toContain(dana.number);
  });

  it("its roast is stopped when the mail has it already, and nobody takes it for the good one", async () => {
    for (const [kind, template] of [
      ["safety", "Please do not drink your Ethiopia Guji Hambela"],
      ["quality", "The first box comes all the same"],
    ] as const) {
      const dana = await ships("label");
      await stage.given.clock({ minutes: 5 });
      const stopId = await stop(dana, kind);
      // They read that it stays in the shop, and choose another one.
      await newBag(dana, stopId);
      await stage.settle();
      expect(await dana.order()).toMatchObject({ status: "fulfilled", isReplaced: true, shippedAt: null });
      expect((await dana.list()).earlier[0]?.doNotDrink).toBe(false);
      // The mail had collected it before.
      await stage.given.clock({ minutes: 60 });
      await box(dana, "scanned", { note: "Left Chicago" });
      expect((await dana.letters("left_all_the_same")).map((m) => m.subject)).toEqual([template]);
      expect((await dana.order()).shippedAt).not.toBeNull();
      expect((await dana.list()).earlier[0]?.doNotDrink).toBe(kind === "safety");
      await box(dana, "delivered", { note: "Left at the front door" });
      // Now it stands at their door. For one that is only not right the first letter was enough.
      expect((await dana.letters("delivered")).map((m) => m.subject)).toEqual(
        kind === "safety" ? [template] : [],
      );
      expect(await dana.letters("shipped")).toEqual([]);
      await stage.given.clock({ days: 7 });
    }
  });

  it("no letter invites them to drink what nobody should drink", async () => {
    const dana = await ships("shipped");
    await stage.given.clock({ minutes: 5 });
    await stop(dana, "safety");
    expect((await dana.list()).now).toMatchObject([{ doNotDrink: true, asks: true }]);
    await until(22, 23);
    await box(dana, "delivered", { note: "Left at the front door" });
    await stage.given.clock({ to: "2027-04-24T09:00:00-05:00" });
    const [mail] = await dana.letters("delivered");
    expect(mail?.subject).toBe("Please do not drink your Ethiopia Guji Hambela");
    expect(mail?.text).toContain("Close it and throw it away.");
    expect(mail?.text).not.toContain("It tastes best");
    expect(stage.outside.notices.shown.map((n) => n.title)).not.toContain("Delivered");
  });
});
