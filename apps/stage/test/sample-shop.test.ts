import {
  deleteAccount,
  getOrder,
  getRoast,
  getToday,
  getWork,
  handOver,
  listBoxes,
  listOrders,
  lookAtCode,
  pauseShop,
  printLabels,
  sendTaps,
  setCoffeeState,
  whoAmI,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The made-up shop for the people at Apple and Google who try our apps (docs/decisions/0041, docs/STORES.md), over HTTP and on a real database.

const CODE = "271828";
const APPLE = "apple-review@eightblocks.market";
const GOOGLE = "google-review@eightblocks.market";
const params = { shop: "sample-street-coffee" };
const FROM_THE_APP = {
  "user-agent": "EightBlocks/1.0",
  "x-app": "roaster-ios 1.0.0",
  origin: "http://localhost:3000",
};

describe.skipIf(!adminUrl)("the shop for trying", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage({ APP_REVIEW_CODE: CODE });
    await stage.app.sampleShop.keep();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  /** As somebody does it on a phone: the address, and then the code that stands in the form of Apple. */
  async function signIn(
    email: string,
    code = CODE,
  ): Promise<{ readonly status: number; readonly b: Browser }> {
    const b = stage.browser().with(FROM_THE_APP);
    await b.raw({
      method: "POST",
      url: "/v1/auth/email-otp/send-verification-otp",
      body: { email, type: "sign-in" },
    });
    const { statusCode } = await b.raw({
      method: "POST",
      url: "/v1/auth/sign-in/email-otp",
      body: { email, otp: code },
    });
    return { status: statusCode, b };
  }

  it("lets them in with a code that stays the same, and nobody else", async () => {
    const { status, b } = await signIn(APPLE);
    expect(status).toBe(200);
    expect((await b.call(whoAmI, {})).me).toMatchObject({ email: APPLE, name: "Alex Reviewer" });
    expect(await b.call(getWork, { params })).toMatchObject({ role: "owner", state: { is: "open" } });
    // The same code tomorrow, on another phone.
    await stage.given.clock({ days: 1 });
    expect((await signIn(APPLE)).status).toBe(200);
    expect((await signIn(APPLE, "111111")).status).toBeGreaterThan(399);
    expect((await signIn("dana@example.com")).status).toBeGreaterThan(399);
    await stage.settle();
    // Their inbox does not exist, so nothing goes there.
    expect(await stage.mailsTo(APPLE)).toEqual([]);
    expect((await stage.given.mails({ to: "dana@example.com" })).map((m) => m.template)).toEqual([
      "sign_in_code",
    ]);
  });

  it("has a whole day in it: bags on the shelf, a box, and a roast", async () => {
    const { b } = await signIn(GOOGLE);
    const day = await b.call(getToday, { params });
    const { today } = await b.call(getWork, { params });
    expect(day.pickups.map((o) => o.name).sort()).toEqual(["Alex R.", "Dana K.", "Marcus W.", "Robin R."]);
    expect(day.toShip.map((o) => o.name)).toEqual(["Grace H."]);
    expect(day.testOrder).toBeNull();
    const roast = await b.call(getRoast, { params: { ...params, on: today } });
    expect(roast.state.is).toBe("closed");
    expect(roast.coffees.map((c) => [c.name, c.bags]).sort()).toEqual([
      ["Ethiopia Guji", 2],
      ["Honduras Marcala", 1],
      ["House Espresso", 3],
    ]);
    expect(roast.bagsToPack).toHaveLength(6);

    // Their own order stands in the app for customers, too, and its code opens it at the counter.
    const mine = (await b.call(listOrders, { query: {} })).now;
    expect(mine).toMatchObject([{ state: { is: "ready" }, isTest: false }]);
    const number = mine[0]?.number ?? "";
    const { pickup } = await b.call(getOrder, { params: { number } });
    const { found } = await b.call(lookAtCode, { params, body: { code: pickup?.code ?? "" } });
    expect(found.map((f) => f.number)).toEqual([number]);
    await b.call(handOver, { params: { ...params, number }, body: { proof: "code", code: pickup?.code } });
    expect((await b.call(getOrder, { params: { number } })).state.is).toBe("with_them");

    // The roast goes through its whole day.
    const products = roast.coffees.map((c) => c.id);
    const tap = {
      id: "0c9f7f0e-3f2a-4c56-9d0c-000000000095",
      ago: 0,
      what: "roasted" as const,
      roast: roast.id,
      products,
      on: today,
    };
    expect((await b.call(sendTaps, { params, body: { taps: [tap] } })).taps[0]?.state).toBe("done");

    // A box gets a label with "Test" on it. Nobody pays for it, and the company for postage never hears of it.
    const [box] = (await b.call(listBoxes, { params })).boxes;
    expect(box).toMatchObject({ name: "Grace H.", cents: 0, isTest: true, state: { is: "to_print" } });
    await b.call(printLabels, { params, body: { boxes: [{ number: box?.number ?? "" }] } });
    await stage.settle();
    const [printed] = (await b.call(listBoxes, { params })).boxes;
    expect(printed).toMatchObject({ state: { is: "printed", url: "http://localhost:3000/test-label.png" } });
    expect(stage.outside.labels.bought).toEqual([]);

    // No money has moved, and no letter has left.
    expect(await stage.books(number)).toEqual({});
    expect(stage.outside.mailbox.sent.filter((m) => m.to.endsWith(".invalid"))).toEqual([]);
  });

  it("is as it was after midnight, whatever somebody has tried", async () => {
    const { b } = await signIn(APPLE);
    const { pickups } = await b.call(getToday, { params });
    const { today } = await b.call(getWork, { params });
    const roast = await b.call(getRoast, { params: { ...params, on: today } });
    await b.call(setCoffeeState, {
      params: { ...params, id: roast.coffees[0]?.id ?? "" },
      body: { state: "sold_out" },
    });
    await b.call(pauseShop, { params, body: { until: null } });
    expect((await b.call(getWork, { params })).state.is).toBe("paused");
    await stage.app.sampleShop.keep();
    expect((await b.call(getWork, { params })).state.is).toBe("paused");

    await stage.given.clock({ days: 1 });
    await stage.app.sampleShop.keep();
    const again = await b.call(getToday, { params });
    expect((await b.call(getWork, { params })).state.is).toBe("open");
    expect((await b.call(getWork, { params })).today > today).toBe(true);
    expect(again.pickups).toHaveLength(4);
    expect(again.pickups.map((o) => o.number)).not.toContain(pickups[0]?.number);
    expect(again.roast).toMatchObject({ state: { is: "closed" }, bags: 6 });
  });

  it("lets them delete the account, and in again", async () => {
    const { b } = await signIn(APPLE);
    expect((await b.ask(deleteAccount, { body: { because: null } })).status).toBeLessThan(300);
    const back = await signIn(APPLE);
    expect(back.status).toBe(200);
    expect(await back.b.call(getWork, { params })).toMatchObject({ role: "owner" });
  });

  it("is in no list and in no number of ours", async () => {
    const stranger = stage.browser();
    for (const url of ["/v1/shop/sample-city", "/v1/shop/sample-city/roasters/sample-street-coffee"])
      expect((await stranger.raw({ method: "GET", url })).statusCode).toBe(404);
    const { rows } = await stage.world.db.executeQuery<{ n: number }>({
      sql: "select count(*)::int as n from orders where is_sample and not is_test",
      parameters: [],
      query: {} as never,
      queryId: {} as never,
    });
    expect(rows[0]?.n).toBe(0);
  });
});

describe.skipIf(!adminUrl)("without a code", () => {
  it("there is no such shop, and no such address", async () => {
    const stage = await startStage();
    await stage.app.sampleShop.keep();
    const made = await stage.world.db
      .selectFrom("roastery")
      .select("id")
      .where("slug", "=", params.shop)
      .execute();
    expect(made).toEqual([]);
    expect(stage.app.sampleShop.isReviewer(APPLE)).toBe(false);
    await stage.close();
  });
});
