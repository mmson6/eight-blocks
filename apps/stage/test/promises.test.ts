import {
  addDaysOff,
  askLater,
  getCoffee,
  getOrder,
  getRoast,
  getShopProblem,
  getToday,
  keepPhone,
  keepTeamPhone,
  listOtherDays,
  listShopNotes,
  lookAtOtherDay,
  markRoasted,
  moveRoast,
  removeOtherDay,
  reportProblem,
  roastEarly,
  savePlace,
  sayNewTime,
  setOtherDay,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// What a shop says when nobody has pressed the button, other hours on one day, and a roast that is a day early (roasters 2.4, 2.12, 4.11,
// 8.16), over HTTP and on a real database. Today is Thursday, April 15, 2027. Blue Door roasts on Tuesdays, and its bags are ready on
// Wednesdays from 10:00 am. It is open from 8:00 am until 3:00 pm.

const shop = "blue-door";
const params = { shop };
const GUJI = "blue-door/ethiopia-guji-hambela";
const DANAS = "the-address-of-the-phone-of-dana";

describe.skipIf(!adminUrl)("promises of a shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  /** Without the plan for the next roast, which stays there until it is roasted. */
  const on = (token: string) =>
    stage.outside.notices
      .on(token)
      .filter((n) => n.kind !== "next_roast")
      .map((n) => n.title);
  const phoneOf = async (b: Browser, token: string) =>
    b.call(keepTeamPhone, { body: { platform: "ios", token, timeZone: "America/Chicago" } });
  const at = (to: string) => stage.given.clock({ to });
  const dana = async () => {
    const c = await stage.customer();
    await c.browser.call(keepPhone, { body: { platform: "ios", token: DANAS } });
    const { number } = await stage.given.order({
      email: c.email,
      name: "Dana Kim",
      lines: [{ coffee: GUJI }],
    });
    return { ...c, number, params: { number } };
  };

  it("'Later tonight' asks again at nine, and whoever says it twice is asked at nine from then on", async () => {
    await dana();
    const ana = await stage.team("ana");
    await phoneOf(ana, "phone-of-ana");
    await at("2027-04-20T18:01:00-05:00");
    expect(on("phone-of-ana")).toEqual(["Did you roast today?"]);
    expect(await ana.call(askLater, { params, body: { roastOn: "2027-04-20" } })).toEqual({
      askAt: "2027-04-21T02:00:00.000Z",
    });
    await stage.given.clock({ minutes: 1 });
    expect(on("phone-of-ana")).toEqual([]);
    const before = stage.outside.notices.sounds.length;
    await at("2027-04-20T21:01:00-05:00");
    expect(on("phone-of-ana")).toEqual(["Did you roast today?"]);
    // She has asked for it, so it makes a sound although it is night.
    expect(stage.outside.notices.sounds.length).toBe(before + 1);

    // The next Tuesday she says it once more. Then it is a habit.
    await dana();
    await at("2027-04-27T18:01:00-05:00");
    await ana.call(askLater, { params, body: { roastOn: "2027-04-27" } });
    expect(await stage.rows(sql`select roasts_late from roastery where slug = 'blue-door'`)).toEqual([
      { roasts_late: true },
    ]);
  });

  it.each([
    ["after midnight", "2027-04-21T00:20:00-05:00"],
    ["four days later", "2027-04-24T09:00:00-05:00"],
  ])("pressed %s: the day is asked, and that of the roast stands on the bags", async (_, moment) => {
    const { number } = await dana();
    const jamie = await stage.team("jamie");
    await at(moment);
    const plan = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    const done = { params: { shop, id: plan.id }, body: { products: null } };
    // Nobody guesses the day by which a bad batch finds its people.
    expect((await jamie.ask(markRoasted, done)).details).toEqual({ field: "on" });
    await jamie.call(markRoasted, { ...done, body: { products: null, on: "2027-04-20" } });
    expect(await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } })).toMatchObject({
      state: { is: "roasted" },
    });
    expect(
      await stage.rows(
        sql`select i.roasted_on::text as on from order_item i join orders o on o.id = i.order_id where o.number = ${number}`,
      ),
    ).toEqual([{ on: "2027-04-20" }]);
  });

  it("a tap that has waited says how long ago, and not longer than three days", async () => {
    await dana();
    const jamie = await stage.team("jamie");
    await at("2027-04-21T09:00:00-05:00");
    const plan = await jamie.call(getRoast, { params: { shop, on: "2027-04-20" } });
    const late = { products: null, ago: 80 * 3600 };
    expect((await jamie.ask(markRoasted, { params: { shop, id: plan.id }, body: late })).code).toBe(
      "too_late",
    );
    await jamie.call(markRoasted, {
      params: { shop, id: plan.id },
      body: { products: null, ago: 18 * 3600 },
    });
    expect(
      await stage.rows(
        sql`select distinct roasted_on::text as on from order_item where roasted_on > '2027-04-15'`,
      ),
    ).toEqual([{ on: "2027-04-20" }]);
  });

  it("a new time goes to everybody who waits, and nobody can take the money before it", async () => {
    const d = await dana();
    await stage.given.until({ number: d.number, status: "roasted" });
    const ana = await stage.team("ana");
    await phoneOf(ana, "phone-of-ana");
    await at("2027-04-21T10:20:00-05:00");
    expect(on("phone-of-ana")).toContain("One person waits for a bag");
    const say = (hour: string) =>
      ana.ask(sayNewTime, { params, body: { roastOn: "2027-04-20", numbers: null, at: hour } });
    // The door is closed at four, and nobody can come.
    expect((await say("2027-04-21T21:00:00.000Z")).body).toMatchObject({
      error: { details: { why: "closed" } },
    });
    expect((await say("2027-04-21T18:00:00.000Z")).body).toEqual({ orders: 1 });
    await stage.settle();
    expect(on(DANAS)).toContain("Ready at 1:00 pm, not at 10:00 am");
    expect((await stage.given.mails({ to: d.email }))[0]).toMatchObject({ template: "new_time" });
    expect(await d.browser.call(getOrder, { params: d.params })).toMatchObject({
      pickupFrom: "2027-04-21T18:00:00.000Z",
      choice: null,
    });
    expect((await ana.call(getToday, { params })).late).toEqual([]);
    // Not kept, either: now she chooses at once, and not on the next day.
    await at("2027-04-21T13:15:00-05:00");
    expect((await d.browser.call(getOrder, { params: d.params })).choice).toMatchObject({
      kind: "not_ready",
    });
  });

  it("a second hour that is not kept: then they choose, also if they had been asked before it", async () => {
    const d = await dana();
    await stage.given.until({ number: d.number, status: "roasted" });
    await at("2027-04-22T10:30:00-05:00");
    const order = () => d.browser.call(getOrder, { params: d.params });
    expect((await order()).choice).toMatchObject({ kind: "not_ready" });
    const ana = await stage.team("ana");
    await ana.call(sayNewTime, {
      params,
      body: { roastOn: null, numbers: [d.number], at: "2027-04-23T15:00:00.000Z" },
    });
    expect((await order()).choice).toBeNull();
    await at("2027-04-23T10:30:00-05:00");
    expect((await order()).choice).toMatchObject({ kind: "not_ready" });
  });

  it("a new hour, and then the roast moves: the hour goes with it", async () => {
    const d = await dana();
    await at("2027-04-21T10:20:00-05:00");
    const ana = await stage.team("ana");
    await ana.call(sayNewTime, {
      params,
      body: { roastOn: "2027-04-20", numbers: null, at: "2027-04-22T15:00:00.000Z" },
    });
    const { id } = await ana.call(getRoast, { params: { shop, on: "2027-04-20" } });
    await ana.call(moveRoast, {
      params: { shop, id },
      body: { on: "2027-04-27", reason: "repair", note: null },
    });
    const { roastOn, pickupFrom } = await d.browser.call(getOrder, { params: d.params });
    expect([roastOn, pickupFrom]).toEqual(["2027-04-27", "2027-04-28T15:00:00.000Z"]);
  });

  it("closes earlier today: everybody with a bag there hears it, and the owner, too", async () => {
    const d = await dana();
    await stage.given.until({ number: d.number, status: "ready" });
    await at("2027-04-21T11:50:00-05:00");
    const [ana, jamie] = [await stage.team("ana"), await stage.team("jamie")];
    await phoneOf(ana, "phone-of-ana");
    await phoneOf(jamie, "phone-of-jamie");
    const today = { shop, day: "2027-04-21" };
    expect(await jamie.call(lookAtOtherDay, { params: today })).toMatchObject({
      now: null,
      usual: [{ opens: 480, closes: 900 }],
      people: 1,
      lastDayFor: 0,
    });
    const early = { isClosed: false, opens: null, closes: 780, note: "The power is out. See you tomorrow!" };
    expect(await jamie.call(setOtherDay, { params: today, body: early })).toEqual({ people: 1 });
    await stage.settle();
    expect(on(DANAS)).toContain("Blue Door closes at 1:00 pm today");
    expect(on("phone-of-ana")).toContain("Jamie closes the shop at 1:00 pm today");
    expect(on("phone-of-jamie")).toEqual([]);
    const [mail] = await stage.given.mails({ to: d.email });
    expect(mail).toMatchObject({ template: "other_hours", subject: "Blue Door closes at 1:00 pm today" });
    expect(mail?.text).toContain("The power is out");
    const order = await d.browser.call(getOrder, { params: d.params });
    // An app that knows nothing of single days reads the right hours, too.
    expect(order.shop.hours.filter((h) => h.weekday === 3)).toMatchObject([{ opens: 480, closes: 780 }]);
    expect(await jamie.call(listOtherDays, { params })).toMatchObject([{ day: "2027-04-21", closes: 780 }]);

    await jamie.call(removeOtherDay, { params: today });
    await stage.settle();
    expect(on(DANAS)).toContain("Blue Door is open today after all");
    // Tomorrow is a matter of whoever leads the shop.
    const tomorrow = { shop, day: "2027-04-22" };
    expect((await jamie.ask(setOtherDay, { params: tomorrow, body: early })).code).toBe("not_yours");
    expect((await ana.ask(setOtherDay, { params: tomorrow, body: early })).status).toBe(200);
  });

  it("closed on somebody's last day: the bag waits longer", async () => {
    const d = await dana();
    await stage.given.until({ number: d.number, status: "ready" });
    const { holdUntil } = await d.browser.call(getOrder, { params: d.params });
    await at(`${holdUntil}T07:30:00-05:00`);
    const ana = await stage.team("ana");
    await ana.call(setOtherDay, {
      params: { shop, day: holdUntil ?? "" },
      body: { isClosed: true, opens: null, closes: null, note: null },
    });
    await stage.settle();
    expect(on(DANAS)).toContain("Blue Door is closed today");
    const after = await d.browser.call(getOrder, { params: d.params });
    expect(after.holdUntil && holdUntil && after.holdUntil > holdUntil).toBe(true);
    await at(`${holdUntil}T23:30:00-05:00`);
    expect((await d.browser.call(getOrder, { params: d.params })).state.is).toBe("ready");
  });

  it("closed on the day on which a roast would be ready: it is ready on the next one, and nobody is late", async () => {
    const d = await dana();
    const ana = await stage.team("ana");
    const wednesday = { shop, day: "2027-04-21" };
    const readyFrom = async () => (await d.browser.call(getOrder, { params: d.params })).pickupFrom;
    const opens = (o: { isClosed?: true; opens?: number; closes?: number }) =>
      ana.call(setOtherDay, {
        params: wednesday,
        body: { isClosed: false, opens: null, closes: null, note: null, ...o },
      });
    /** What somebody reads who has not bought it yet. */
    const forANewOne = async () => {
      const { roast } = await stage.browser().call(getCoffee, {
        params: { shop, coffee: "ethiopia-guji-hambela" },
        query: {},
      });
      return roast?.pickupFrom;
    };
    const [usual, thursday] = ["2027-04-21T15:00:00.000Z", "2027-04-22T15:00:00.000Z"];
    expect(await readyFrom()).toBe(usual);

    // The door opens at noon. So they stand on the shelf an hour later.
    await opens({ opens: 720 });
    expect(await readyFrom()).toBe("2027-04-21T18:00:00.000Z");
    await opens({ isClosed: true });
    await stage.settle();
    expect(await readyFrom()).toBe(thursday);
    expect(await forANewOne()).toBe(thursday);
    const [mail] = await stage.given.mails({ to: d.email });
    expect(mail).toMatchObject({
      template: "other_hours",
      subject: "Blue Door is closed on Wednesday, April 21",
    });
    expect(mail?.text).toContain("Your coffee is ready on Thursday, April 22, from 10:00 am.");
    expect(stage.outside.notices.on(DANAS).map((n) => n.body)).toContain(
      "Your Guji Hambela is ready Thu, Apr 22 from 10:00 am.",
    );

    // Open after all: everybody reads the hour that was planned.
    await ana.call(removeOtherDay, { params: wednesday });
    await stage.settle();
    expect(await readyFrom()).toBe(usual);
    expect(await forANewOne()).toBe(usual);
    expect((await stage.given.mails({ to: d.email }))[0]?.subject).toBe(
      "Blue Door is open on Wednesday, April 21 after all",
    );

    await opens({ isClosed: true });
    await stage.given.until({ number: d.number, status: "roasted" });
    // Nobody is there on Wednesday, and nobody asks them why it is not ready.
    await at("2027-04-21T10:10:00-05:00");
    await at("2027-04-22T08:04:00-05:00");
    expect(await d.browser.call(getOrder, { params: d.params })).toMatchObject({
      state: { is: "roasted" },
      pickupFrom: thursday,
    });
    const asked = (await stage.given.mails({})).filter((m) => m.template === "did_you_roast");
    expect(asked).toEqual([]);
    await at("2027-04-22T10:10:00-05:00");
    expect((await d.browser.call(getOrder, { params: d.params })).state).toMatchObject({
      is: "not_ready",
      isEarly: false,
    });
  });

  describe("nobody can come on the day on which they would", () => {
    const friday = "2027-04-23";
    const isOpen = (...days: number[]) => days.map((weekday) => ({ weekday, opens: 480, closes: 900 }));
    const fromNoon = (ana: Browser) => {
      const hours = [3, 4, 5, 6, 0].map((weekday) => ({ weekday, opens: 720, closes: 1080 }));
      return ana.call(savePlace, { params, body: { hours } });
    };
    const onlyFridays = (ana: Browser) => ana.call(savePlace, { params, body: { hours: isOpen(5, 6, 0) } });
    const daysOff = (ana: Browser) =>
      ana.call(addDaysOff, { params, body: { from: "2027-04-21", until: "2027-04-25", reason: null } });

    const closedToday = async (ana: Browser) => {
      await at("2027-04-21T10:15:00-05:00");
      await ana.call(setOtherDay, {
        params: { shop, day: "2027-04-21" },
        body: { isClosed: true, opens: null, closes: null, note: null },
      });
    };

    it.each<[string, (ana: Browser) => Promise<unknown>, string, string]>([
      ["days off after “All roasted”", daysOff, "2027-04-28T15:00:00.000Z", "new_time"],
      ["closed today, said after the hour", closedToday, "2027-04-22T15:00:00.000Z", "other_hours"],
      ["other days from now on", onlyFridays, `${friday}T15:00:00.000Z`, "new_time"],
      ["it opens at noon from now on", fromNoon, "2027-04-21T18:00:00.000Z", "new_time"],
    ])("%s: it is ready when the door is open again, and they read it", async (_, change, at, letter) => {
      const d = await dana();
      await stage.given.until({ number: d.number, status: "roasted" });
      await change(await stage.team("ana"));
      await stage.settle();
      const { pickupFrom } = await d.browser.call(getOrder, { params: d.params });
      expect(pickupFrom).toBe(at);
      const [mail] = await stage.given.mails({ to: d.email });
      expect(mail?.template).toBe(letter);
    });

    it("the usual hours again after the day that was planned first: the day that they read stays", async () => {
      const d = await dana();
      await stage.given.until({ number: d.number, status: "roasted" });
      const ana = await stage.team("ana");
      await onlyFridays(ana);
      await at("2027-04-22T18:00:00-05:00");
      await ana.call(savePlace, { params, body: { hours: isOpen(3, 4, 5, 6, 0) } });
      await stage.given.clock({ minutes: 20 });
      expect(await d.browser.call(getOrder, { params: d.params })).toMatchObject({
        state: { is: "roasted" },
        pickupFrom: `${friday}T15:00:00.000Z`,
      });
    });

    it("other hours while a bag waits: its last day is one on which the shop is open, and they read it", async () => {
      const d = await dana();
      await stage.given.until({ number: d.number, status: "ready" });
      const ana = await stage.team("ana");
      await onlyFridays(ana);
      await onlyFridays(ana);
      await stage.settle();
      const { holdUntil } = await d.browser.call(getOrder, { params: d.params });
      expect(holdUntil).toBe("2027-04-30");
      const mails = (await stage.given.mails({ to: d.email })).filter((m) => m.template === "ready");
      // Once when it was ready, and once for the new hours.
      expect(mails).toHaveLength(2);
      expect(mails[0]?.text).toContain("The shop has new opening hours.");
    });
  });

  it("a question to a shop waits until two hours after it opens again", async () => {
    const d = await dana();
    await stage.given.until({ number: d.number, status: "handed_over" });
    // Saturday, twenty minutes before it closes.
    await at("2027-04-24T14:40:00-05:00");
    await d.browser.call(reportProblem, {
      params: d.params,
      body: { kind: "given_to_someone_else", items: [], answers: {}, wants: null, text: null, photo: null },
    } as never);
    await stage.settle();
    const [question] = await stage.rows(sql`select answer_by, problem_report_id as id from shop_question`);
    const ana = await stage.team("ana");
    expect(await ana.call(getShopProblem, { params: { shop, id: String(question?.id) } })).toMatchObject({
      question: expect.anything(),
    });
    const by = new Date(question?.answer_by as Date).toISOString();
    expect(by > "2027-04-25T19:40:00.000Z" || by === "2027-04-25T19:40:00.000Z").toBe(true);
    expect((await ana.call(listShopNotes, { params })).notes[0]?.title).toContain("Dana");
  });

  it("a roast that is a day early closes its orders, and the regular ones come along", async () => {
    const d = await dana();
    const ana = await stage.team("ana");
    await at("2027-04-19T09:00:00-05:00");
    const plan = await ana.call(getRoast, { params: { shop, on: "2027-04-20" } });
    expect(plan.state).toEqual({ is: "open", isToday: false });
    await ana.call(roastEarly, { params: { shop, id: plan.id } });
    const roasted = { params: { shop, id: plan.id }, body: { products: null } };
    expect((await ana.ask(markRoasted, roasted)).code).toBe("changed_meanwhile");
    await stage.given.clock({ minutes: 1 });
    expect(await ana.call(getRoast, { params: { shop, on: "2027-04-20" } })).toMatchObject({
      state: { is: "closed" },
    });
    await ana.call(markRoasted, roasted);
    expect((await d.browser.call(getOrder, { params: d.params })).state.is).toBe("roasted");
    const jamie = await stage.team("jamie");
    expect((await jamie.ask(roastEarly, { params: { shop, id: plan.id } })).code).toBe("not_yours");
  });
});
