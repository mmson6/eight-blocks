import {
  addAgreement,
  addFeePlan,
  changeFeePlan,
  deleteFeePlan,
  getAgreement,
  getOurFees,
  getWork,
  lookAtFees,
  pathOf,
  sendAgreementText,
  setShopPlan,
  signAgreement,
  takeAgreementBack,
  takeFeeBack,
  tryOrder,
} from "@hereabouts/contracts";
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
      expect(await mike.call(changeFeePlan, change(dear))).toEqual({ from: "2027-05-15", told: 4 });
      const [mail] = await mailTo(ANA, "fee_changes");
      expect(mail?.subject).toBe("Your fees change on May 15");
      expect(mail?.text).toContain("22% on a customer’s first order");
      // Ben has signed and is not open yet. He hears it, too.
      const [ben] = await mailTo(BEN, "fee_changes");
      expect(ben?.text).toContain("You have not opened yet");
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
      const planOf = async () => {
        const { number } = await stage.given.order({
          email: `x${Math.random()}@example.com`,
          lines: [{ coffee: GUJI }],
        });
        const row = await stage.world.db
          .selectFrom("orders")
          .select("fee_snapshot")
          .where("number", "=", number)
          .executeTakeFirstOrThrow();
        return (row.fee_snapshot as { rateBps: number }).rateBps;
      };
      expect(await planOf()).toBe(2000);
      await stage.given.clock({ to: "2027-05-15T15:00:00Z" });
      expect(await planOf()).toBe(2200);
      expect((await log()).at(-1)).toMatchObject([
        "plan_changed",
        { first: 2200, from: "2027-05-15", told: 4 },
      ]);
    });

    it("takes a higher fee back, and lowers one the same day", async () => {
      const mike = await stage.us();
      const params = { family: "partner" };
      const body = { name: "Early partner", rates: { ...standard, first: 2200 }, from: null };
      await mike.call(changeFeePlan, { params, body });
      expect(await mailTo(ANA, "fee_changes")).toHaveLength(1);
      expect(await mike.call(takeFeeBack, { params, body: { because: "Too early for that" } })).toEqual({
        told: 3,
      });
      expect((await mailTo(ANA, "fees_stay"))[0]?.subject).toBe("Your fees stay as they are");
      const low = { ...body, rates: { ...standard, first: 1500 } };
      expect(await mike.call(changeFeePlan, { params, body: low })).toEqual({ from: "2027-04-15", told: 3 });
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
