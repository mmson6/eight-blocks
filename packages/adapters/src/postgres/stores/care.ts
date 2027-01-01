import {
  cents,
  KEEP_DAYS,
  type PostagePrices,
  type Reminders,
  type TaxRate,
  type Tidied,
  type Tidying,
} from "@eightblocks/core";
import { type RawBuilder, sql } from "kysely";
import type { Scoped } from "../actor";
import { dropLonely, IS_LONELY, knownCustomer } from "../customer";
import { REPORT_IS_OPEN } from "../open-matters";
import { asSystem } from "../roles";
import { forgetCheckouts } from "./forget";

export function postagePriceStore(trx: Scoped): PostagePrices {
  return {
    toAsk: (before) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select r.id from roastery r
          where r.ships and r.status in ('onboarding', 'active', 'paused')
            and not exists (select 1 from shipping_estimate e where e.roastery_id = r.id and e.looked_up_on > ${before})
          order by r.created_at`.execute(trx);
        return rows.map((r) => r.id);
      }),

    shop: (shopId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("roastery as r")
          .innerJoin("market as m", "m.id", "r.market_id")
          .innerJoin("listing as l", "l.roastery_id", "r.id")
          .select([
            "r.name",
            "r.ships",
            "l.street",
            "l.city",
            "l.region",
            "l.postal_code",
            "m.center_city",
            "m.center_region",
            "m.center_postal_code",
          ])
          .where("r.id", "=", shopId)
          .executeTakeFirst();
        if (!r?.ships || !r.street || !r.city || !r.postal_code || !r.center_postal_code) return null;
        const known = await trx
          .selectFrom("shipping_estimate")
          .select(["up_to_grams", "price_cents", "days_min", "days_max"])
          .where("roastery_id", "=", shopId)
          .orderBy("up_to_grams")
          .execute();
        const boxes = await trx
          .selectFrom("shop_box")
          .select([
            "up_to_grams as upToGrams",
            "length_in as length",
            "width_in as width",
            "height_in as height",
          ])
          .where("roastery_id", "=", shopId)
          .execute();
        return {
          shopId,
          boxes,
          from: {
            recipient: r.name,
            street: r.street,
            unit: null,
            city: r.city,
            region: r.region,
            postalCode: r.postal_code,
          },
          to: {
            recipient: "Eight Blocks",
            // Only the ZIP counts for the price.
            street: "1 Main St",
            unit: null,
            city: r.center_city ?? "",
            region: r.center_region ?? r.region,
            postalCode: r.center_postal_code,
          },
          known: known.map((k) => ({
            upToGrams: k.up_to_grams,
            cents: k.price_cents,
            daysMin: k.days_min,
            daysMax: k.days_max,
          })),
        };
      }),

    save: (shopId, prices, on) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("shipping_estimate").where("roastery_id", "=", shopId).execute();
        await trx
          .insertInto("shipping_estimate")
          .values(
            prices.map((p) => ({
              roastery_id: shopId,
              up_to_grams: p.upToGrams,
              price_cents: p.cents,
              days_min: p.daysMin,
              days_max: p.daysMax,
              looked_up_on: on,
            })),
          )
          .execute();
      }),
  };
}

export function reminderStore(trx: Scoped): Reminders {
  return {
    claimsToSend: (on) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("carrier_claim")
          .select(["id", "can_send_from as from", "send_until as until"])
          .where("sent_at", "is", null)
          .where("can_send_from", "<=", on)
          .where("send_until", ">=", on)
          .execute();
        return rows;
      }),

    towns: () =>
      asSystem(trx, async () => {
        const { rows: open } = await sql<{ region: string; town: string }>`
          select distinct l.region, l.city as town
          from roastery r join listing l on l.roastery_id = r.id
          where r.status in ('onboarding', 'active', 'paused') and l.city is not null`.execute(trx);
        const rates = await trx.selectFrom("sales_tax_rate").selectAll().execute();
        return {
          open,
          rates: rates.map(
            (r): TaxRate => ({
              region: r.region,
              town: r.town,
              kind: r.kind,
              rateBps: r.rate_bps,
              validFrom: r.valid_from,
              checkedOn: r.checked_on,
            }),
          ),
        };
      }),

    soldByState: (from, until) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ region: string; sold: number; line: number }>`
          with sold as (
            select o.roastery_id, o.subtotal_cents + o.shipping_cents as amount from orders o
            where not o.is_test and o.status not in ('draft', 'cancelled') and o.replaces_order_id is null
              and o.placed_at >= ${from} and o.placed_at < ${until}
            union all
            -- An office that pays us buys through us, too. Whoever pays the roaster does not, and a café sells it on.
            select o.roastery_id, o.coffee_cents from wholesale_order o join wholesale_bill b on b.id = o.bill_id
            where o.status = 'out' and b.roastery_id is null and o.tax_bps > 0
              and o.out_at >= ${from} and o.out_at < ${until})
          select l.region, sum(o.amount)::bigint as sold, t.line
          from sold o
          join listing l on l.roastery_id = o.roastery_id
          join lateral (select marketplace_from_cents as line from sales_tax_rule s
                        where s.region = l.region and s.valid_from <= ${until} order by s.valid_from desc limit 1) t on true
          group by 1, 3`.execute(trx);
        return rows.map((r) => ({ region: r.region, sold: cents(Number(r.sold)), line: cents(r.line) }));
      }),

    lastHoliday: () =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("carrier_holiday")
          .select("on_date")
          .orderBy("on_date", "desc")
          .limit(1)
          .executeTakeFirst();
        return row?.on_date ?? null;
      }),
  };
}

const NONE = { rows: 0, files: [] };

export function tidyStore(trx: Scoped): Tidying {
  const run = async (...queries: RawBuilder<unknown>[]) => {
    let rows = 0;
    for (const q of queries) rows += Number((await q.execute(trx)).numAffectedRows ?? 0);
    return { rows, files: [] as string[] };
  };
  /** Rows that name files. The names come back, so the files can go. */
  const withFiles = async (q: RawBuilder<{ files: string[] | null }>) => {
    const { rows } = await q.execute(trx);
    return { rows: rows.length, files: rows.flatMap((r) => (r.files ?? []).filter(Boolean)) };
  };
  const photos = (before: Date, isSafety: boolean) =>
    withFiles(sql`
      with old as (
        select id, photo_keys || roastery_photo_keys || second_photo_keys as files from problem_report
        where coalesce(decided_at, created_at) < ${before} and status not in ${REPORT_IS_OPEN}
          and (reason in ('bad_smell_or_mold', 'foreign_object', 'felt_ill')) = ${isSafety}
          and cardinality(photo_keys || roastery_photo_keys || second_photo_keys) > 0 limit 500)
      update problem_report p set photo_keys = '{}', roastery_photo_keys = '{}', second_photo_keys = '{}'
      from old where p.id = old.id returning old.files`);
  /** A shop that left, once this day is over for it. */
  const left = (before: Date) => sql`(
    select r.id from roastery r join roastery_notice n on n.roastery_id = r.id
    where r.status = 'offboarded' and n.withdrawn_at is null and n.last_order_on < ${before})`;

  /** Businesses with everything that hangs on them. The amounts stay in our books, without a name. */
  const forgetCompanies = async (which: RawBuilder<unknown>) => {
    const { rows } = await sql<{ id: string }>`
      select c.id from company c where ${which} limit 200 for update of c`.execute(trx);
    if (rows.length === 0) return NONE;
    const ids = sql`any (${rows.map((r) => r.id)}::uuid[])`;
    const papers = await withFiles(sql`
      select array[c.certificate_key] || array(
        select a.certificate_key from wholesale_account a where a.company_id = c.id) as files
      from company c where c.id = ${ids}`);
    await run(
      sql`delete from wholesale_credit where company_id = ${ids}`,
      sql`delete from wholesale_order where company_id = ${ids}`,
      sql`delete from wholesale_bill_part where bill_id in (select id from wholesale_bill where company_id = ${ids})`,
      sql`delete from wholesale_bill where company_id = ${ids}`,
      sql`delete from wholesale_regular where company_id = ${ids}`,
      sql`delete from wholesale_account where company_id = ${ids}`,
      sql`delete from company where id = ${ids}`,
    );
    return { rows: rows.length, files: [...new Set(papers.files)] };
  };

  const TIDY: Readonly<
    Record<Tidied, (before: Date, at: Date) => Promise<{ rows: number; files: readonly string[] }>>
  > = {
    names_on_orders: async (before, at) => {
      const { rows } = await sql<{ id: string }>`
        select id from checkout where paid_at < ${before} and forgotten_at is null order by paid_at limit 500`.execute(
        trx,
      );
      await forgetCheckouts(
        trx,
        rows.map((r) => r.id),
        at,
      );
      return { ...NONE, rows: rows.length };
    },
    papers_of_shops: async (before) => {
      const papers = await withFiles(sql`
        delete from roastery_license where roastery_id in ${left(before)} returning array[file_key] as files`);
      const rest = await run(
        sql`delete from details_check where roastery_id in ${left(before)}`,
        sql`delete from roastery_agreement where roastery_id in ${left(before)}`,
      );
      return { rows: papers.rows + rest.rows, files: papers.files };
    },
    checkouts_nobody_paid: async (before) => {
      const old = sql`(select id from checkout where status <> 'paid' and created_at < ${before})`;
      return run(
        sql`delete from promo_redemption where order_id in
              (select id from orders where status = 'draft' and checkout_id in ${old})`,
        sql`delete from orders where status = 'draft' and checkout_id in ${old}`,
        sql`delete from checkout c where c.id in ${old} and not exists (select 1 from orders o where o.checkout_id = c.id)`,
      );
    },
    guests_without_a_trace: (before) =>
      run(sql`delete from customer k where k.created_at < ${before} and ${IS_LONELY}`),
    stopped_regulars: (before) =>
      run(sql`delete from subscription where status = 'stopped' and stopped_at < ${before}`),
    codes: (before) =>
      run(
        // The sign-in library writes its times with the clock of the machine, so the machine is asked here, too.
        sql`delete from auth_verification where expires_at < now()`,
        sql`update listing_claim set code_hash = null where code_hash is not null and code_expires_at < ${before}`,
        sql`delete from order_access_token where expires_at < ${before}`,
      ),
    told_when: (before) => run(sql`delete from waitlist where notified_at < ${before}`),
    tell_me_when: (before) => run(sql`delete from waitlist where created_at < ${before}`),
    shop_news: (before) => run(sql`delete from announcement where sent_at < ${before}`),
    call_keys: (before) =>
      run(sql`delete from idempotency_key where request_hash <> '' and created_at < ${before}`),
    once_keys: (before) =>
      run(sql`delete from idempotency_key where request_hash = '' and created_at < ${before}`),
    messages: (before) =>
      run(
        sql`delete from outbox where delivered_at < ${before}`,
        sql`delete from message_sent where created_at < ${before}`,
      ),
    problem_photos: (before) => photos(before, false),
    safety_photos: (before) => photos(before, true),
    questions: (before) => run(sql`delete from support_thread where last_line_at < ${before}`),
    page_views: (before) =>
      run(
        sql`insert into listing_day (listing_id, day, kind, people)
            select e.listing_id, (e.occurred_at at time zone m.timezone)::date, e.kind,
                   count(distinct coalesce(e.visitor_key, e.id::text))
            from listing_event e join market m on m.id = e.market_id
            where e.occurred_at < ${before} group by 1, 2, 3
            on conflict (listing_id, day, kind) do update set people = listing_day.people + excluded.people`,
        sql`delete from listing_event where occurred_at < ${before}`,
      ),
    // A tablet of the shop stays until somebody signs it out.
    phones: (before) =>
      run(sql`delete from device d where last_seen_at < ${before}
                and not exists (select 1 from shop_device s where s.user_id = d.user_id)`),
    arrivals: (before) => run(sql`delete from arrival where rang_at < ${before}`),
    lock_screens: (before) =>
      run(
        sql`delete from live_order where created_at < ${before}`,
        sql`delete from guest_phone g where g.last_seen_at < ${before} and not exists (
              select 1 from orders o where o.checkout_id = g.checkout_id
                and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped', 'expired'))`,
      ),
    wallets: (before) => run(sql`delete from wallet_card where ended_at < ${before}`),
    shop_notes: (before) => run(sql`delete from shop_note where created_at < ${before}`),
    shop_devices: (before) =>
      run(
        sql`delete from auth_session s using shop_device d where s.user_id = d.user_id and d.signed_out_at < ${before}`,
        sql`delete from roastery_member m using shop_device d where m.user_id = d.user_id and d.signed_out_at < ${before}`,
        sql`delete from shop_device where roastery_id is null and asked_at < ${before}`,
        sql`delete from its_me where asked_at < ${before}`,
        sql`delete from web_link where until < ${before}`,
        sql`delete from browser_page where seen_at < ${before}`,
        sql`delete from device_day where day < ${before}::date`,
      ),
    notices: (before) => run(sql`delete from notice where created_at < ${before}`),
    sign_ins: () =>
      run(
        sql`delete from auth_session where expires_at < now() - make_interval(days => ${KEEP_DAYS.sign_ins})`,
      ),
    card_codes: (before) =>
      run(sql`update promo_redemption set card_fingerprint = null, shipping_address_hash = null
              where created_at < ${before} and (card_fingerprint is not null or shipping_address_hash is not null)`),
    what_we_did: async () => {
      const { rows } = await sql<{ gone: number }>`select forget_old_log() as gone`.execute(trx);
      return { rows: rows[0]?.gone ?? 0, files: [] };
    },
    what_they_heard: (before) => run(sql`delete from told where told_on < ${before}`),
    trouble: (before) => run(sql`delete from trouble where at < ${before}`),
    mistakes: (before) => run(sql`delete from mistake where last_at < ${before}`),
    counts: (before) => run(sql`delete from call_count where since < ${before}`),
    invitations: (before) =>
      run(
        sql`delete from staff_invite where coalesce(accepted_at, taken_back_at, expires_at) < ${before}`,
        sql`delete from ownership_transfer where coalesce(accepted_at, cancelled_at, expires_at) < ${before}`,
        sql`delete from access_request where coalesce(answered_at, answer_by) < ${before}`,
        // The email of a friend who picked up a bag belongs to somebody who has never been here.
        sql`delete from friend_pickup f using orders o where o.id = f.order_id
              and (f.ended_at < ${before} or o.fulfilled_at < ${before}
                   or (o.status in ('cancelled', 'refunded') and o.updated_at < ${before}))`,
        // A café that a roaster has typed in keeps its link for as long as nobody has used it.
        sql`delete from company_invite
            where coalesce(accepted_at, case when from_shop is null then made_at end) < ${before}`,
      ),
    claims: (before) =>
      run(sql`update listing_claim set person_name = null, sent_to = null
              where status in ('rejected', 'expired') and coalesce(decided_at, created_at) < ${before}
                and (person_name is not null or sent_to is not null)`),
    gift_addresses: async (before) => {
      const over = sql`(select o.id from orders o where o.is_gift and coalesce(o.fulfilled_at,
        -- Also one whose bags all came again in a new order: nobody ever had it.
        case when o.status in ('cancelled', 'refunded', 'expired', 'fulfilled')
             then (select max(e.occurred_at) from order_event e where e.order_id = o.id) end) < ${before})`;
      // The giver still opens the page of this order, so the address keeps its shape.
      const blank = sql`ship_to || '{"recipient": "", "street": "", "unit": null, "city": ""}'::jsonb`;
      return run(
        sql`update gift set to_email = null, asked_at = null, give_up_at = null
            where to_email is not null and order_id in ${over}`,
        sql`update orders set ship_to = ${blank} where ship_to ->> 'street' <> '' and id in ${over}`,
        // The box came back, and went out once more: maybe to another address.
        sql`update postage_payment set ship_to = ${blank} where ship_to ->> 'street' <> '' and order_id in ${over}`,
        sql`update order_choice set options = options #- '{offers,shipTo}'
            where options #> '{offers,shipTo}' is not null and order_id in ${over}`,
        sql`update shipment set label_url = null where label_url is not null and order_id in ${over}`,
      );
    },
    quiet_businesses: (before) =>
      forgetCompanies(sql`c.created_at < ${before}
        and not exists (select 1 from wholesale_order o where o.company_id = c.id
                        and (o.status in ('placed', 'out') or o.created_at >= ${before}))
        and not exists (select 1 from wholesale_bill b where b.company_id = c.id)
        and not exists (select 1 from wholesale_regular r where r.company_id = c.id and r.status <> 'stopped')`),
    old_businesses: (before) =>
      forgetCompanies(sql`c.created_at < ${before}
        and not exists (select 1 from company_member m where m.company_id = c.id)
        and not exists (select 1 from wholesale_order o where o.company_id = c.id and o.created_at >= ${before})
        and not exists (select 1 from wholesale_bill b where b.company_id = c.id
                        and (b.status in ('due', 'on_its_way') or coalesce(b.paid_at, b.created_at) >= ${before}))
        and not exists (select 1 from wholesale_regular r where r.company_id = c.id and r.status <> 'stopped')`),
  };

  return {
    tidy: (what, before, at) => asSystem(trx, () => TIDY[what](before, at)),

    followsByEmail: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("email_follow as f")
          .innerJoin("customer as k", "k.id", "f.customer_id")
          .select(["k.email", "f.roastery_id"])
          .execute();
        return rows.map((r) => ({ email: r.email, shopId: r.roastery_id }));
      }),

    dropFollows: (some) =>
      asSystem(trx, async () => {
        for (const f of some) {
          const gone = await trx
            .deleteFrom("email_follow")
            .where("customer_id", "=", knownCustomer({ userId: null, email: f.email }))
            .where("roastery_id", "=", f.shopId)
            .returning("customer_id")
            .execute();
          await dropLonely(
            trx,
            gone.map((g) => g.customer_id),
          );
        }
      }),

    moveFollows: () =>
      asSystem(trx, async () => {
        const { rows } = await run(
          sql`insert into roastery_follow (customer_id, roastery_id, new_coffee, created_at)
              select e.customer_id, e.roastery_id, false, e.created_at from email_follow e
              join customer k on k.id = e.customer_id and k.user_id is not null
              on conflict do nothing`,
          sql`delete from email_follow e where exists (select 1 from customer k where k.id = e.customer_id and k.user_id is not null)
                 or exists (select 1 from roastery r where r.id = e.roastery_id and r.status = 'offboarded')`,
        );
        return rows;
      }),
  };
}
