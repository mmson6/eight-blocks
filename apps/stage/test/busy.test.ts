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
  /** Everything about the payment that an error is about. */
  const tellAbout = async (text: string) => {
    const message = /message (\d+) \(/.exec(text)?.[1];
    const [m] = message
      ? await rows(sql`select payload->'about' as about from outbox where id = ${message}`)
      : [];
    const about = (m?.about ?? {}) as { orderId?: string; refundId?: string };
    const number = /HB-\d+/.exec(text)?.[0] ?? null;
    const payment = sql`(select c.id from checkout c where 'HB-' || c.number = ${number}
      or c.id = (select checkout_id from orders where id = ${about.orderId ?? null}::uuid)
      or c.id = (select o.checkout_id from refund f join orders o on o.id = f.order_id where f.id = ${about.refundId ?? null}::uuid))`;
    const checkouts = await rows(
      sql`select id, number, status, total_cents, stripe_payment_intent_id as pi, card_last4, created_at, paid_at from checkout where id in ${payment}`,
    );
    console.table(checkouts);
    for (const { id } of checkouts) console.log(stage.outside.payments.storiesOf(String(id)).join("\n"));
    console.table(
      await rows(sql`select o.number, o.status, o.fulfillment as get, o.subtotal_cents as coffee, o.discount_cents as off, o.points_cents as points, o.shipping_cents as post,
        o.tax_cents as tax, o.total_cents as total, o.fee_cents as fee, o.is_gift as gift, o.waits_for_address as waits,
        (select string_agg(e.kind || coalesce('(' || e.note || ')', ''), ' ' order by e.id) from order_event e where e.order_id = o.id) as history
      from orders o where o.checkout_id in ${payment} order by o.number`),
    );
    console.table(
      await rows(sql`select o.number, f.id, f.amount_cents as amount, f.coffee_cents as coffee, f.ours_cents as ours, f.tax_cents as tax, f.shipping_cents as post, f.reason, f.status,
        f.created_by as by, f.undoes_sale as undoes, f.look, f.postage_payment_id is not null as later, f.created_at as at
      from refund f join orders o on o.id = f.order_id where o.checkout_id in ${payment} order by f.created_at`),
    );
    console.table(
      await rows(sql`select o.number, p.because, p.status, p.amount_cents as amount, p.created_at as at
      from postage_payment p join orders o on o.id = p.order_id where o.checkout_id in ${payment} order by p.created_at`),
    );
  };
  /** A payment that our books do not know. */
  const tellWhatDiffers = async (text: string) => {
    for (const [ref] of text.matchAll(/pi_\d+/g)) {
      const about = (await stage.outside.payments.state(ref)).about as Record<string, string>;
      console.log(ref, about, await stage.outside.payments.tries(ref));
      console.table(
        await rows(sql`select c.id, c.number, c.status, c.stripe_payment_intent_id as pi, c.total_cents as total, c.created_at as at, c.paid_at,
            (select count(*) from orders o where o.checkout_id = c.id)::int as orders
          from checkout c where c.id = ${about.checkoutId ?? null}::uuid`),
      );
      console.table(
        await rows(sql`select t.id, t.status, t.because, t.planned_on, t.roast_on, t.charge_at, t.checkout_id, t.order_id, s.status as regular
          from subscription_turn t join subscription s on s.id = t.subscription_id
          where s.id in (select x.subscription_id from subscription_turn x where x.id = ${about.turnId ?? null}::uuid)
          order by t.planned_on`),
      );
      console.table(
        await rows(sql`select p.*, o.number, o.status as order_is from postage_payment p join orders o on o.id = p.order_id
          where p.id = ${about.postagePaymentId ?? null}::uuid or p.stripe_payment_intent_id = ${ref}`),
      );
    }
  };
  const nothingBroke = async (when: string) => {
    // The line to the payment company breaks on purpose. Everything else is a mistake of ours.
    const ours = stage.problems.filter((p) => !p.includes("HelperSilent"));
    const all = [...crowd.broke, ...ours];
    if (process.env.BUSY_TELL && all.length > 0) await tellAbout(all.join(" "));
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
    await crowd.leave();
    for (let day = 1; day <= QUIET_DAYS; day++) {
      await crowd.withoutThem();
      await stage.given.clock({ days: 1 });
      await nothingBroke(`day ${day} without them`);
    }
    const alarms = (await stage.given.alarms()).map((a) => a.key);
    if (process.env.BUSY_TELL) {
      const heard = [...crowd.heard].sort().map(([w, n]) => `${String(n).padStart(5)} ${w}`);
      // Not through the console: that is hidden when everything went well.
      process.stdout.write(`${heard.join("\n")}\n`);
      console.log(alarms.join("\n"));
      console.table(
        await rows(sql`select a.code, r.slug, sum(p.amount_cents)::int as cents from posting p join account a on a.id = p.account_id
          left join roastery r on r.id = a.roastery_id group by 1, 2 order by 1, 2`),
      );
    }

    // Our books say the same as the payment company, day by day, and nobody stopped the payouts.
    const differ = await rows(sql`select day, differences from stripe_day where differences <> '[]'::jsonb`);
    if (process.env.BUSY_TELL) await tellWhatDiffers(JSON.stringify(differ));
    expect(differ).toEqual([]);
    // These would say that something of ours did not work. All others are news.
    const ours = /^(books_differ|no_news|mistakes?|jobs?|worker|silent|plan_used_up|mail_comes_back)/;
    expect(alarms.filter((k) => ours.test(k))).toEqual([]);

    // Every order is over.
    expect(
      await rows(sql`select o.number, o.status, o.placed_at, o.roast_date, o.fulfillment, o.is_gift, o.waits_for_address,
          o.replaces_order_id is not null as new_bag,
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
    // Cafés and offices: every promise went out or ended, and nobody is in the middle of paying.
    expect(
      await rows(sql`select number, status, kind, roast_on, goes_out_on from wholesale_order
        where status in ('asked', 'placed') order by number`),
      "orders of businesses that never end",
    ).toEqual([]);
    expect(
      await rows(sql`select 'checkout' as what, id from checkout where paying_since is not null
        union all select 'invoice', id from wholesale_bill where paying_since is not null or status = 'on_its_way' and roastery_id is null`),
      "payments in the air",
    ).toEqual([]);
    // An invoice that is paid here was paid with exactly what stands on it, and each delivery stands on one invoice.
    expect(
      await rows(sql`
        with stands as (
          select b.id, b.number, b.payment_id,
            (select coalesce(sum(o.coffee_cents + o.tax_cents), 0) from wholesale_order o where o.bill_id = b.id)
            - (select coalesce(sum(c.coffee_cents + c.tax_cents), 0) from wholesale_credit c where c.bill_id = b.id) as cents
          from wholesale_bill b where b.status = 'paid' and b.roastery_id is null)
        select s.number, s.cents::int, (select coalesce(sum(p.amount_cents), 0)::int from posting p
            join journal_entry j on j.id = p.journal_entry_id join account a on a.id = p.account_id
          where j.kind = 'invoice_paid' and j.ref = s.payment_id and a.code = 'stripe_clearing') as paid
        from stands s where s.cents <> (select coalesce(sum(p.amount_cents), 0) from posting p
            join journal_entry j on j.id = p.journal_entry_id join account a on a.id = p.account_id
          where j.kind = 'invoice_paid' and j.ref = s.payment_id and a.code = 'stripe_clearing')`),
      "invoices that were not paid with what stands on them",
    ).toEqual([]);
    expect(
      await rows(sql`select o.number from wholesale_order o left join wholesale_bill b on b.id = o.bill_id
        where o.status = 'out' and o.kind <> 'sample' and o.coffee_cents > 0 and (b.id is null or b.status = 'void'
          and not exists (select 1 from wholesale_credit c where c.order_id = o.id))`),
      "deliveries that nobody pays",
    ).toEqual([]);
    // What was charged for an order is what stands on it.
    expect(
      await rows(sql`select c.number, c.total_cents, sum(o.total_cents)::int as orders from checkout c join orders o on o.checkout_id = c.id
        where c.status = 'paid' and o.replaces_order_id is null group by c.id having sum(o.total_cents) <> c.total_cents`),
      "checkouts that do not add up",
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
        if (process.env.BUSY_TELL && lines !== p.cents) {
          console.table(
            await rows(sql`select o.number, j.kind, -l.amount_cents::int as line, o.subtotal_cents - o.fee_cents - t.card_fee_cents as shown,
                o.subtotal_cents as price, o.fee_cents as fee, t.card_fee_cents as card, t.amount_cents as transfer, o.discount_cents, o.points_cents,
                (select string_agg(e.kind || coalesce('(' || e.note || ')', ''), ' ' order by e.id) from order_event e where e.order_id = o.id) as history
              from posting l join journal_entry j on j.id = l.journal_entry_id left join orders o on o.id = j.order_id
              left join order_transfer t on t.order_id = o.id where l.payout_id = ${p.id}::uuid order by o.number, j.occurred_at`),
          );
          console.table(statement.others);
        }
        expect(lines, `the statement of ${w.shop} until ${p.until}`).toBe(p.cents);
      }
    }
    await crowd.showPasskey();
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
