import {
  addDaysOff,
  getMyStop,
  getOrder,
  getRoaster,
  getStop,
  makeFriendLink,
  markReady,
  type ProblemKind,
  printLabels,
  reopenOurStop,
  reportProblem,
} from "@eightblocks/contracts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// A bag stands on the shelf of the shop for seven days (docs/FLOWS.md, part 2). Who hears of it meanwhile, and why nobody is late while
// somebody else has to answer first. Today is Thursday, April 15, 2027, 9:12 in Chicago. The bags are ready on Wednesday, April 21.

const GUJI = "blue-door/ethiopia-guji-hambela";
const shop = "blue-door";
const [ANA, MIA, JAMIE] = ["ana", "mia", "jamie"].map((n) => `${n}@bluedoorroasters.example`) as [
  string,
  string,
  string,
];
const at = (day: string, time: string) => `2027-${day}T${time}:00Z`;
/** 8:20 in the morning, and a quarter past three: the shop closes at three. */
const MORNING = "13:20";
const CLOSED = "20:15";

describe.skipIf(!adminUrl)("a bag that waits", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  }, 30_000);
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });

  const page = (b: Browser, number: string) => b.call(getOrder, { params: { number } });
  const order = async (name: string) => {
    const c = await stage.customer(name);
    const { number } = await stage.given.order({ email: c.email, name, lines: [{ coffee: GUJI }] });
    return { ...c, number };
  };
  /** All from one roast, and ready in the same hour. */
  const allReady = async (...names: string[]) => {
    const all = [];
    for (const name of names) all.push(await order(name));
    for (const { number } of all) await stage.given.until({ number, status: "ready" });
    return all as [Awaited<ReturnType<typeof order>>, ...typeof all];
  };
  const ready = async (name: string) => (await allReady(name))[0];
  const report = async (c: { browser: Browser; number: string }, kind: ProblemKind, more = {}) => {
    const answer = await c.browser.call(reportProblem, {
      params: { number: c.number },
      body: { kind, ...more },
    });
    await stage.settle();
    return answer;
  };
  const clock = (day: string, time: string) => stage.given.clock({ to: at(day, time) });
  const lettersTo = async (to: string, template: string) =>
    (await stage.given.mails({ to })).filter((m) => m.template === template);

  describe("the shop hears of it", () => {
    it("on the third morning, one email for all of them, and without amounts", async () => {
      const [dana, lee, mei] = await allReady("Dana Kim", "Lee Park", "Mei Chen");
      await stage.given.handOver({ number: mei?.number ?? "" });
      await clock("04-23", MORNING);
      expect(await stage.mailsTo(ANA)).not.toContain("pickups_wait");
      await clock("04-24", MORNING);
      const [letter, ...more] = await lettersTo(ANA, "pickups_wait");
      expect(more).toEqual([]);
      expect(letter?.subject).toBe("Two pickups are still waiting");
      for (const words of [
        "Dana K.",
        "Lee P.",
        "1 bag, until Wed, Apr 28",
        "on Mon, Apr 26 and on the last day",
      ])
        expect(letter?.text).toContain(words);
      for (const words of ["Mei", "$"]) expect(letter?.text).not.toContain(words);
      // The manager, too. Staff get no email from us that they have not asked for.
      expect(await lettersTo(MIA, "pickups_wait")).toHaveLength(1);
      expect(await stage.mailsTo(JAMIE)).not.toContain("pickups_wait");
      await clock("04-25", MORNING);
      expect(await lettersTo(ANA, "pickups_wait")).toHaveLength(1);
      expect(await page(dana.browser, dana.number)).toMatchObject({ state: { is: "ready" } });
      expect(await stage.mailsTo(lee?.email ?? "")).not.toContain("still_waiting");
    });
  });

  describe("nobody stands before a door that is closed for the day", () => {
    it("the page, the emails and the notice know a day off", async () => {
      const dana = await ready("Dana Kim");
      const ana = await stage.team("ana");
      await stage.given.clock({ minutes: 30 });
      const off = { from: "2027-04-22", until: "2027-04-23" };
      await ana.call(addDaysOff, { params: { shop }, body: { ...off, reason: "A new floor" } });
      await stage.settle();
      await clock("04-22", MORNING);
      const o = await page(dana.browser, dana.number);
      expect(o.shop.closedDays).toEqual([off]);
      // The bag waits so much longer, and the email that says so says why.
      expect(o.holdUntil).toBe("2027-04-30");
      const [longer] = await lettersTo(dana.email, "ready");
      expect(longer?.text).toContain("Closed Thu, Apr 22 to Fri, Apr 23");

      await dana.browser.call(makeFriendLink, {
        params: { number: dana.number },
        body: { email: "lee@example.com" },
      });
      await stage.settle();
      const [favor] = await lettersTo("lee@example.com", "friend_picks_up");
      expect(favor?.text).toContain("Closed through Fri, Apr 23");
      expect(favor?.text).toContain("It is paid.");
    });
  });

  describe("nobody is late while somebody else has to answer first", () => {
    it("the door was closed on the last day: the bag stays theirs, and waits longer", async () => {
      const dana = await ready("Dana Kim");
      await clock("04-28", "18:30");
      expect((await report(dana, "shop_closed")).next).toBe("choose");
      await clock("04-28", CLOSED);
      expect(await page(dana.browser, dana.number)).toMatchObject({
        state: { is: "asks", about: "shop_closed", meanwhile: { is: "ready" } },
        choice: { kind: "shop_closed" },
      });
      expect(await stage.mailsTo(dana.email)).not.toContain("nobody_came");
      // They say nothing. That means they will come: two more days on which the shop is open. It is Thursday evening.
      await clock("04-30", "01:30");
      const now = await page(dana.browser, dana.number);
      expect(now).toMatchObject({ state: { is: "ready" }, choice: null, holdUntil: "2027-05-01" });
      await clock("05-01", CLOSED);
      expect(await page(dana.browser, dana.number)).toMatchObject({ state: { is: "still_there" } });
    });

    it("nobody could find the bag, and nobody at the shop answers: a new bag, and never “nobody came”", async () => {
      const dana = await ready("Dana Kim");
      await clock("04-28", "18:30");
      expect((await report(dana, "not_found")).next).toBe("asked_shop");
      await clock("04-28", CLOSED);
      expect(await page(dana.browser, dana.number)).toMatchObject({ state: { is: "ready" } });
      await clock("04-29", "19:00");
      expect(await page(dana.browser, dana.number)).toMatchObject({
        state: { is: "never_had_it", instead: "new_bag", because: "never_left" },
        newBags: [{}],
      });
      expect(await stage.mailsTo(dana.email)).not.toContain("nobody_came");
    });

    it("its roast was stopped before it stood on the shelf: nobody hears that it is ready, and no box leaves", async () => {
      const [dana, lee] = [await order("Dana Kim"), await stage.customer("Lee Park")];
      const boxed = await stage.given.order({
        email: lee.email,
        name: "Lee Park",
        lines: [{ coffee: GUJI }],
        ship: [shop],
      });
      await stage.given.roasted({ shop, on: "2027-04-20" });
      await stage.given.stopBatch({
        shop,
        coffee: "ethiopia-guji-hambela",
        roastedOn: "2027-04-20",
        kind: "quality",
        message: "It came out too dark. Sorry!",
      });
      const jamie = await stage.team("jamie");
      expect(
        await jamie.call(markReady, { params: { shop }, body: { numbers: [dana.number, boxed.number] } }),
      ).toEqual({ ready: [], not: [dana.number, boxed.number] });
      expect(await stage.mailsTo(dana.email)).not.toContain("ready");
      const label = await jamie.ask(printLabels, {
        params: { shop },
        body: { boxes: [{ number: boxed.number, grams: null }], sizes: [] },
      });
      expect(label).toMatchObject({ code: "too_late", details: { why: "batch_stopped" } });
    });

    it("its roast was stopped: no “still waiting for you”, and in the end their money", async () => {
      const dana = await ready("Dana Kim");
      await clock("04-23", "15:00");
      await stage.given.stopBatch({
        shop,
        coffee: "ethiopia-guji-hambela",
        roastedOn: "2027-04-20",
        kind: "quality",
        message: "It came out too dark. Sorry!",
      });
      for (const day of ["04-24", "04-26", "04-28"]) await clock(day, MORNING);
      await clock("04-28", CLOSED);
      expect(await page(dana.browser, dana.number)).toMatchObject({
        state: { is: "asks", about: "stop", meanwhile: { is: "stays_in_shop" } },
      });
      await clock("05-01", MORNING);
      expect(await page(dana.browser, dana.number)).toMatchObject({
        state: { is: "refunded", bag: null },
        refunds: [{ reason: "batch_stopped" }],
      });
      for (const never of ["still_waiting", "last_day", "nobody_came"])
        expect(await stage.mailsTo(dana.email)).not.toContain(never);
      expect(await stage.mailsTo(ANA)).not.toContain("pickups_wait");
    });
  });

  describe("a stop that is taken back", () => {
    /** Somebody has found something in a bag of the same roast, on the last day of the hold. */
    const found = async () => {
      const [dana, rae] = await allReady("Dana Kim", "Rae Lind");
      if (!rae) throw new Error("There are two of them");
      await stage.given.handOver({ number: rae.number });
      await clock("04-28", "17:00");
      const more = { note: "A small piece of metal", phone: "+13125550142" };
      expect((await report(rae, "foreign_object", more)).next).toBe("calling");
      const stop = await stage.world.db.selectFrom("batch_stop").select("id").executeTakeFirstOrThrow();
      return { dana, rae, id: stop.id };
    };
    const because = "It came from the bag itself";

    it("after people were told: they hear that it was a false alarm, and what we promised stays", async () => {
      const { dana, rae, id } = await found();
      const { ourStops } = stage.app;
      await ourStops.tell({ email: "jamie@eightblocks.example" }, id, "Please do not drink it.");
      await stage.settle();
      const guest = stage.browser();
      const atTheTop = async () =>
        (await guest.call(getRoaster, { params: { shop }, query: {} })).warnings.map((x) => x.id);
      expect(await atTheTop()).toEqual([id]);
      expect(await guest.call(getStop, { params: { id } })).toMatchObject({ fineAgain: false });

      await (await stage.us("jamie")).call(reopenOurStop, { params: { id }, body: { because } });
      await stage.settle();
      expect(await atTheTop()).toEqual([]);
      expect(await guest.call(getStop, { params: { id } })).toMatchObject({ fineAgain: true });
      const [letter] = await lettersTo(dana.email, "false_alarm");
      expect(letter?.text).toContain("nothing is wrong with it");
      expect(letter?.text).toContain("$19.33 goes back on Thu, Apr 29");
      // Whoever found it knows from our call.
      expect(await stage.mailsTo(rae.email)).not.toContain("false_alarm");

      // The question is still theirs, so the bag stays in the shop, and silence means the money.
      const mine = { params: { number: dana.number, id } };
      expect((await page(dana.browser, dana.number)).stops).toMatchObject([
        { fineAgain: true, choice: null },
      ]);
      expect(await dana.browser.call(getMyStop, mine)).toMatchObject({ choice: null, fineAgain: true });
      await expect(stage.given.handOver({ number: dana.number })).rejects.toThrow();
      await clock("04-29", MORNING);
      expect(await page(dana.browser, dana.number)).toMatchObject({
        state: { is: "refunded", bag: null },
        refunds: [{ reason: "batch_stopped" }],
        stops: [],
      });
      expect((await stage.mailsTo(dana.email)).filter((m) => m === "do_not_drink")).toHaveLength(1);
    });
  });
});
