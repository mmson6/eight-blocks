import {
  addAgreement,
  addFeePlan,
  changeFeePlan,
  deleteFeePlan,
  getAgreement,
  getOurDiscount,
  getOurFees,
  getWork,
  giveNotice,
  home,
  keepTeamPhone,
  lookAtFees,
  pathOf,
  sendAgreementText,
  setOurDiscount,
  setShopPlan,
  signAgreement,
  stopOurDiscount,
  takeAgreementBack,
  takeFeeBack,
  takeNoticeBack,
  tryOrder,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// The rules that we set ourselves (Web 10.13 to 10.17, 10.22). Today is Thursday, April 15, 2027. Three shops are open, all of
// them early partners.

const ANA = "ana@bluedoorroasters.example";
const BEN = "ben@halsted-street.example";
const HALSTED = "halsted-street-coffee";
const GUJI = "blue-door/ethiopia-guji-hambela";
const standard = { first: 2500, repeat: 1000, own: 0 };

describe.skipIf(!adminUrl)("our own pages, the rules", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const mailTo = async (to: string, template: string) => {
    await stage.settle();
    return (await stage.given.mails({ to })).filter((m) => m.template === template);
  };
  const log = async () =>
    (await stage.world.db.selectFrom("audit_log").select(["action", "after"]).orderBy("id").execute()).map(
      (l) => [l.action, l.after] as const,
    );

  describe("fees", () => {
    it("says who pays what, and tries one order", async () => {
      const jamie = await stage.us("jamie");
      const page = await jamie.call(getOurFees, {});
      expect(page.firstDay).toBe("2027-05-15");
      expect(page.plans.map((p) => [p.name, p.first, p.repeat, p.own, p.shops])).toEqual([
        ["Standard", 2500, 1000, 0, 0],
        ["Early partner", 2000, 1000, 0, 3],
        ["Trial, free", 0, 0, 0, 0],
      ]);
      expect(page.partners).toEqual([{ market: "Chicagoland", places: 10, months: 6, taken: 3 }]);
      expect(page.agreement).toMatchObject({ isComing: false, shops: 3, signed: 3, missing: [] });
      const tried = await jamie.call(tryOrder, { query: { shop: "blue-door", who: "first", cents: 2200 } });
      // 20% of $22.00, and our $3.00 for a first order.
      expect(tried).toEqual({
        plan: { family: "partner", name: "Early partner" },
        rateBps: 2000,
        commissionCents: 440,
        cardFeeCents: 94,
        shopGetsCents: 1666,
        discountCents: 300,
        oursCents: 140,
      });
      const own = await jamie.call(tryOrder, { query: { shop: "blue-door", who: "own", cents: 2200 } });
      expect([own.commissionCents, own.discountCents]).toEqual([0, 0]);
      // A helper reads it and changes nothing.
      expect((await jamie.ask(addFeePlan, { body: { name: "Mine", rates: standard } })).status).toBe(403);
    });

    it("raises a fee 30 days after the letters, and every order keeps the rate of its day", async () => {
      const mike = await stage.us();
      const change = (rates: typeof standard, from: string | null = null) => ({
        params: { family: "partner" },
        body: { name: "Early partner", rates, from },
      });
      const dear = { ...standard, first: 2200 };
      const early = await mike.ask(changeFeePlan, change(dear, "2027-05-01"));
      expect([early.code, early.details.why, early.details.firstDay]).toEqual([
        "invalid_request",
        "notice",
        "2027-05-15",
      ]);
      await stage.given.almostOpen({ listing: HALSTED, email: BEN, name: "Ben Cole" });
      const ana = await stage.team("ana");
      await ana.call(keepTeamPhone, {
        body: { platform: "ios", token: "phone-of-ana-1234", timeZone: "America/Chicago" },
      });
      expect(await mike.call(changeFeePlan, change(dear))).toEqual({ from: "2027-05-15", told: 4 });
      // Her phone opens the page on which both stand: what she pays today, and what comes.
      await stage.settle();
      expect(stage.outside.notices.shown.map((n) => [n.title, n.opens])).toEqual([
        ["Your fees change on May 15", "/roaster/blue-door/open/agreement"],
      ]);
      expect((await ana.call(getAgreement, { params: { shop: "blue-door" } })).fees).toEqual({
        now: { firstBps: 2000, repeatBps: 1000, ownBps: 0 },
        next: { on: "2027-05-15", firstBps: 2200, repeatBps: 1000, ownBps: 0 },
      });
      const [mail] = await mailTo(ANA, "fee_changes");
      expect(mail?.subject).toBe("Your fees change on May 15");
      expect(mail?.text).toContain("22% on a customer’s first order");
      // Ben has signed and is not open yet. He hears it, too.
      const [ben] = await mailTo(BEN, "fee_changes");
      expect(ben?.text).toContain("You have not opened yet");
      // Each owner and manager has a line of their own, so a second try writes to nobody twice.
      const { rows: lines } = await sql<{ n: number }>`
        select count(*)::int as n from message_sent where template = 'fee_changes' and channel = 'email'`.execute(
        stage.world.db,
      );
      expect(lines[0]?.n).toBe(
        (await stage.given.mails()).filter((m) => m.template === "fee_changes").length,
      );
      const page = await mike.call(getOurFees, {});
      expect(page.plans.find((p) => p.family === "partner")).toMatchObject({
        first: 2000,
        shops: 4,
        coming: { on: "2027-05-15", first: 2200 },
      });
      // Whoever joins today reads what will count.
      expect(
        (await stage.browser().call(lookAtFees, { query: { market: "chicago" } })).partner?.firstBps,
      ).toBe(2200);
      expect((await mike.ask(changeFeePlan, change({ ...dear, first: 2300 }))).details.why).toBe(
        "one_is_coming",
      );
      const planOf = async (email: string) => {
        const { number } = await stage.given.order({
          email,
          lines: [{ coffee: GUJI }],
        });
        const row = await stage.world.db
          .selectFrom("orders")
          .select("fee_snapshot")
          .where("number", "=", number)
          .executeTakeFirstOrThrow();
        return (row.fee_snapshot as { rateBps: number }).rateBps;
      };
      expect(await planOf("early@example.com")).toBe(2000);
      await stage.given.clock({ to: "2027-05-15T15:00:00Z" });
      expect(await planOf("late@example.com")).toBe(2200);
      expect((await log()).at(-1)).toMatchObject([
        "plan_changed",
        { first: 2200, from: "2027-05-15", told: 4 },
      ]);
    });

    it("takes a higher fee back, and lowers one the same day", async () => {
      let mike = await stage.us();
      const params = { family: "partner" };
      const body = { name: "Early partner", rates: { ...standard, first: 2200 }, from: null };
      // So far ahead nobody would know who had the letter, and has to hear it if it does not come.
      const far = await mike.ask(changeFeePlan, { params, body: { ...body, from: "2027-08-15" } });
      expect(far.details).toMatchObject({ why: "too_far", lastDay: "2027-07-14" });
      await mike.call(changeFeePlan, { params, body });
      expect(await mailTo(ANA, "fee_changes")).toHaveLength(1);
      // Ben joins now. What he signs is the one that comes.
      await stage.given.almostOpen({ listing: HALSTED, email: BEN, name: "Ben Cole" });
      expect(await mike.call(takeFeeBack, { params, body: { because: "Too early for that" } })).toEqual({
        told: 4,
      });
      expect((await mailTo(ANA, "fees_stay"))[0]?.subject).toBe("Your fees stay as they are");
      expect(await mailTo(BEN, "fees_stay")).toEqual([]);
      // Another one for the same day is another letter, and so is taking it back. Ben has signed for it, and one rate is lower than today.
      const mixed = { ...body, rates: { first: 1500, repeat: 1200, own: 0 } };
      await mike.call(changeFeePlan, { params, body: mixed });
      expect((await mailTo(ANA, "fee_changes"))[0]?.text).toContain("15% on a customer’s first order");
      const db = stage.world.db;
      const [now, comes] = await db
        .selectFrom("fee_plan")
        .select("id")
        .where("family", "=", "partner")
        .orderBy("created_at")
        .execute();
      const signsFor = (id = "") =>
        db
          .updateTable("roastery_agreement")
          .set({ fee_plan_id: id })
          .where("signed_name", "=", "Ben Cole")
          .execute();
      await signsFor(comes?.id);
      const back = { params, body: { because: "Too early for that" } };
      expect((await mike.ask(takeFeeBack, back)).details.why).toBe("signed");
      await signsFor(now?.id);
      await mike.call(takeFeeBack, back);
      expect(await mailTo(ANA, "fees_stay")).toHaveLength(2);
      // All of it in one evening: no letter leaves before seven, and then only the one that counts.
      await stage.given.clock({ to: "2027-04-16T03:00:00Z" });
      mike = await stage.us();
      await mike.call(changeFeePlan, { params, body });
      await mike.call(takeFeeBack, back);
      await mike.call(changeFeePlan, { params, body: { ...body, rates: { ...standard, first: 2300 } } });
      await stage.given.clock({ to: "2027-04-16T13:00:00Z" });
      expect((await mailTo(ANA, "fee_changes"))[0]?.text).toContain("23% on a customer’s first order");
      expect(await mailTo(ANA, "fee_changes")).toHaveLength(3);
      expect(await mailTo(ANA, "fees_stay")).toHaveLength(2);
      // She has had that one. In the next night it goes, and another one comes: both letters leave at seven, and one does not deny the other.
      await stage.given.clock({ to: "2027-04-17T03:00:00Z" });
      mike = await stage.us();
      await mike.call(takeFeeBack, back);
      await mike.call(changeFeePlan, { params, body });
      await stage.given.clock({ to: "2027-04-17T13:00:00Z" });
      expect((await mailTo(ANA, "fees_stay"))[0]?.text).toContain("Another one comes instead");
      // Because of it she gives notice. It is taken back, and her notice still counts.
      const ana = await stage.team("ana");
      await ana.call(giveNotice, {
        params: { shop: "blue-door" },
        body: { removePage: false, sendFiles: false, feedback: null },
      });
      await mike.call(takeFeeBack, back);
      expect((await mailTo(ANA, "fees_stay"))[0]?.text).toContain(
        "still counts: new orders end after May 17",
      );
      // She can still stay, so she hears of the next one, too, and not only the others.
      await mike.call(changeFeePlan, { params, body });
      expect((await mailTo(ANA, "fee_changes"))[0]?.text).toContain("only for you if you stay");
      await mike.call(takeFeeBack, back);
      await ana.call(takeNoticeBack, { params: { shop: "blue-door" } });

      const low = { ...body, rates: { ...standard, first: 1500 } };
      expect(await mike.call(changeFeePlan, { params, body: low })).toEqual({ from: "2027-04-17", told: 4 });
      expect((await mailTo(ANA, "fee_changes"))[0]?.subject).toBe("Your fees go down today");
      const tried = await mike.call(tryOrder, { query: { shop: "blue-door", who: "first", cents: 2000 } });
      expect(tried.commissionCents).toBe(300);
    });

    it("lets a new plan change and go until a shop has it", async () => {
      const mike = await stage.us();
      const { family } = await mike.call(addFeePlan, {
        body: { name: "Festival, summer", rates: { first: 1500, repeat: 1000, own: 0 } },
      });
      expect(family).toBe("festival_summer");
      const params = { family };
      expect((await mike.ask(addFeePlan, { body: { name: "festival, SUMMER", rates: standard } })).code).toBe(
        "changed_meanwhile",
      );
      const body = { name: "Festival", rates: { first: 1200, repeat: 1000, own: 0 }, from: null };
      expect(await mike.call(changeFeePlan, { params, body })).toEqual({ from: null, told: 0 });
      await mike.call(setShopPlan, {
        params: { slug: "blue-door" },
        body: { plan: family, from: "2027-04-15", until: "2027-04-30" },
      });
      expect((await mike.ask(deleteFeePlan, { params })).details.why).toBe("used");
      const page = await mike.call(getOurFees, {});
      expect(page.plans.find((p) => p.family === family)).toMatchObject({
        name: "Festival",
        first: 1200,
        shops: 1,
        keepsRates: true,
      });
      expect((await mike.ask(deleteFeePlan, { params: { family: "standard" } })).details.why).toBe("used");
    });
  });

  describe("the discount on a first order", () => {
    const terms = { amountCents: 300, onlyOurCustomers: true, atMostOurFee: true, from: null, until: null };
    const offOf = async (number: string) =>
      (
        await stage.world.db
          .selectFrom("orders")
          .select("discount_cents")
          .where("number", "=", number)
          .executeTakeFirstOrThrow()
      ).discount_cents;
    let people = 0;
    const buy = async (email = `new${++people}@example.com`) =>
      (await stage.given.order({ email, lines: [{ coffee: GUJI }] })).number;

    it("says what counts, and what it cost us in 30 days", async () => {
      const jamie = await stage.us("jamie");
      expect((await jamie.call(getOurDiscount, {})).now).toMatchObject({
        ...terms,
        from: expect.any(String),
        until: null,
      } as object);
      const first = await buy("rae@example.com");
      await buy("rae@example.com");
      expect(await offOf(first)).toBe(300);
      const { last30 } = await jamie.call(getOurDiscount, {});
      // A second order is no first one, and nobody tried to make it look like one.
      expect(last30).toEqual({ used: 1, costCents: 300, commissionCents: 440, blocked: 0 });
      // Somebody with a new email, whose card was known: at the checkout this became a repeat order.
      const again = await buy("somebody@example.com");
      await stage.world.run(sql`update orders set order_seq = 'repeat' where number = ${again}`);
      expect((await jamie.call(getOurDiscount, {})).last30.blocked).toBe(1);
      expect((await jamie.ask(stopOurDiscount, {})).status).toBe(403);
    });

    it("takes another amount from today, for new bags only", async () => {
      const mike = await stage.us();
      const before = await buy();
      await mike.call(setOurDiscount, { body: { ...terms, amountCents: 350, until: "2027-04-30" } });
      expect(await offOf(await buy())).toBe(350);
      expect(await offOf(before)).toBe(300);
      expect((await stage.browser().call(home, { query: {} })).firstOrderCents).toBe(350);
      expect((await mike.call(getOurDiscount, {})).now).toMatchObject({
        amountCents: 350,
        from: "2027-04-15",
        until: "2027-04-30",
      });
      // Only the last day is another one, so it is the same row.
      await mike.call(setOurDiscount, { body: { ...terms, amountCents: 350, until: "2027-04-16" } });
      await stage.given.clock({ to: "2027-04-17T15:00:00Z" });
      expect(await offOf(await buy())).toBe(0);
      expect((await (await stage.us()).call(getOurDiscount, {})).now).toBeNull();
    });

    it("starts on the day we name, and stops at once", async () => {
      const mike = await stage.us();
      await mike.call(setOurDiscount, { body: { ...terms, amountCents: 200, from: "2027-04-20" } });
      expect(await mike.call(getOurDiscount, {})).toMatchObject({
        now: { amountCents: 300, until: "2027-04-19" },
        next: { amountCents: 200, from: "2027-04-20" },
      });
      expect(await offOf(await buy())).toBe(300);
      await stage.given.clock({ to: "2027-04-20T15:00:00Z" });
      expect(await offOf(await buy())).toBe(200);
      const later = await stage.us();
      await later.call(stopOurDiscount, {});
      expect(await offOf(await buy())).toBe(0);
      expect((await stage.browser().call(home, { query: {} })).firstOrderCents).toBeNull();
      expect((await later.ask(stopOurDiscount, {})).code).toBe("changed_meanwhile");
      const wrong = await later.ask(setOurDiscount, {
        body: { ...terms, from: "2027-05-01", until: "2027-04-25" },
      });
      expect(wrong.details.field).toBe("until");
      expect((await log()).map(([what, after]) => [what, (after as { active: boolean }).active])).toEqual([
        ["discount", true],
        ["discount", false],
      ]);
    });
  });

  describe("the agreement", () => {
    const pdf = Buffer.from("%PDF-1.7 the new text");

    it("gets a new version that every shop reads and signs again", async () => {
      const mike = await stage.us();
      const wrong = await mike.send(
        pathOf(sendAgreementText, {}),
        Buffer.from("a Word file"),
        "application/pdf",
      );
      expect(wrong.statusCode).toBe(400);
      const sent = await mike.send(pathOf(sendAgreementText, {}), pdf, "application/pdf");
      const { key } = sent.json() as { key: string };
      const body = {
        startsOn: "2027-05-20",
        changes: ["Payouts come on Thursdays.", "You keep photos for 30 days."],
        key,
      };
      expect(
        (await mike.ask(addAgreement, { body: { ...body, startsOn: "2027-05-01" } })).details,
      ).toMatchObject({
        why: "notice",
        firstDay: "2027-05-15",
      });
      expect((await mike.ask(addAgreement, { body: { ...body, changes: [] } })).code).toBe("invalid_request");
      expect((await mike.ask(addAgreement, { body: { ...body, key: "agreements/none.pdf" } })).code).toBe(
        "invalid_request",
      );
      expect(await mike.call(addAgreement, { body })).toEqual({ told: 3 });
      const [mail] = await mailTo(ANA, "agreement_changes");
      expect(mail?.subject).toBe("Our agreement changes on May 20");
      expect(mail?.text).toContain("Payouts come on Thursdays.");
      expect((await mike.call(getOurFees, {})).agreement).toMatchObject({
        startsOn: "2027-05-20",
        isComing: true,
        signed: 0,
        missing: [{ slug: "blue-door" }, { slug: "cedar-and-sons" }, { slug: "north-branch" }],
      });

      const ana = await stage.team("ana");
      const at = { params: { shop: "blue-door" } };
      const a = await ana.call(getAgreement, at);
      expect(a).toMatchObject({ version: "2027-05-20", changes: body.changes });
      await ana.call(signAgreement, {
        ...at,
        body: { version: a.version, plan: a.offer.plan, name: "Ana Reyes", title: "Owner", agrees: true },
      });
      // Somebody has signed it, so it stays.
      const back = { params: { version: a.version }, body: { because: "A mistake in part 4" } };
      expect((await mike.ask(takeAgreementBack, back)).details.why).toBe("signed");
      await stage.given.clock({ to: "2027-05-20T15:00:00Z" });
      expect((await ana.call(getWork, at)).takesOrders).toBe(true);
      const theo = await stage.team("theo");
      expect(await theo.call(getWork, { params: { shop: "cedar-and-sons" } })).toMatchObject({
        takesOrders: false,
        heldBecause: "agreement_missing",
      });
    });

    it("can be taken back before anybody signed it", async () => {
      const mike = await stage.us();
      const sent = await mike.send(pathOf(sendAgreementText, {}), pdf, "application/pdf");
      const { key } = sent.json() as { key: string };
      await mike.call(addAgreement, { body: { startsOn: "2027-05-15", changes: ["Something new."], key } });
      await mike.call(takeAgreementBack, {
        params: { version: "2027-05-15" },
        body: { because: "A mistake in part 4" },
      });
      expect((await mailTo(ANA, "agreement_stays"))[0]?.subject).toBe("Our agreement stays as it is");
      expect((await mike.call(getOurFees, {})).agreement).toMatchObject({ isComing: false, signed: 3 });
      expect((await log()).map(([what]) => what)).toEqual(["agreement_added", "agreement_added"]);
    });
  });
});
