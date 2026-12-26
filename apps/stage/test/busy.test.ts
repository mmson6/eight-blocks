import {
  getLedger,
  getOrder,
  getOurDay,
  getOurMoney,
  getOurProblem,
  getOurQuality,
  getPayment,
  getPayments,
  getPayouts,
  getQuality,
  getShopOrder,
  getStatement,
  getToday,
  listOrders,
  listOurProblems,
  listPayments,
  listShopOrders,
  listShopProblems,
} from "@hereabouts/contracts";
import { sql } from "kysely";
import { afterEach, describe, expect, it } from "vitest";
import { type Crowd, gather } from "./crowd";
import { adminUrl, type StageForTest, startStage } from "./harness";

// A busy month. Customers, three shops, the mail, the banks, our own people and the timed jobs all act in the same moment, again and
// again (`crowd.ts`). Then everybody goes away, and the clock alone has to bring every order and every cent to an end.
//
// The same number throws the dice in the same way, though not in the same order. For a longer one:
// BUSY_SEED=7 BUSY_ROUNDS=90 BUSY_PEOPLE=30 BUSY_TELL=1 pnpm vitest run test/busy.test.ts

const SEED = Number(process.env.BUSY_SEED ?? 415);
const ROUNDS = Number(process.env.BUSY_ROUNDS ?? 40);
const PEOPLE = Number(process.env.BUSY_PEOPLE ?? 12);
/** Longer than every hold, question and second try. */
const QUIET_DAYS = 100;

describe.skipIf(!adminUrl)("a busy month", () => {
  let stage: StageForTest;
  let crowd: Crowd;
  afterEach(() => stage.close());

  const rows = async (query: ReturnType<typeof sql>) =>
    (await query.execute(stage.world.db)).rows as Record<string, unknown>[];
  const nothingBroke = async (when: string) => {
    const all = [...crowd.broke, ...stage.problems];
    if (process.env.BUSY_TELL && all.length > 0) {
      const id = /message (\d+) \(/.exec(all.join(" "))?.[1];
      if (id) {
        const [m] = await rows(sql`select * from outbox where id = ${id}`);
        console.log(m);
        const refundId = (m?.payload as { about?: { refundId?: string } } | undefined)?.about?.refundId;
        if (refundId) {
          const about = sql`(select o.checkout_id from refund r join orders o on o.id = r.order_id where r.id = ${refundId})`;
          console.table(
            await rows(
              sql`select number, status, total_cents, stripe_payment_intent_id as pi, card_last4 from checkout where id = ${about}`,
            ),
          );
          console.table(
            await rows(sql`select o.number, o.status, o.fulfillment, o.total_cents, o.subtotal_cents, o.shipping_cents, o.tax_cents, o.discount_cents, o.points_cents, o.is_gift,
            (select string_agg(e.kind || coalesce('(' || e.note || ')', ''), ' ' order by e.id) from order_event e where e.order_id = o.id) as history from orders o where o.checkout_id = ${about}`),
          );
          console.table(
            await rows(sql`select r.id = ${refundId} as this, o.number, r.amount_cents, r.coffee_cents, r.shipping_cents, r.tax_cents, r.ours_cents, r.reason, r.status, r.created_by, r.stripe_refund_id, r.postage_payment_id, r.undoes_sale, r.created_at, r.look, r.problem_report_id
            from refund r join orders o on o.id = r.order_id where o.checkout_id = ${about} order by r.created_at`),
          );
          console.table(
            await rows(
              sql`select o.number, p.id, p.status, p.amount_cents, p.stripe_payment_intent_id, p.because, p.created_at, p.paid_at from postage_payment p join orders o on o.id = p.order_id where o.checkout_id = ${about}`,
            ),
          );
          console.log(
            stage.outside.payments.refunds.filter((r) => r.key === refundId || all.length > 0).slice(-12),
          );
        }
      }
    }
    expect(all, when).toEqual([]);
  };

  it("everybody presses everything at once, and every order and every cent comes to an end", {
    timeout: 1_700_000,
  }, async () => {
    stage = await startStage();
    crowd = await gather(stage, SEED, PEOPLE);
    const { dice, ask, people, team, mike } = crowd;
    for (let n = 1; n <= ROUNDS; n++) {
      await crowd.round();
      await nothingBroke(`round ${n}`);
      await stage.given.clock({ minutes: 60 * (1 + dice.upTo(8)) + dice.upTo(60) });
      await nothingBroke(`the hours after round ${n}`);
    }
    for (let day = 1; day <= QUIET_DAYS; day++) {
      await crowd.withoutThem();
      await stage.given.clock({ days: 1 });
      await nothingBroke(`day ${day} without them`);
    }
    const alarms = (await stage.given.alarms()).map((a) => a.key);
    if (process.env.BUSY_TELL) {
      console.log(
        [...crowd.heard]
          .sort()
          .map(([w, n]) => `${String(n).padStart(5)} ${w}`)
          .join("\n"),
      );
      console.log(alarms.join("\n"));
      console.table(
        await rows(sql`select a.code, r.slug, sum(p.amount_cents)::int as cents from posting p join account a on a.id = p.account_id
          left join roastery r on r.id = a.roastery_id group by 1, 2 order by 1, 2`),
      );
    }

    // Every order is over.
    expect(
      await rows(sql`select o.number, o.status, o.fulfillment, o.is_gift, o.waits_for_address, o.replaces_order_id is not null as new_bag,
          (select string_agg(e.kind, ' ' order by e.id) from order_event e where e.order_id = o.id) as history
        from orders o where o.status not in ('draft', 'fulfilled', 'expired', 'cancelled', 'refunded') and not o.is_test
        order by o.number`),
      "orders that never end",
    ).toEqual([]);
    expect(
      await rows(sql`select number, created_at from checkout where status <> 'paid'
        and created_at < ${new Date(stage.outside.clock.now().getTime() - 32 * 86_400_000)}`),
      "drafts that nobody deletes",
    ).toEqual([]);
    // Nothing waits: no refund, no message, no question, no payment.
    expect(
      await rows(sql`select o.number, r.status, r.amount_cents, r.reason from refund r join orders o on o.id = r.order_id
        where r.status = 'waiting' or (r.status = 'failed' and r.other_way_at is null) order by 1`),
      "refunds that never arrive",
    ).toEqual([]);
    expect(
      await rows(
        sql`select kind, payload, last_error from outbox where delivered_at is null and available_at < ${stage.outside.clock.now()}`,
      ),
    ).toEqual([]);
    expect(
      await rows(sql`select o.number, r.status, r.reason from problem_report r join orders o on o.id = r.order_id
        where r.status in ('waits_for_photo', 'waits_for_customer', 'waits_for_shop', 'calling', 'open', 'second_look') order by 1`),
      "reports that nobody answers",
    ).toEqual([]);
    expect(await rows(sql`select id, status from postage_payment where status = 'open'`)).toEqual([]);
    expect(
      await rows(sql`select id, status, amount_cents from payout where status in ('planned', 'failed')`),
    ).toEqual([]);
    // We owe no shop anything that no payout pays. The other way round is possible: what a shop owes us comes off the next one.
    expect(
      await rows(sql`select r.slug, a.code, -sum(p.amount_cents)::int as owed from posting p
        join account a on a.id = p.account_id join roastery r on r.id = a.roastery_id
        join journal_entry j on j.id = p.journal_entry_id
        where p.payout_id is null and a.code in ('roastery_payable', 'sales_tax_for_shops')
          and j.occurred_at < ${new Date(stage.outside.clock.now().getTime() - 45 * 86_400_000)}
        group by 1, 2 having sum(p.amount_cents) < 0`),
      "money of a shop that is in no payout",
    ).toEqual([]);

    // Our books say the same as the payment company, day by day, and nobody stopped the payouts.
    expect(await rows(sql`select day, differences from stripe_day where differences <> '[]'::jsonb`)).toEqual(
      [],
    );
    // These would say that something of ours did not work. All others are news.
    const ours = /^(books_differ|no_news|mistakes?|jobs?|worker|silent|plan_used_up|mail_comes_back)/;
    expect(alarms.filter((k) => ours.test(k))).toEqual([]);

    // Every page opens, whatever has happened to an order: for whoever bought it, for the shop, and for us.
    for (const p of people) {
      if (!p.isGuest) await ask(p.browser, listOrders, { query: {} });
      for (const number of p.numbers) {
        const page = await ask(p.browser, getOrder, { params: { number } });
        expect(page.status, `${number} for ${p.name}`).toBe(200);
        await ask(p.browser, getPayments, { params: { number } });
      }
    }
    const all = (await rows(sql`select o.number, r.slug from orders o join roastery r on r.id = o.roastery_id
      where o.status <> 'draft' and not o.is_test`)) as { number: string; slug: string }[];
    for (const w of team.filter((x) => x.isOwner)) {
      const params = { shop: w.shop };
      await ask(w.browser, getToday, { params });
      await ask(w.browser, getQuality, { params });
      await ask(w.browser, listShopProblems, { params });
      for (const show of ["open", "today", "next", "waiting", "to_ship", "done"] as const)
        await ask(w.browser, listShopOrders, { params, query: { show } });
      for (const o of all.filter((x) => x.slug === w.shop)) {
        const page = await ask(w.browser, getShopOrder, { params: { ...params, number: o.number } });
        expect(page.status, `${o.number} for ${w.shop}`).toBe(200);
      }
      const { body } = await ask(w.browser, getPayouts, { params, query: {} });
      for (const p of body.payouts) {
        const statement = (await ask(w.browser, getStatement, { params: { ...params, id: p.id } })).body;
        // The total is the deposit, to the cent, and the lines make the total.
        const lines = [...statement.orders, ...statement.others].reduce((n, l) => n + l.cents, 0);
        expect(lines + statement.taxCents, `the statement of ${w.shop} until ${p.until}`).toBe(p.cents);
      }
    }
    await ask(mike, getOurDay, {});
    await ask(mike, getOurMoney, { query: {} });
    await ask(mike, getOurQuality, {});
    for (const month of ["2027-04", "2027-05", "2027-06"]) await ask(mike, getLedger, { query: { month } });
    await ask(mike, listPayments, { query: {} });
    for (const o of all) {
      const page = await ask(mike, getPayment, { params: { number: o.number } });
      expect(page.status, `${o.number} for us`).toBe(200);
    }
    for (const show of ["open", "closed"] as const)
      for (const p of (await ask(mike, listOurProblems, { query: { show } })).body.problems)
        await ask(mike, getOurProblem, { params: { id: p.id } });
    await nothingBroke("reading every page at the end");
  });
});
