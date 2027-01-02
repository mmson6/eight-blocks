import { atLocal, type PlainDate, plainDate, type ShopNews, stepsLeft } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { customersPaid } from "../customers-paid";
import { asSystem } from "../roles";

export function shopNewsStore(trx: Scoped): ShopNews {
  const zoneOf = async (marketId: string): Promise<string> =>
    (await trx.selectFrom("market").select("timezone").where("id", "=", marketId).executeTakeFirstOrThrow())
      .timezone;

  return {
    wantDaily: () =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ shopId: string; timeZone: string }>`
          select r.id as "shopId", r.timezone as "timeZone" from roastery r
          where r.status in ('active', 'paused')
            and exists (select 1 from roastery_alert a
                        join roastery_member m on m.roastery_id = a.roastery_id and m.user_id = a.user_id
                        where a.roastery_id = r.id and a.topic = 'new_orders_daily' and a.enabled)`.execute(
          trx,
        );
        return rows;
      }),

    hadOrders: (shopId, from, until) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("orders")
          .select("id")
          .where("roastery_id", "=", shopId)
          .where("placed_at", ">", from)
          .where("placed_at", "<=", until)
          .where("status", "not in", ["draft", "cancelled"])
          .where("is_test", "=", false)
          .limit(1)
          .executeTakeFirst();
        return row !== undefined;
      }),

    gettingReady: (marketId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          id: string;
          legal_name: string | null;
          legal_address: string | null;
          tax_account: string | null;
          needs_tax: boolean;
          license: "pending" | "approved" | "rejected" | null;
          on_sale: number;
          days: number;
          pickup: boolean;
          ships: boolean;
          hours: number;
          photos: number;
          story: string | null;
          signed: boolean;
          bank: boolean;
          opening: "yes" | "change" | "waits" | null;
          seen: string;
          known: string | null;
          since: PlainDate | null;
          letters: number | null;
          last_letter_on: PlainDate | null;
        }>`
          select r.id, r.legal_name, r.legal_address, r.tax_account, m.tax_filed_by = 'roastery' as needs_tax,
            (select l.status from roastery_license l where l.roastery_id = r.id and l.kind <> 'organic'
             order by l.created_at desc limit 1) as license,
            x.on_sale, x.days, r.pickup_enabled as pickup, r.ships, x.hours, x.photos, r.story,
            x.signed > 0 as signed, r.payouts_enabled as bank,
            (select coalesce(o.answer, 'waits') from opening_check o where o.roastery_id = r.id
             order by o.sent_at desc limit 1) as opening,
            md5(concat_ws('|', r.name, r.legal_name, r.legal_address, r.tax_account, r.story, r.pickup_note,
              r.pickup_enabled, r.ships, r.stripe_account_id, r.payouts_enabled, x.*)) as seen,
            q.seen as known, q.since, q.letters, q.last_letter_on
          from roastery r
          join market m on m.id = r.market_id
          left join listing i on i.roastery_id = r.id
          left join setup_quiet q on q.roastery_id = r.id
          cross join lateral (
            select
              (select count(*)::int from product p where p.roastery_id = r.id and p.status = 'published') as on_sale,
              (select max(p.updated_at) from product p where p.roastery_id = r.id) as coffees_at,
              (select count(*)::int from roast_schedule s where s.roastery_id = r.id) as days,
              (select count(*)::int from pickup_window w where w.roastery_id = r.id) as hours,
              (select count(*)::int from listing_photo f where f.listing_id = i.id) as photos,
              (select max(l.created_at) from roastery_license l where l.roastery_id = r.id) as paper_at,
              (select count(*)::int from roastery_agreement g where g.roastery_id = r.id) as signed,
              (select max(o.sent_at) from opening_check o where o.roastery_id = r.id) as sent_at
          ) x
          where r.market_id = ${marketId}::uuid and r.status = 'onboarding'
            -- What we typed in ourselves is nobody's yet.
            and not exists (select 1 from prepared_shop p where p.roastery_id = r.id and p.opened_at is null)
          order by r.created_at`.execute(trx);
        return rows.map((r) => ({
          shopId: r.id,
          left: stepsLeft({
            legalNameGiven: Boolean(r.legal_name),
            addressGiven: Boolean(r.legal_address),
            taxAccountGiven: Boolean(r.tax_account) || !r.needs_tax,
            license: r.license,
            coffeesOnSale: r.on_sale,
            roastDays: r.days,
            pickup: r.pickup,
            ships: r.ships,
            hoursGiven: r.hours > 0,
            photos: r.photos,
            storyWritten: Boolean(r.story),
            agreementSigned: r.signed,
            bankReady: r.bank,
          }),
          waitsForUs: r.opening === "waits" || r.opening === "yes",
          seen: r.seen,
          quiet:
            r.known === null || r.since === null
              ? null
              : {
                  seen: r.known,
                  since: r.since,
                  letters: r.letters ?? 0,
                  lastLetterOn: r.last_letter_on,
                },
        }));
      }),

    keepSetup: (shopId, q) =>
      asSystem(trx, async () => {
        const row = { seen: q.seen, since: q.since, letters: q.letters, last_letter_on: q.lastLetterOn };
        await trx
          .insertInto("setup_quiet")
          .values({ roastery_id: shopId, ...row })
          .onConflict((c) => c.column("roastery_id").doUpdateSet(row))
          .execute();
      }),

    plansThatEnd: (marketId, now, before) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string; shopId: string }>`
          select a.id, a.roastery_id as "shopId"
          from roastery_fee_assignment a
          join roastery r on r.id = a.roastery_id
          cross join lateral (
            select fee_plan_on(coalesce(
              (select n.fee_plan_id from roastery_fee_assignment n
               where n.roastery_id = a.roastery_id and n.starts_at <= a.ends_at
                 and (n.ends_at is null or n.ends_at > a.ends_at)
               order by n.starts_at desc limit 1),
              (select p.id from fee_plan p where p.family = 'standard' and p.starts_at is null)), a.ends_at) as plan
          ) next
          where r.market_id = ${marketId}::uuid and r.status in ('active', 'paused')
            and a.starts_at <= ${now} and a.ends_at > ${now} and a.ends_at <= ${before}
            and fee_is_dearer(next.plan, fee_plan_on(a.fee_plan_id, a.ends_at - interval '1 second'))
            -- What one of us set for that day had a letter of its own.
            and not exists (select 1 from roastery_fee_assignment n
                            where n.roastery_id = a.roastery_id and n.starts_at = a.ends_at and n.told_at is not null)
            -- Whoever has given notice keeps the rate until the last order.
            and not exists (select 1 from roastery_notice x where x.roastery_id = r.id and x.withdrawn_at is null)`.execute(
          trx,
        );
        return rows;
      }),

    lookedAt: (marketId, from, until) =>
      asSystem(trx, async () => {
        const zone = await zoneOf(marketId);
        const { rows } = await sql<{ id: string }>`
          select l.id from listing l
          left join roastery r on r.id = l.roastery_id
          where l.market_id = ${marketId}::uuid and l.status in ('public_info', 'roastery_confirmed')
            and l.contact_email is not null and (r.id is null or r.status = 'page_only')
            and not exists (select 1 from message_sent m
                            where m.bounced_at is not null and lower(m.recipient) = lower(l.contact_email::text))
            and exists (select 1 from listing_event e where e.listing_id = l.id and e.kind = 'view'
                        and e.occurred_at >= ${atLocal(from, 0, zone)} and e.occurred_at < ${atLocal(until, 0, zone)})
          order by l.created_at`.execute(trx);
        return rows.map((r) => r.id);
      }),

    soldIn: (marketId, year) =>
      asSystem(trx, async () => {
        const zone = await zoneOf(marketId);
        const paid = await customersPaid(trx, sql`r.market_id = ${marketId}::uuid`, {
          from: atLocal(plainDate(`${year}-01-01`), 0, zone),
          until: atLocal(plainDate(`${year + 1}-01-01`), 0, zone),
        });
        const shops = [...new Set(paid.map((p) => p.shopId))];
        return shops.map((shopId) => {
          const mine = paid.filter((p) => p.shopId === shopId);
          return {
            shopId,
            region: mine[0]?.region ?? "",
            grossCents: mine.reduce((n, p) => n + p.gross, 0),
            payments: mine.reduce((n, p) => n + p.payments, 0),
          };
        });
      }),

    formRules: (year) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ region: string; aboveCents: number; payments: number }>`
          select distinct on (region) region, above_cents as "aboveCents", payments
          from tax_form_rule where from_year <= ${year} order by region, from_year desc`.execute(trx);
        return rows;
      }),
  };
}
