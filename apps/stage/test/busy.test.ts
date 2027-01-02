import {
  decideReport,
  deleteAccount,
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
} from "@eightblocks/contracts";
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
    const number = /EB-\d+/.exec(text)?.[0] ?? null;
    const report = /problem_report_id\)=\(([0-9a-f-]{36})/.exec(text)?.[1] ?? null;
    const payment = sql`(select c.id from checkout c where 'EB-' || c.number = ${number}
      or c.id = (select checkout_id from orders where id = ${about.orderId ?? null}::uuid)
      or c.id = (select o.checkout_id from problem_report b join orders o on o.id = b.order_id where b.id = ${report}::uuid)
      or c.id = (select o.checkout_id from refund f join orders o on o.id = f.order_id where f.id = ${about.refundId ?? null}::uuid))`;
    const checkouts = await rows(
      sql`select id, number, status, total_cents, stripe_payment_intent_id as pi, card_last4, created_at, paid_at from checkout where id in ${payment}`,
    );
    console.table(checkouts);
    for (const { id } of checkouts) console.log(stage.outside.payments.storiesOf(String(id)).join("\n"));
    console.table(
      await rows(sql`select o.number, o.status, o.fulfillment as get, o.subtotal_cents as coffee, o.discount_cents as off, o.points_cents as points, o.shipping_cents as post,
        o.tax_cents as tax, o.total_cents as total, o.fee_cents as fee, o.is_gift as gift, o.waits_for_address as waits,
        (select string_agg(e.kind || coalesce('(' || e.note || ')', '') || ' ' || to_char(e.occurred_at, 'MM-DD HH24:MI:SS'), ', ' order by e.id) from order_event e where e.order_id = o.id) as history
      from orders o where o.checkout_id in ${payment} order by o.number`),
    );
    console.table(
      await rows(sql`select o.number, i.id, i.name_snapshot as coffee, i.quantity as bags, i.money_back_bags as paid_back, i.left_out_bags as without, i.instead_of_id as instead_of
      from order_item i join orders o on o.id = i.order_id where o.checkout_id in ${payment} order by o.number, i.id`),
    );
    console.table(
      await rows(sql`select o.number, f.id, f.amount_cents as amount, f.coffee_cents as coffee, f.ours_cents as ours, f.tax_cents as tax, f.shipping_cents as post, f.reason, f.status,
        f.created_by as by, f.undoes_sale as undoes, f.look, f.postage_payment_id is not null as later, f.created_at as at
      from refund f join orders o on o.id = f.order_id where o.checkout_id in ${payment} order by f.created_at`),
    );
    console.table(
      await rows(sql`select o.number, b.id, b.reason, b.status, b.wants, b.decided_by, b.amount_cents as amount, b.created_at as at, b.decided_at, b.second_look_at
      from problem_report b join orders o on o.id = b.order_id where o.checkout_id in ${payment} order by b.created_at`),
    );
    console.table(
      await rows(sql`select o.number, c.kind, c.options, c.default_option, c.chosen, c.created_at as at, c.answer_by, c.chosen_at
      from order_choice c join orders o on o.id = c.order_id where o.checkout_id in ${payment} order by c.created_at`),
    );
    console.table(
      await rows(sql`select o.number, p.because, p.status, p.amount_cents as amount, p.created_at as at
      from postage_payment p join orders o on o.id = p.order_id where o.checkout_id in ${payment} order by p.created_at`),
    );
  };
  /** Tables of ours with a row in which this stands. */
  const whoKnows = async (pattern: string) => {
    const tables =
      await rows(sql`select c.relname as name from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p') order by 1`);
    const found: string[] = [];
    for (const { name } of tables) {
      const hits = await rows(
        sql`select t::text as line from ${sql.table(String(name))} t where t::text ~* ${pattern} limit 3`,
      );
      found.push(...hits.map((h) => `${name}: ${String(h.line).slice(0, 300)}`));
    }
    return found;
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
  /** What one of us hears who tries to answer a report now. */
  const tellWhoAnswers = async () => {
    const { ask, mike, showPasskey, heard } = crowd;
    await showPasskey();
    const list = await ask(mike, listOurProblems, { query: {} });
    console.log(JSON.stringify(list).slice(0, 2000));
    for (const { id } of crowd.isFine(list) ? list.body.problems : []) {
      console.log(JSON.stringify(await ask(mike, getOurProblem, { params: { id } })));
      const body = { does: "no" as const, pays: "platform" as const, answer: "We looked at it." };
      console.log(JSON.stringify(await ask(mike, decideReport, { params: { id }, body })));
    }
    console.log(
      [...heard]
        .sort()
        .map(([w, n]) => `${String(n).padStart(5)} ${w}`)
        .join("\n"),
    );
  };
  /**
   * There should be none of these. What is found is told at once and in whole: the same dice fall the next time, but not in the same order, and
   * then perhaps everything goes well.
   */
  const none = async (what: string, query: ReturnType<typeof sql>) => {
    const found = await rows(query);
    if (found.length === 0) return;
    const text = JSON.stringify(found);
    await tellAbout(text).catch(console.error);
    if (what.startsWith("reports")) await tellWhoAnswers().catch(console.error);
    throw new Error(`${what}: ${text}`);
  };
  /** An order that somebody still waits for, and nothing in it is still to come. */
  const nothingInIt = (when: string) =>
    none(
      `${when}: orders with nothing in them`,
      sql`select o.number, o.status, (select string_agg(e.kind, ' ' order by e.id) from order_event e where e.order_id = o.id) as history
      from orders o where o.status in ('placed', 'scheduled', 'roasted', 'ready') and not o.is_test and not exists (
        select 1 from order_item i where i.order_id = o.id and i.quantity > i.money_back_bags
          + coalesce((select sum(n.quantity) from order_item n where n.instead_of_id = i.id), 0))`,
    );
  const nothingBroke = async (when: string) => {
    // The line to the payment company breaks on purpose. Everything else is a mistake of ours.
    const ours = stage.problems.filter((p) => !p.includes("HelperSilent"));
    const all = [...crowd.broke, ...ours];
    // Whatever goes wrong with the telling, what is wrong with the month matters more.
    if (process.env.BUSY_TELL && all.length > 0) await tellAbout(all.join(" ")).catch(console.error);
    // In words, because a report of a whole run cuts a list down to its length.
    if (all.length > 0) throw new Error(`${when}: ${all.join("\n")}`);
    await nothingInIt(when);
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
    // What lies at a bank waits for it, and a bank takes longer than all of this.
    await crowd.lastWordOfTheBanks();
    for (let day = 1; day <= QUIET_DAYS; day++) {
      await crowd.withoutThem();
      // Twelve hours and twelve hours. Whole days would all have the same hour, and what waits for the morning might never see one.
      for (const half of ["", "and a half "]) {
        await stage.given.clock({ minutes: 720 });
        await nothingBroke(`day ${day} ${half}without them`);
      }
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
    await none(
      "orders that never end",
      sql`select o.number, o.status, o.placed_at, o.roast_date, o.fulfillment, o.is_gift, o.waits_for_address,
          o.replaces_order_id is not null as new_bag,
          (select string_agg(e.kind, ' ' order by e.id) from order_event e where e.order_id = o.id) as history,
          o.hold_until::text as held,
          (select string_agg(p.reason || ' ' || p.status, ', ') from problem_report p where p.order_id = o.id) as reports,
          (select string_agg(c.kind || ' ' || coalesce(c.chosen, 'open'), ', ') from order_choice c where c.order_id = o.id) as choices,
          (select string_agg(concat_ws(' ', s.kind, 'told', s.told_at::date, 'by', s.choose_by, 'again', s.reopened_at::date, coalesce(b.choice, 'open')), ', ')
           from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id where b.order_id = o.id) as stops
        from orders o where o.status not in ('draft', 'fulfilled', 'expired', 'cancelled', 'refunded') and not o.is_test
        order by o.number`,
    );
    await none(
      "drafts that nobody deletes",
      sql`select number, created_at from checkout where status <> 'paid'
        and created_at < ${new Date(stage.outside.clock.now().getTime() - 32 * 86_400_000)}`,
    );
    // Every day in the plan of a shop has its roast, unless the shop itself took it away.
    await none(
      "days without their roast",
      sql`select s.slug, d.day::date::text as on, r.status, r.off_because
        from roast_schedule x join roastery s on s.id = x.roastery_id
        cross join generate_series(${stage.outside.clock.now()}::date + 7, ${stage.outside.clock.now()}::date + 24, interval '1 day') as d (day)
        left join roast r on r.roastery_id = s.id and r.roast_on = d.day::date
        where s.status in ('active', 'paused') and x.every_weeks = 1 and extract(dow from d.day) = x.weekday
          and not exists (select 1 from closure c where c.roastery_id = s.id and d.day::date between c.starts_on and c.ends_on)
          and (r.id is null or r.off_because = 'not_planned')`,
    );
    // Points that somebody reads about as "on the way" arrive, or there were none left to come.
    await none(
      "points that never arrive",
      sql`select o.number, o.status, o.points_earned, o.fulfilled_at from orders o
        where o.status = 'fulfilled' and o.points_earned > 0 and o.points_arrived_at is null and not o.is_test
          and exists (select 1 from auth_user u where u.id = o.user_id)`,
    );
    // For each bag somebody got one thing at most, money or another bag, unless one of us wanted it so.
    await none(
      "bags that were settled twice",
      sql`select o.number, i.name_snapshot as coffee, i.quantity, i.money_back_bags as money,
          (select sum(n.quantity)::int from order_item n where n.instead_of_id = i.id) as again
        from order_item i join orders o on o.id = i.order_id
        where i.money_back_bags + coalesce((select sum(n.quantity) from order_item n where n.instead_of_id = i.id), 0) > i.quantity`,
    );
    // Cafés and offices: every promise went out or ended, and nobody is in the middle of paying.
    await none(
      "orders of businesses that never end",
      sql`select o.number, o.status, o.kind, o.gets_there, o.roast_on, o.goes_out_on, o.open_until, o.created_at, o.placed_at,
          o.asked_out_at, o.out_at, s.slug as shop, s.status as shop_is, a.status as account, r.status as roast, r.roast_on as roast_is_on
        from wholesale_order o join roastery s on s.id = o.roastery_id join wholesale_account a on a.id = o.account_id
        left join roast r on r.id = o.roast_id
        where o.status in ('asked', 'placed') order by o.number`,
    );
    await none(
      "payments in the air",
      sql`select 'checkout' as what, id from checkout where paying_since is not null
        union all select 'invoice', id from wholesale_bill where paying_since is not null or status = 'on_its_way' and roastery_id is null`,
    );
    // An invoice that is paid here was paid with exactly what stands on it, and each delivery stands on one invoice.
    await none(
      "invoices that were not paid with what stands on them",
      sql`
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
          where j.kind = 'invoice_paid' and j.ref = s.payment_id and a.code = 'stripe_clearing')`,
    );
    await none(
      "deliveries that nobody pays",
      sql`select o.number from wholesale_order o left join wholesale_bill b on b.id = o.bill_id
        where o.status = 'out' and o.kind <> 'sample' and o.coffee_cents > 0 and (b.id is null or b.status = 'void'
          -- What was taken off can come from an older delivery.
          and (select sum(x.coffee_cents + x.tax_cents) from wholesale_order x
              where x.bill_id = b.id and x.roastery_id = o.roastery_id)
            <> (select coalesce(sum(c.coffee_cents + c.tax_cents), 0) from wholesale_credit c
              where c.bill_id = b.id and c.roastery_id = o.roastery_id))`,
    );
    // A label that was given back has cost nobody anything, and each other one what stands on it and what the mail has measured since.
    await none(
      "labels that do not add up",
      sql`select o.number, s.id, s.status, s.postage_cents as price, coalesce(c.more, 0)::int as more, sum(p.amount_cents)::int as paid
        from shipment s join orders o on o.id = s.order_id join journal_entry j on j.ref = s.id::text
        join posting p on p.journal_entry_id = j.id join account a on a.id = p.account_id and a.code = 'our_bank'
        left join (select shipment_id, sum(amount_cents) as more from postage_correction group by 1) c on c.shipment_id = s.id
        group by o.number, s.id, c.more
        having -sum(p.amount_cents) <>
          case when s.status = 'cancelled' and s.used_anyway_at is null then 0 else s.postage_cents end + coalesce(c.more, 0)`,
    );
    // Nobody has bought two for one box, and what they gave back is what we gave back.
    const ofOurs = await rows(
      sql`select label_ref as ref from shipment
        where tracking_number is not null and (status <> 'cancelled' or used_anyway_at is not null) order by 1`,
    );
    const { bought } = stage.outside.labels;
    expect(
      bought
        .filter((l) => !l.cancelled)
        .map((l) => l.ref)
        .sort(),
      "labels that are paid at the label service",
    ).toEqual(ofOurs.map((r) => r.ref));
    // What was charged for an order is what stands on it.
    await none(
      "checkouts that do not add up",
      sql`select c.number, c.total_cents, sum(o.total_cents)::int as orders from checkout c join orders o on o.checkout_id = c.id
        where c.status = 'paid' and o.replaces_order_id is null group by c.id having sum(o.total_cents) <> c.total_cents`,
    );

    // Nothing waits: no refund, no message, no question, no payment.
    await none(
      "refunds that never arrive",
      sql`select o.number, r.status, r.amount_cents, r.reason from refund r join orders o on o.id = r.order_id
        where r.status = 'waiting' or (r.status = 'failed' and r.other_way_at is null) order by 1`,
    );
    await none(
      "messages that nobody sends",
      sql`select kind, payload, last_error from outbox where delivered_at is null and available_at < ${stage.outside.clock.now()}`,
    );
    await none(
      "reports that nobody answers",
      sql`select o.number, r.status, r.reason from problem_report r join orders o on o.id = r.order_id
        where r.status in ('waits_for_photo', 'waits_for_customer', 'waits_for_shop', 'calling', 'open', 'second_look') order by 1`,
    );
    await none("postage that nobody pays", sql`select id, status from postage_payment where status = 'open'`);
    await none(
      "payouts that never leave",
      sql`select id, status, amount_cents from payout where status in ('planned', 'failed')`,
    );
    // We owe no shop anything that no payout pays. The other way round is possible: what a shop owes us comes off the next one.
    await none(
      "money of a shop that is in no payout",
      sql`select r.slug, a.code, -sum(p.amount_cents)::int as owed from posting p
        join account a on a.id = p.account_id join roastery r on r.id = a.roastery_id
        join journal_entry j on j.id = p.journal_entry_id
        where p.payout_id is null and a.code in ('roastery_payable', 'sales_tax_for_shops')
          and j.occurred_at < ${new Date(stage.outside.clock.now().getTime() - 45 * 86_400_000)}
        group by 1, 2 having sum(p.amount_cents) < 0`,
    );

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
    for (const w of team.filter((x) => x.isOwner && x.shop !== crowd.gone())) {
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

    // At last everybody deletes their account. The amounts stay, except the points that nobody can use anymore, and nothing says whose they were.
    // The sales tax of a month goes to a shop two weeks after it, also when everybody has left. It is out of our books and out of the bank.
    const books = () =>
      rows(sql`select case when a.code in ('sales_tax_for_shops', 'stripe_clearing') then 'bank' else a.code end as code,
          sum(p.amount_cents)::int as cents
        from posting p join account a on a.id = p.account_id
        where a.code not in ('points_liability', 'promo_expense') group by 1 order by 1`);
    const before = await books();
    for (const p of people.filter((x) => !x.isGuest)) {
      const gone = await ask(p.browser, deleteAccount, { body: { because: null } });
      expect(gone.status, `${p.name} deletes the account`).toBe(200);
    }
    await stage.given.clock({ days: 16 });
    await nothingBroke("everybody has left");
    expect(await books()).toEqual(before);
    await none(
      "people who left, and are not forgotten",
      sql`select d.email, d.asked_at, o.number, o.status,
          (select string_agg(p.reason || ' ' || p.status, ', ') from problem_report p where p.order_id = o.id) as reports,
          (select string_agg(f.reason || ' ' || f.status || ' ' || f.created_at::date || coalesce(' came back ' || f.came_back_at::date, '')
             || coalesce(' other way ' || f.other_way_at::date, ''), ', ') from refund f where f.order_id = o.id) as refunds,
          (select string_agg(x.status, ', ') from bank_dispute x where x.checkout_id = c.id) as disputes,
          (select max(e.occurred_at) from order_event e where e.order_id = o.id) as last
        from account_deletion d left join customer k on k.email = d.email
          left join checkout c on c.customer_id = k.id and c.user_id is null left join orders o on o.checkout_id = c.id
        where d.done_at is null`,
    );
    const words = [
      ...crowd.formerly,
      ...people.filter((x) => !x.isGuest).flatMap((p) => [p.email, p.name, p.home.street]),
    ].map((w) => w.replaceAll(".", "[.]"));
    expect(await whoKnows(`\\m(${words.join("|")})\\M`), "tables that still know somebody").toEqual([]);
    await crowd.showPasskey();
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
