import {
  type Acquisition,
  cents,
  type DiscountRule,
  type Person,
  type PricingData,
  type Secrets,
  type SeenBefore,
  type Shopping,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { readPricingData } from "../fee-plan-reader";
import { loadMenu, loadShops } from "../menu";
import { asSystem } from "../roles";
import { isAbout } from "../stopped";

export function shoppingStore(trx: Scoped, now: () => Date, secrets: Pick<Secrets, "fingerprint">): Shopping {
  return {
    menu: (variantIds, o) => asSystem(trx, () => loadMenu(trx, now(), { variantIds, ...o })),
    shops: (roasteryIds) =>
      asSystem(trx, async () => [...(await loadShops(trx, now(), roasteryIds)).values()]),
    menuOf: (roasteryId) =>
      asSystem(trx, () => loadMenu(trx, now(), { roasteryIds: [roasteryId], everything: true })),

    history: (roasteryIds, person, seen) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          roastery_id: string;
          brought_by: Acquisition | null;
          ordered: boolean;
          had: boolean;
        }>`
          with me as (
            select ${person.userId}::text as user_id, ${person.email}::citext as email,
                   ${seen.card ?? null}::text as card, ${seen.addressHash ?? null}::text as address,
                   ${seen.without ?? null}::uuid as without
          )
          select s.id as roastery_id,
                 (select case when l.source = 'platform' then 'platform' else 'roastery' end
                  from customer_roastery_link l
                  where l.roastery_id = s.id
                    and (l.user_id = me.user_id or (l.user_id is null and l.email = me.email))
                  order by l.first_touch_at limit 1) as brought_by,
                 exists (
                   select 1 from orders o join checkout c on c.id = o.checkout_id
                   where o.roastery_id = s.id and o.status not in ('draft', 'cancelled') and not o.is_test
                     and o.replaces_order_id is null and c.id is distinct from me.without
                     and (c.user_id = me.user_id or c.guest_email = me.email
                          or c.card_fingerprint = me.card or o.shipping_address_hash = me.address)
                 ) as ordered,
                 exists (
                   select 1 from promo_redemption p join orders o on o.id = p.order_id
                   where p.roastery_id = s.id and p.given_back_at is null and o.checkout_id is distinct from me.without
                     and (p.user_id = me.user_id or p.email = me.email or p.card_fingerprint = me.card
                          or p.shipping_address_hash = me.address)
                 ) as had
          from unnest(${[...roasteryIds]}::uuid[]) as s (id), me`.execute(trx);
        return new Map(
          rows.map((r): [string, SeenBefore] => [
            r.roastery_id,
            { broughtBy: r.brought_by, ordered: r.ordered, hadDiscount: r.had },
          ]),
        );
      }),

    plans: (roasteryIds) =>
      asSystem(trx, async () => {
        const found = new Map<string, PricingData>();
        for (const id of roasteryIds) found.set(id, await readPricingData(trx, id));
        return found;
      }),

    discountRules: (marketIds, at) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("promo_rule")
          .selectAll()
          .where("kind", "=", "first_order_at_roastery")
          .where("active", "=", true)
          .where("roastery_id", "is", null)
          .where("starts_at", "<=", at)
          .where((e) => e.or([e("ends_at", "is", null), e("ends_at", ">", at)]))
          .orderBy("starts_at", "desc")
          .execute();
        const rules = new Map<string, DiscountRule>();
        for (const id of marketIds) {
          // A rule of the city goes before one for everywhere.
          const row = rows.find((r) => r.market_id === id) ?? rows.find((r) => r.market_id === null);
          if (row) {
            rules.set(id, {
              id: row.id,
              code: row.code,
              amount: row.amount_cents === null ? null : cents(row.amount_cents),
              percentBps: row.percent_bps,
              onlyOurCustomers: row.requires_platform_first_order,
              atMostOurFee: row.cap_to_platform_fee,
            });
          }
        }
        return rules;
      }),

    taxRates: async (regions) => {
      if (regions.length === 0) return [];
      const rows = await trx
        .selectFrom("sales_tax_rate")
        .selectAll()
        .where("region", "in", [...regions])
        .execute();
      return rows.map((r) => ({
        region: r.region,
        town: r.town,
        kind: r.kind,
        rateBps: r.rate_bps,
        validFrom: r.valid_from,
        checkedOn: r.checked_on,
      }));
    },

    cardRate: async (marketId) => {
      const row = await trx
        .selectFrom("market")
        .select(["card_rate_bps", "card_fixed_cents"])
        .where("id", "=", marketId)
        .executeTakeFirstOrThrow();
      return { rateBps: row.card_rate_bps, fixed: cents(row.card_fixed_cents) };
    },

    mailHolidays: async (from) => {
      const rows = await trx
        .selectFrom("carrier_holiday")
        .select("on_date")
        .where("carrier", "=", "usps")
        .where("on_date", ">=", from)
        .execute();
      return rows.map((r) => r.on_date);
    },

    isStopped: (person: Person) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("account_stop as s")
          .select("s.id")
          .where(isAbout(person, secrets))
          .executeTakeFirst();
        return row !== undefined;
      }),

    isOff: async (what) => {
      const row = await trx.selectFrom("switch").select("enabled").where("key", "=", what).executeTakeFirst();
      return row?.enabled === false;
    },

    lockRoasts: (roastIds) =>
      asSystem(trx, async () => {
        if (roastIds.length === 0) return;
        // Always in the same order, so two checkouts never wait for each other.
        await trx
          .selectFrom("roast")
          .select("id")
          .where("id", "in", [...roastIds])
          .orderBy("id")
          .forNoKeyUpdate()
          .execute();
      }),
  };
}
