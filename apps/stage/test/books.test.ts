import { cancelOrder, flipSwitch, settleBooks } from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type StageForTest, startStage } from "./harness";

// Our books against the list of the payment company, and disputes at banks (docs/JOBS_AND_MESSAGES.md, "Every night").
// Today is Thursday, April 15, 2027, 9:12 in the morning in Chicago.

const GUJI = "blue-door/ethiopia-guji-hambela";
const ANA = "ana@bluedoorroasters.example";

describe.skipIf(!adminUrl)("our books and theirs", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const days = () => stage.world.db.selectFrom("stripe_day").selectAll().orderBy("day").execute();
  const sums = async (ref: string) => {
    const { rows } = await sql<{ code: string; cents: number }>`
      select a.code, sum(p.amount_cents)::int as cents from posting p
      join journal_entry j on j.id = p.journal_entry_id join account a on a.id = p.account_id
      where j.ref like ${ref} group by 1 having sum(p.amount_cents) <> 0`.execute(stage.world.db);
    return Object.fromEntries(rows.map((r) => [r.code, r.cents]));
  };
  const payoutsAreOn = async () =>
    (
      await stage.world.db
        .selectFrom("switch")
        .select("enabled")
        .where("key", "=", "send_payouts")
        .executeTakeFirstOrThrow()
    ).enabled;
  const rung = () => stage.outside.alarm.rang.map((c) => ({ title: c.title, loud: c.loud }));

  it("compares every line at night and books what they took", async () => {
    const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    await stage.given.order({
      email: "lee@example.com",
      lines: [{ coffee: GUJI }, { coffee: "cedar-and-sons/colombia-pink-bourbon" }],
      ship: ["cedar-and-sons"],
    });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.report({ number, kind: "missing_bag", wants: "refund" });
    // The money of the week leaves on the next Wednesday, and is in their list, too.
    await stage.given.clock({ to: "2027-04-28T12:00:00Z" });
    await stage.given.clock({ to: "2027-04-29T10:05:00Z" });
    const all = await days();
    expect(all[0]?.day).toBe("2027-04-15");
    expect(all.at(-1)?.day).toBe("2027-04-28");
    expect(all.flatMap((d) => d.differences)).toEqual([]);
    expect(all[0]?.lines).toBe(2);
    const taken = stage.outside.payments.moves.reduce((n, m) => n + m.fee, 0);
    expect(taken).toBeGreaterThan(0);
    expect((await sums("day:%")).processing_fees).toBe(taken);
    expect(await payoutsAreOn()).toBe(true);
    // What our books say is what is there.
    const there = stage.outside.payments.moves.reduce((n, m) => n + m.amount - m.fee, 0);
    expect((await sums("%")).stripe_clearing).toBe(there);
  });

  it("stops the payouts when something does not fit, and rings in the morning, not at night", async () => {
    await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    stage.outside.payments.move("payment", "pi_nobody_knows", 1234);
    await stage.given.clock({ to: "2027-04-16T10:05:00Z" });
    expect((await days())[0]?.differences).toEqual([
      { ref: "pi_nobody_knows", what: "payment", theirs: 1234, ours: null },
    ]);
    expect(await payoutsAreOn()).toBe(false);
    expect(rung()).toEqual([]);
    await stage.given.clock({ to: "2027-04-16T13:01:00Z" });
    expect(rung()).toEqual([{ title: "Our books and Stripe differ", loud: true }]);
  });

  it("what one of us has stopped by hand waits for one of us, also when something does not fit", async () => {
    await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    const mike = await stage.us();
    const body = { on: false, because: "I have to call a shop first" };
    await mike.call(flipSwitch, { params: { key: "send_payouts" }, body });
    stage.outside.payments.move("payment", "pi_nobody_knows", 1234);
    await stage.given.clock({ to: "2027-04-16T10:05:00Z" });
    const settled = { params: { day: "2027-04-15" }, body: { note: "Paid by hand at Stripe", book: true } };
    expect(await (await stage.us()).call(settleBooks, settled)).toEqual({ payoutsGoOn: false });
    expect(await payoutsAreOn()).toBe(false);
  });

  it("a dispute about a bag that is still in the shop: nobody writes about a pickup that never was", async () => {
    const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "ready" });
    await stage.given.dispute({ number });
    const mail = (await stage.given.mails({ to: ANA })).find((m) => m.template === "card_dispute");
    expect(mail?.text).toContain("It is still with you. We answer the bank.");
    expect(mail?.text).not.toContain("the name of the pickup");
  });

  it("they had all of it back already, and ask their bank as well: nobody looks for proof of a pickup", async () => {
    const { browser, email } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await browser.call(cancelOrder, { params: { number } });
    await stage.given.dispute({ number });
    const mail = (await stage.given.mails({ to: ANA })).find((m) => m.template === "card_dispute");
    expect(mail?.text).toContain(
      `The bank asks about the payment for order ${number}. All of the money had gone`,
    );
    expect(mail?.text).not.toContain("proof");
  });

  it("a dispute: the money is gone at once, the shop has nothing to do, and we hear when the bank's day comes", async () => {
    const { number } = await stage.given.order({ email: "dana@example.com", lines: [{ coffee: GUJI }] });
    await stage.given.until({ number, status: "handed_over" });
    const checkout = await stage.world.db
      .selectFrom("checkout as c")
      .innerJoin("orders as o", "o.checkout_id", "c.id")
      .select(["c.stripe_payment_intent_id", "c.total_cents"])
      .where("o.number", "=", number)
      .executeTakeFirstOrThrow();
    const disputeId = stage.outside.payments.disputed(checkout.stripe_payment_intent_id ?? "", {
      answerDays: 7,
    });
    await stage.settle();
    const total = checkout.total_cents;
    expect(await sums(disputeId)).toEqual({ stripe_clearing: -total - 1500, dispute_costs: total + 1500 });
    const [mail] = await stage.given.mails({ to: ANA });
    expect(mail?.template).toBe("card_dispute");
    expect(mail?.text).toContain(`The bank asks for proof that order ${number} was picked up.`);
    expect(mail?.text).toContain("your payout does not change");
    expect(rung()).toEqual([{ title: "A customer went to their bank", loud: false }]);

    // The same news once more changes nothing.
    stage.outside.payments.tell({ kind: "dispute", disputeId });
    await stage.settle();
    expect(rung()).toHaveLength(1);
    expect((await sums(disputeId)).dispute_costs).toBe(total + 1500);

    const today = stage.outside.clock.now().toISOString().slice(0, 10);
    const later = (n: number) => new Date(Date.parse(`${today}T14:15:00Z`) + n * 86_400_000).toISOString();
    await stage.given.clock({ to: later(2) });
    expect(rung()).toHaveLength(1);
    await stage.given.clock({ to: later(5) });
    expect(rung().at(-1)).toEqual({ title: "A bank waits for our proof", loud: false });
    await stage.given.clock({ to: later(7) });
    expect(rung().at(-1)).toEqual({ title: "Last day to answer a bank", loud: true });

    stage.outside.payments.bankDecides(disputeId, "won");
    await stage.settle();
    expect(rung().at(-1)).toEqual({ title: "The bank believed us", loud: false });
    // The fee does not come back.
    expect(await sums(disputeId)).toEqual({ stripe_clearing: -1500, dispute_costs: 1500 });
    await stage.given.clock({ to: later(9) });
    expect((await days()).flatMap((d) => d.differences)).toEqual([]);
    expect(rung().at(-1)).toEqual({ title: "The bank believed us", loud: false });
  });
});
