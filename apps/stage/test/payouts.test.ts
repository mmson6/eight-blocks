import {
  answerChoice,
  cancelOrder,
  getBank,
  getEverything,
  getPayouts,
  getPayoutYear,
  getStatement,
  getWork,
  openBankForm,
  sendPayoutAgain,
} from "@eightblocks/contracts";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminUrl, type Browser, type StageForTest, startStage } from "./harness";

// The money of a shop, from the books to its bank (Web 9.1, 9.2, 6.8, 5.13, 5.34, 5.77), over HTTP and on a real
// database. Today is Thursday, April 15, 2027. Bags roasted on Tuesday, April 20 are handed over on Wednesday, April 21.

const GUJI = "blue-door/ethiopia-guji-hambela";
const RWANDA = "blue-door/rwanda-nyamasheke";
const shop = "blue-door";
const params = { shop };
const ANA = "ana@bluedoorroasters.example";
/** Six in the morning on that Wednesday in Chicago, and a little. */
const WEDNESDAY = "2027-04-28T11:05:00Z";
/** Emails that can wait go out from seven on. */
const SEVEN = "2027-04-28T12:05:00Z";

describe.skipIf(!adminUrl)("the money of a shop", () => {
  let stage: StageForTest;
  beforeEach(async () => {
    stage = await startStage();
  });
  afterEach(async () => {
    expect(stage.problems).toEqual([]);
    await stage.close();
  });
  const as = async (who: string): Promise<Browser> => {
    const email = who.includes("@") ? who : `${who}@bluedoorroasters.example`;
    const { person } = await stage.given.signedIn({ email });
    return stage.browser().signIn(person);
  };
  /** Bought and handed over in the week of April 19. */
  const sold = async (name: string, coffee = GUJI, more: Record<string, unknown> = {}) => {
    const { number } = await stage.given.order({
      email: `${name.split(" ")[0]?.toLowerCase()}@example.com`,
      name,
      lines: [{ coffee }],
      ...more,
    });
    return number;
  };
  /** What the books say we still owe the shop. */
  const owed = async (): Promise<number> => {
    const { rows } = await sql<{ owed: number }>`
      select coalesce(-sum(p.amount_cents), 0)::int as owed from posting p
      join account a on a.id = p.account_id join roastery r on r.id = a.roastery_id
      where a.code = 'roastery_payable' and r.slug = ${shop}`.execute(stage.world.db);
    return rows[0]?.owed ?? 0;
  };

  it("a similar coffee that costs more: the statement has it in the price, and once", async () => {
    const { email, browser } = await stage.customer();
    const { number } = await stage.given.order({ email, lines: [{ coffee: GUJI }] });
    await stage.given.cannotMake({ number });
    await browser.call(answerChoice, { params: { number }, body: { option: "swap" } });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.clock({ to: "2027-05-05T11:30:00Z" });
    const ana = await as("ana");
    const { payouts } = await ana.call(getPayouts, { params, query: {} });
    const s = await ana.call(getStatement, { params: { ...params, id: payouts[0]?.id ?? "" } });
    expect(s.orders).toMatchObject([{ number, coffee: "Rwanda Nyamasheke, 12 oz", coffeeCents: 2300 }]);
    expect(s.others).toEqual([]);
    expect(s.orders[0]?.cents).toBe(payouts[0]?.cents);
    expect(payouts[0]?.otherCents).toBe(0);
  });

  it("a week leaves on Wednesday morning, and the statement is the deposit to the cent", async () => {
    const first = await sold("Dana Kim");
    const own = await sold("Priya Shah", RWANDA, { own: true });
    await stage.given.until({ number: first, status: "handed_over" });
    await stage.given.until({ number: own, status: "handed_over" });
    const again = await sold("Dana Kim", RWANDA);

    const ana = await as("ana");
    const before = await ana.call(getPayouts, { params, query: {} });
    expect(before.next).toMatchObject({ on: "2027-04-30", orders: 2, waiting: 1 });
    expect(before.payouts).toEqual([]);

    await stage.given.clock({ to: "2027-04-28T10:55:00Z" });
    expect(stage.outside.payouts.sent).toEqual([]);
    await stage.given.clock({ minutes: 31 });
    const [sent] = stage.outside.payouts.sent;
    expect(sent).toMatchObject({ accountId: "acct_blue-door", amount: before.next.cents, currency: "usd" });

    const after = await ana.call(getPayouts, { params, query: {} });
    expect(after.next).toMatchObject({ on: "2027-05-07", cents: 0, orders: 0, waiting: 1 });
    expect(after.payouts).toMatchObject([
      {
        from: "2027-04-19",
        until: "2027-04-25",
        orders: 2,
        cents: sent?.amount,
        state: { is: "sent" },
        arrivesOn: "2027-04-30",
      },
    ]);
    // The same stands in the file that she takes along when she sells the roastery, or stops.
    const { tables } = await ana.call(getEverything, { params });
    const inFile = (file: string) => tables.find((t) => t.file === file)?.rows ?? [];
    expect(inFile("payouts")).toEqual([
      ["coffee", "2027-04-19", "2027-04-25", sent?.amount, "2027-04-30", "sent"],
    ]);
    expect(inFile("orders-here").map((r) => [r[0], r[4], r[10]])).toEqual([
      [first, "done", "2027-04-30"],
      [own, "done", "2027-04-30"],
      [again, "open", null],
    ]);
    const id = after.payouts[0]?.id ?? "";
    const s = await ana.call(getStatement, { params: { ...params, id } });
    expect(s.orders.map((o) => [o.number, o.customer, o.kind])).toEqual([
      [first, "Dana K.", "first"],
      [own, "Priya S.", "yours"],
    ]);
    // Their own customer costs them no commission.
    expect(s.orders[1]?.commissionCents).toBe(0);
    const all = [...s.orders, ...s.others].reduce((sum, x) => sum + x.cents, 0);
    expect(all).toBe(sent?.amount);
    expect(
      s.payout.coffeeCents - s.payout.commissionCents - s.payout.cardFeesCents + s.payout.otherCents,
    ).toBe(all);
    // Only the order that nobody has yet is still open in the books.
    expect(await owed()).toBe(-((await stage.books(again)).roastery_payable ?? 0));

    // It arrives on Friday. The email goes out on Wednesday after seven, once, to those who see the money.
    await stage.given.clock({ to: SEVEN });
    await stage.given.payoutArrives({ id });
    expect((await ana.call(getPayouts, { params, query: {} })).payouts[0]?.state.is).toBe("paid");
    expect((await stage.mailsTo(ANA)).filter((t) => t === "payout_sent")).toHaveLength(1);
    expect(await stage.mailsTo("jamie@bluedoorroasters.example")).not.toContain("payout_sent");

    // Staff sees no money, and another shop nothing at all.
    expect((await (await as("jamie")).ask(getPayouts, { params, query: {} })).status).toBe(403);
    expect(
      (await (await as("theo@cedarandsons.example")).ask(getPayouts, { params, query: {} })).status,
    ).toBe(404);
    expect(
      (
        await (
          await as("theo@cedarandsons.example")
        ).ask(getStatement, { params: { shop: "cedar-and-sons", id } })
      ).status,
    ).toBe(404);
  });

  it("an accountant reads every amount and no name", async () => {
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.clock({ to: WEDNESDAY });
    const { person } = await stage.given.signedIn({ email: "books@example.com", name: "Kim Books" });
    await stage.world.run(sql`
      insert into roastery_member (roastery_id, user_id, role) select id, ${person.id}, 'accountant' from roastery where slug = ${shop}`);
    const kim = await stage.browser().signIn(person);
    const { payouts } = await kim.call(getPayouts, { params, query: {} });
    const s = await kim.call(getStatement, { params: { ...params, id: payouts[0]?.id ?? "" } });
    expect(s.orders).toMatchObject([{ number, customer: null }]);
    expect(JSON.stringify(s)).not.toContain("Dana");
    expect((await kim.ask(sendPayoutAgain, { params: { ...params, id: payouts[0]?.id ?? "" } })).status).toBe(
      403,
    );
    const year = await kim.call(getPayoutYear, { params: { ...params, year: 2027 } });
    expect(year.months.find((m) => m.month === "2027-04")).toMatchObject({
      orders: 1,
      toBankCents: s.payout.cents,
    });
    expect(year.months.find((m) => m.month === "2027-05")).toMatchObject({ orders: 0, toBankCents: 0 });
  });

  it("an order that was called off is no sale: no statement, no letter and no year speaks of it", async () => {
    const number = await sold("Dana Kim");
    const changed = await sold("Priya Shah");
    const { person } = await stage.given.signedIn({ email: "priya@example.com" });
    const priya = await stage.browser().signIn(person);
    expect(await priya.call(cancelOrder, { params: { number: changed } })).toMatchObject({
      refundCents: 1933,
    });
    // And one that the shop could not make.
    const missed = await sold("Lena Ortiz");
    await stage.given.cannotMake({ number: missed });
    await stage.given.clock({ days: 2 });
    await stage.given.until({ number, status: "handed_over" });
    const ana = await as("ana");
    expect((await ana.call(getPayouts, { params, query: {} })).next).toMatchObject({
      orders: 1,
      cents: 1674,
    });

    await stage.given.clock({ to: "2027-04-28T11:05:00Z" });
    await stage.given.clock({ to: "2027-04-28T12:05:00Z" });
    const letter = (await stage.given.mails({ to: ANA })).find((m) => m.template === "payout_sent");
    expect(letter?.text).toContain("Orders: 1");
    expect(letter?.text).toContain("Coffee sold: $22.00");
    expect(letter?.text).not.toContain("refunds");
    const { payouts } = await ana.call(getPayouts, { params, query: {} });
    expect(payouts[0]).toMatchObject({ orders: 1, coffeeCents: 2200, otherCents: 0, cents: 1674 });
    const s = await ana.call(getStatement, { params: { ...params, id: payouts[0]?.id ?? "" } });
    expect(s.orders.map((o) => o.number)).toEqual([number]);
    expect(s.others).toEqual([]);
    const year = await ana.call(getPayoutYear, { params: { ...params, year: 2027 } });
    expect(year.months.find((m) => m.month === "2027-04")).toMatchObject({ orders: 1, coffeeCents: 2200 });
  });

  it("a refund after the payout comes off the next one, and never below zero", async () => {
    const number = await sold("Dana Kim", GUJI, { lines: [{ coffee: GUJI, size: "2 lb" }] });
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.clock({ to: WEDNESDAY });
    const [first] = stage.outside.payouts.sent;
    // The shop pays for a bag that was wrong, after it had the money.
    await stage.given.report({ number, kind: "missing_bag", wants: "refund" });
    await stage.given.weDecide({ number, does: "refund", pays: "roastery" });
    const minus = await owed();
    expect(minus).toBeLessThan(0);
    const ana = await as("ana");
    expect((await ana.call(getPayouts, { params, query: {} })).next.cents).toBe(minus);

    await stage.given.clock({ to: "2027-05-05T11:05:00Z" });
    expect(stage.outside.payouts.sent).toHaveLength(1);

    const more = [];
    for (const name of ["Priya Shah", "Sam Park", "Lena Ortiz"]) more.push(await sold(name));
    for (const n of more) await stage.given.until({ number: n, status: "handed_over" });
    const now = stage.outside.clock.now().toISOString().slice(0, 10);
    expect(now).toBe("2027-05-12");
    await stage.given.clock({ to: "2027-05-19T11:05:00Z" });
    const second = stage.outside.payouts.sent[1];
    const { payouts } = await ana.call(getPayouts, { params, query: {} });
    const s = await ana.call(getStatement, { params: { ...params, id: payouts[0]?.id ?? "" } });
    expect(s.orders).toHaveLength(3);
    expect(s.others).toMatchObject([{ number, what: "refund" }]);
    expect(s.others[0]?.cents).toBe(minus);
    expect([...s.orders, ...s.others].reduce((sum, x) => sum + x.cents, 0)).toBe(second?.amount);
    expect(await owed()).toBe(0);
    expect(first?.amount).toBeGreaterThan(0);
  });

  it("the bank sends it back: a new bank gets it at once, or the owner presses", async () => {
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.shopBank({ shop, last4: "0000" });
    await stage.given.clock({ to: WEDNESDAY });
    const ana = await as("ana");
    const list = await ana.call(getPayouts, { params, query: {} });
    expect(list.payouts).toMatchObject([
      { state: { is: "failed", bankSays: "The bank account has been closed." } },
    ]);
    await stage.given.clock({ to: SEVEN });
    expect(await stage.mailsTo(ANA)).toContain("payout_failed");
    const id = list.payouts[0]?.id ?? "";
    expect((await (await as("mia")).ask(sendPayoutAgain, { params: { ...params, id } })).status).toBe(403);

    // News about a try that we have not written down yet comes too early, and they bring it again.
    const early = {
      kind: "payout",
      accountId: "",
      payoutId: "po_9",
      ourId: id,
      attempt: 2,
      status: "paid",
      note: null,
    };
    const message = () =>
      stage.browser().raw({
        method: "POST",
        url: "/v1/shop/webhooks/stripe",
        headers: { "stripe-signature": "fake" },
        body: { eventId: "evt_early", ...early },
      });
    expect((await message()).statusCode).toBe(409);

    // The same bank says no again. Then they change it, and nobody has to press anything.
    await ana.call(sendPayoutAgain, { params: { ...params, id } });
    await stage.settle();
    expect((await ana.call(getPayouts, { params, query: {} })).payouts[0]?.state.is).toBe("failed");
    await stage.given.shopBank({ shop, last4: "7741" });
    const after = await ana.call(getPayouts, { params, query: {} });
    expect(after).toMatchObject({ bankLast4: "7741", payouts: [{ state: { is: "sent" } }] });
    expect(new Set(stage.outside.payouts.sent.map((s) => s.amount)).size).toBe(1);
    expect((await ana.ask(sendPayoutAgain, { params: { ...params, id } })).code).toBe("too_late");
    // Paid once in the books, however often it was tried.
    expect(await owed()).toBe(0);
  });

  it("sales tax waits on its own, and comes on the second Friday after the time it is for", async () => {
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    const { sales_tax_for_shops: tax = 0 } = await stage.books(number);
    expect(tax).toBeLessThan(0);
    // April ends on a Friday. The second Friday of May is the 14th, and the money leaves two days before.
    await stage.given.clock({ to: "2027-05-12T10:55:00Z" });
    const taxes = () => stage.outside.payouts.sent.filter((s) => s.amount === -tax);
    expect(taxes()).toEqual([]);
    await stage.given.clock({ to: "2027-05-12T11:35:00Z" });
    expect(taxes()).toHaveLength(1);
    const ana = await as("ana");
    const list = await ana.call(getPayouts, { params, query: {} });
    expect(list.tax).toMatchObject({ from: "2027-04-01", until: "2027-04-30", cents: -tax });
    expect(list.payouts).toHaveLength(1);
  });

  it("a shop that files once a quarter gets its tax once a quarter, also when it filed each month until now", async () => {
    const taxOf = async () => {
      const number = await sold("Dana Kim");
      await stage.given.until({ number, status: "handed_over" });
      const { sales_tax_for_shops: tax = 0 } = await stage.books(number);
      return tax;
    };
    const tax = await taxOf();
    const sent = () => stage.outside.payouts.sent.filter((s) => s.amount === -tax);
    await stage.given.clock({ to: "2027-05-12T11:35:00Z" });
    expect(sent()).toHaveLength(1);
    await stage.given.taxForm({ shop, every: "quarter" });
    expect(await taxOf()).toBe(tax);
    await stage.given.clock({ to: "2027-06-09T11:35:00Z" });
    expect(sent()).toHaveLength(1);
    await stage.given.clock({ to: "2027-07-07T11:35:00Z" });
    expect(sent()).toHaveLength(2);
  });

  it("without a bank the money waits, we write twice, and after two weeks no new orders come", async () => {
    await stage.given.noBank({ shop });
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    const ana = await as("ana");
    const waiting = await owed();
    // Dana ordered on April 15, so the shop pauses 14 days later if nothing happens.
    expect(await ana.call(getBank, { params })).toMatchObject({
      ready: false,
      waitingCents: waiting,
      next: { by: "2027-04-27", arrives: "2027-04-30" },
      pausesOn: "2027-04-30",
    });
    await stage.given.clock({ to: WEDNESDAY });
    expect(stage.outside.payouts.sent).toEqual([]);
    // The first Friday, and the one after it.
    await stage.given.clock({ to: "2027-04-23T15:00:00Z" });
    await stage.given.clock({ to: "2027-04-30T15:00:00Z" });
    await stage.given.clock({ to: "2027-05-07T15:00:00Z" });
    const mails = await stage.mailsTo(ANA);
    expect(mails.filter((t) => t === "money_waits")).toHaveLength(2);
    expect(mails).toContain("orders_held");
    expect(await ana.call(getWork, { params })).toMatchObject({
      state: { is: "held", because: "bank_missing" },
    });

    const { secret } = await ana.call(openBankForm, { params });
    expect(secret).toContain("acct_");
    expect((await (await as("mia")).ask(openBankForm, { params })).status).toBe(403);
    await stage.given.shopBank({ shop });
    expect(await ana.call(getWork, { params })).toMatchObject({ state: { is: "open" } });
    expect(await ana.call(getBank, { params })).toMatchObject({ ready: true, last4: "2207" });
    await stage.given.clock({ to: "2027-05-12T11:35:00Z" });
    expect(stage.outside.payouts.sent[0]?.amount).toBe(waiting);
  });

  it("while payouts are switched off nothing leaves, and afterwards everything does once", async () => {
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    await stage.given.change({ table: "switch", where: { key: "send_payouts" }, set: { enabled: false } });
    await stage.given.clock({ to: WEDNESDAY });
    expect(stage.outside.payouts.sent).toEqual([]);
    await stage.given.change({ table: "switch", where: { key: "send_payouts" }, set: { enabled: true } });
    await stage.given.clock({ minutes: 31 });
    await stage.given.clock({ minutes: 31 });
    expect(stage.outside.payouts.sent).toHaveLength(1);
  });

  it("Stripe says no for a whole day: it leaves once it can, and the books know where the money is meanwhile", async () => {
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    const { payouts } = stage.outside;
    payouts.refuses = true;
    for (const to of ["28T11:26", "28T11:28", "28T11:34", "28T12:05", "28T14:06", "29T02:07", "29T14:08"])
      await stage.given.clock({ to: `2027-04-${to}:00Z` });
    expect(payouts.sent).toEqual([]);
    // It stands in the shop's account at Stripe already. So no difference stops the payouts of everybody else.
    const { rows } = await sql`select differences from stripe_day where differences <> '[]'`.execute(
      stage.world.db,
    );
    expect(rows).toEqual([]);
    expect(stage.outside.alarm.rang.map((a) => a.title)).toContain("A payout does not leave");
    payouts.refuses = false;
    for (const days of [1, 1]) await stage.given.clock({ days });
    expect(payouts.sent).toHaveLength(1);
    stage.problems.length = 0;
  });

  it("one that was written before the switch waits as long as it takes, and nobody calls that a mistake", async () => {
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    const turn = (enabled: boolean) =>
      stage.given.change({ table: "switch", where: { key: "send_payouts" }, set: { enabled } });
    // The job has written it down, and one of us presses the switch before the money leaves.
    await stage.given.clock({ to: "2027-04-28T10:55:00Z" });
    stage.outside.clock.set(WEDNESDAY);
    await stage.app.planPayouts();
    await turn(false);
    for (let day = 0; day < 3; day++) await stage.given.clock({ days: 1 });
    expect(stage.outside.payouts.sent).toEqual([]);
    const { rows } = await sql<{ attempts: number }>`
      select attempts from outbox where kind = 'payout' and delivered_at is null`.execute(stage.world.db);
    expect(rows).toEqual([{ attempts: 0 }]);
    await turn(true);
    await stage.given.clock({ minutes: 16 });
    expect(stage.outside.payouts.sent).toHaveLength(1);
  });

  it("on Friday evening nothing has left: the shop reads once that this is on us, and then that it leaves", async () => {
    const number = await sold("Dana Kim");
    await stage.given.until({ number, status: "handed_over" });
    const payouts = (on: boolean) =>
      stage.given.change({ table: "switch", where: { key: "send_payouts" }, set: { enabled: on } });
    const letters = async (template: string) =>
      (await stage.given.mails({ to: ANA })).filter((m) => m.template === template);
    await payouts(false);
    await stage.given.clock({ to: "2027-04-30T21:55:00Z" });
    expect(await letters("payout_late")).toEqual([]);
    await stage.given.clock({ to: "2027-04-30T22:30:00Z" });
    const [late] = await letters("payout_late");
    expect(late?.subject).toBe("Your payout for Apr 19 to 25 is late");
    expect(late?.text).toContain("Your money is safe.");
    await stage.given.clock({ to: "2027-05-01T16:00:00Z" });
    expect(await letters("payout_late")).toHaveLength(1);
    await payouts(true);
    await stage.given.clock({ minutes: 31 });
    expect(await letters("payout_sent")).toHaveLength(1);

    // A week in which everything goes well, and one in which nothing was sold.
    const next = await sold("Lee Park");
    await stage.given.until({ number: next, status: "handed_over" });
    for (const day of ["2027-05-07", "2027-05-14", "2027-05-21"])
      await stage.given.clock({ to: `${day}T22:30:00Z` });
    expect(await letters("payout_late")).toHaveLength(1);
  });
});
