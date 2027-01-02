import {
  cancelOrder,
  changeOrder,
  getLedger,
  getOrder,
  getOurDay,
  getOurLog,
  getOurMoney,
  getPayment,
  getSwitches,
  refundOtherWay,
  settleBooks,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Our own books on a page (Web 10.15). Today is Thursday, April 15, 2027.

const GUJI = "blue-door/ethiopia-guji-hambela";
const PINK = "cedar-and-sons/colombia-pink-bourbon";

describe.skipIf(!adminUrl)("our own pages, the money", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const dana = () =>
    stage.given.order({
      email: "dana@example.com",
      ship: ["cedar-and-sons"],
      lines: [{ coffee: GUJI }, { coffee: PINK, quantity: 2 }],
    });
  const balance = async (account: string) => {
    const { rows } = await sql<{ cents: number }>`
      select coalesce(-sum(p.amount_cents), 0)::int as cents from posting p join account a on a.id = p.account_id
      where a.code = ${account}`.execute(stage.world.db);
    return rows[0]?.cents;
  };

  it("says what we hold, what goes out and what is ours", async () => {
    const { number } = await dana();
    const jamie = await stage.us("jamie");
    const page = await jamie.call(getOurMoney, { query: {} });
    expect(page.heldCents).toBe(await balance("roastery_payable"));
    expect(page.goingOut).toEqual({ cents: 0, shops: 0, day: "2027-04-16" });
    expect(page.tax).toEqual({ shopsCents: await balance("sales_tax_for_shops"), usCents: 0 });
    // Commission of both orders, less our $3.00 for each first order. The card fee is not ours: Stripe takes it tonight.
    const ours = ((await balance("commission_revenue")) ?? 0) + ((await balance("promo_expense")) ?? 0);
    expect(page.ours).toEqual({ cents: ours, month: "2027-04" });
    expect(page.books).toEqual({ lastDay: null, checkedAt: null, open: [] });
    // What the shops sold and what customers paid for postage: $22.00, and two bags for $42.00 with $5.50.
    expect(page.states).toEqual([{ region: "IL", soldCents: 6950, lineCents: 10_000_000, weFile: false }]);
    expect(page.entries.map((e) => [e.kind, e.number])).toEqual(
      expect.arrayContaining([
        ["order_paid", number],
        ["order_paid", number.replace("-A", "-B")],
      ]),
    );
    for (const entry of page.entries) {
      expect(entry.lines.reduce((sum, l) => sum + l.cents, 0)).toBe(0);
    }

    // It is picked up, so it leaves on Friday of next week.
    await stage.given.until({ number, status: "handed_over" });
    const later = await (await stage.us("jamie")).call(getOurMoney, { query: {} });
    expect(later.goingOut).toMatchObject({ cents: 1695, shops: 1 });
    expect(later.heldCents).toBe(((await balance("roastery_payable")) ?? 0) - 1695);
  });

  it("finds one payment, turns the pages, and gives every line to the accountant", async () => {
    const { number } = await dana();
    for (let n = 0; n < 10; n++) {
      await stage.given.order({
        email: `p${n}@example.com`,
        ship: ["cedar-and-sons"],
        lines: [{ coffee: GUJI }, { coffee: PINK }],
      });
    }
    const mike = await stage.us();
    const one = await mike.call(getOurMoney, { query: { number: "eb-1001" } });
    expect(one.entries.map((e) => e.number).sort()).toEqual([number, number.replace("-A", "-B")]);
    const seen = new Set<string>();
    let before: string | null = null;
    for (let page = 0; page < 5; page++) {
      const got: { entries: readonly { id: string }[]; next: string | null } = await mike.call(getOurMoney, {
        query: before ? { before } : {},
      });
      for (const e of got.entries) seen.add(e.id);
      before = got.next;
      if (!before) break;
    }
    expect(seen.size).toBe(22);
    const file = await mike.call(getLedger, { query: { month: "2027-04" } });
    expect(file.entries).toHaveLength(22);
    const lines = file.entries.flatMap((e) => e.lines);
    expect(lines.reduce((sum, l) => sum + l.cents, 0)).toBe(0);
    const shops = new Set(lines.filter((l) => l.account === "roastery_payable").map((l) => l.shop));
    expect([...shops].sort()).toEqual(["Blue Door Roasters", "Cedar & Sons Coffee"]);
    expect((await mike.call(getLedger, { query: { month: "2027-03" } })).entries).toEqual([]);
  });

  it("a refund finds no card: it waits for one of us, is paid another way, and is given only once", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({
      email,
      ship: ["cedar-and-sons"],
      lines: [{ coffee: PINK }],
      card: "4000000000005126",
    });
    const params = { number };
    // The postage goes back, and the bank sends it to us. Then all the rest, which is not the postage once more.
    await browser.call(changeOrder, { params, body: { get: "pickup" } });
    await stage.settle();
    const paid = (await browser.call(getOrder, { params })).money.totalCents;
    expect(await browser.call(cancelOrder, { params })).toEqual({ refundCents: paid - 550 });
    await stage.settle();
    const seen = await browser.call(getOrder, { params });
    expect(seen.refunds.map((r) => [r.amountCents, r.state])).toEqual([
      [550, { is: "came_back" }],
      [paid - 550, { is: "came_back" }],
    ]);
    expect(await balance("owed_to_customers")).toBe(paid);
    const [mail] = await stage.given.mails({ to: email });
    expect(mail?.text).toContain("tell us how you want it");

    const mike = await stage.us();
    const needs = async () => (await mike.call(getOurDay, {})).needs.filter((n) => n.kind === "refund_back");
    expect(await needs()).toMatchObject([{ ref: number, number, cents: paid }]);
    const page = await mike.call(getPayment, { params });
    expect(page.cameBack.map((r) => [r.order, r.cents])).toEqual([
      [number, 550],
      [number, paid - 550],
    ]);
    expect(page.orders[0]).toMatchObject({ refundedCents: paid, leftCents: 0 });
    for (const [n, r] of page.cameBack.entries()) {
      const pay = { params: { id: r.id }, body: { how: `Check ${1042 + n}, mailed today` } };
      expect((await browser.ask(refundOtherWay, pay)).status).toBe(404);
      await mike.call(refundOtherWay, pay);
      // Somebody else had the page open, too.
      expect((await mike.ask(refundOtherWay, pay)).code).toBe("too_late");
    }
    expect(await needs()).toEqual([]);
    expect(await balance("owed_to_customers")).toBe(0);
    expect(await balance("our_bank")).toBe(paid);
    expect((await mike.call(getPayment, { params })).cameBack).toEqual([]);
    await stage.settle();
    const told = (await stage.given.mails({ to: email })).filter((m) => m.subject.includes("another way"));
    expect(told.map((m) => m.text.match(/Check \d+, mailed today/)?.[0]).sort()).toEqual([
      "Check 1042, mailed today",
      "Check 1043, mailed today",
    ]);
    expect((await browser.call(getOrder, { params })).refunds[0]?.state).toMatchObject({
      is: "paid_otherwise",
      how: "Check 1042, mailed today",
    });
    const { lines } = await mike.call(getOurLog, { query: {} });
    expect(lines.filter((l) => l.what === "refund_other_way")).toHaveLength(2);
  });

  it("explains a day that differs, books it, and lets the payouts go on", async () => {
    await dana();
    await stage.given.booksDiffer({ day: "2027-04-13" });
    await stage.given.booksDiffer({ day: "2027-04-14", cents: -100 });
    const mike = await stage.us();
    const page = await mike.call(getOurMoney, { query: {} });
    expect(page.books.open.map((d) => [d.day, d.missingCents])).toEqual([
      ["2027-04-13", -500],
      ["2027-04-14", -100],
    ]);
    expect(page.payouts).toEqual({ on: false, stoppedBy: "the books" });
    const settle = (on: string, book: boolean, note = "Somebody gave money back at Stripe") => ({
      params: { day: on },
      body: { note, book },
    });
    expect((await (await stage.us("jamie")).ask(settleBooks, settle("2027-04-13", true))).status).toBe(403);
    const before = (await balance("stripe_clearing")) ?? 0;
    expect(await mike.call(settleBooks, settle("2027-04-13", true))).toEqual({ payoutsGoOn: false });
    // Five dollars less at Stripe, as our own cost.
    expect(await balance("stripe_clearing")).toBe(before + 500);
    expect(await mike.call(settleBooks, settle("2027-04-14", false))).toEqual({ payoutsGoOn: true });
    expect((await mike.ask(settleBooks, settle("2027-04-14", false))).code).toBe("changed_meanwhile");
    expect((await mike.call(getSwitches, {})).switches.every((s) => s.isOn)).toBe(true);
    const after = await mike.call(getOurMoney, { query: {} });
    expect(after.books).toMatchObject({ lastDay: "2027-04-14", open: [] });
    const { lines } = await mike.call(getOurLog, { query: {} });
    expect(lines.map((l) => [l.what, l.about.id, l.because])).toEqual([
      ["books_settled", "2027-04-14", "Somebody gave money back at Stripe"],
      ["books_settled", "2027-04-13", "Somebody gave money back at Stripe"],
    ]);
  });
});
