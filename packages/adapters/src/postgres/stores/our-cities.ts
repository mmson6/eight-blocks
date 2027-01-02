import {
  type City,
  type CityRule,
  type CityRules,
  EARTH_MILES,
  type OurCities,
  type OurTerms,
  plainDate,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { DB } from "../schema";

type MarketRow = Selectable<DB["market"]>;

/** Which column holds which rule. */
const COLUMNS = {
  nearbyMiles: "nearby_miles",
  readySaleDays: "ready_sale_days",
  holdDays: "pickup_hold_days",
  closedExtraDays: "shop_closed_extra_days",
  parcelLateDays: "parcel_late_days",
  reportDays: "report_days",
  autoApproveCents: "auto_approve_cents",
  personFromReports: "person_from_reports",
  answerHours: "support_answer_hours",
  noticeFrom: "notice_from_hour",
  noticeUntil: "notice_until_hour",
  partnerPlaces: "partner_places",
  partnerMonths: "partner_months",
  claimOwnerDays: "claim_owner_days",
  claimProtectedDays: "claim_protected_days",
  bankDays: "bank_days",
  shopAnswerHours: "shop_answer_hours",
  batchFromReports: "batch_from_reports",
  wholesaleFirstBps: "wholesale_first_bps",
  wholesaleLaterBps: "wholesale_later_bps",
  wholesaleFirstMonths: "wholesale_first_months",
} as const satisfies Record<CityRule, keyof MarketRow>;

export const rulesOf = (m: MarketRow): CityRules =>
  Object.fromEntries(Object.entries(COLUMNS).map(([rule, column]) => [rule, m[column]])) as CityRules;

export const cityOf = (m: MarketRow): City => ({
  id: m.id,
  slug: m.slug,
  name: m.name,
  status: m.status,
  isAnnounced: m.announced_at !== null,
  timeZone: m.timezone,
  center:
    m.center_city && m.center_region && m.center_postal_code
      ? { city: m.center_city, region: m.center_region, postalCode: m.center_postal_code }
      : null,
  shipsTo: m.shipping_regions,
  taxFiledBy: m.tax_filed_by,
  rules: rulesOf(m),
});

/** Cities with their rules, the sales tax of the towns, and the days without mail (Web 10.16). */
export function ourCityStore(trx: Scoped): OurCities {
  return {
    get: (slug) =>
      asSystem(trx, async () => {
        const m = await trx
          .selectFrom("market")
          .selectAll()
          .where("slug", "=", slug)
          .forNoKeyUpdate()
          .executeTakeFirst();
        return m ? cityOf(m) : null;
      }),

    taken: (slug) =>
      asSystem(trx, async () => {
        // A roastery and a city live under the same first word of an address.
        const { rows } = await sql<{ taken: boolean }>`
          select exists (select 1 from market where slug = ${slug})
              or exists (select 1 from neighborhood where slug = ${slug}) as taken`.execute(trx);
        return rows[0]?.taken === true;
      }),

    add: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("market")
          .values({
            slug: o.slug,
            name: o.name,
            timezone: o.timeZone,
            center_lat: o.at.lat,
            center_lng: o.at.lng,
            center_city: o.center.city,
            center_region: o.center.region,
            center_postal_code: o.center.postalCode,
            shipping_regions: [o.center.region],
            added_by: o.by,
          })
          .execute();
      }),

    change: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("market")
          .set({
            name: o.name,
            ...(o.center === undefined
              ? {}
              : {
                  center_city: o.center.city,
                  center_region: o.center.region,
                  center_postal_code: o.center.postalCode,
                }),
            ...(o.at === undefined ? {} : { center_lat: o.at.lat, center_lng: o.at.lng }),
            ...(o.shipsTo === undefined ? {} : { shipping_regions: [...o.shipsTo] }),
            tax_filed_by: o.taxFiledBy,
            status: o.status,
            announced_at: o.announcedAt,
          })
          .where("id", "=", id)
          .execute();
      }),

    setRule: (id, rule, value) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("market")
          .set({ [COLUMNS[rule]]: value })
          .where("id", "=", id)
          .execute();
      }),

    sameTimeZone: (timeZone) =>
      asSystem(trx, async () =>
        (await trx.selectFrom("market").select("id").where("timezone", "=", timeZone).execute()).map(
          (m) => m.id,
        ),
      ),

    pointOf: (postalCode) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("postal_area")
          .select(["lat", "lng"])
          .where("postal_code", "=", postalCode)
          .limit(1)
          .executeTakeFirst();
        return row ?? null;
      }),

    knowsState: (region) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("sales_tax_rule")
          .select("id")
          .where("region", "=", region)
          .limit(1)
          .executeTakeFirst();
        return row !== undefined;
      }),

    listed: (id) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("listing")
          .select((e) => e.fn.countAll<number>().as("n"))
          .where("market_id", "=", id)
          .where("status", "in", ["public_info", "roastery_confirmed", "orderable"])
          .executeTakeFirst();
        return Number(row?.n ?? 0);
      }),

    shipping: (id) =>
      asSystem(trx, async () =>
        (
          await trx
            .selectFrom("roastery")
            .select("id")
            .where("market_id", "=", id)
            .where("ships", "=", true)
            .where("status", "in", ["onboarding", "active", "paused"])
            .execute()
        ).map((r) => r.id),
      ),

    waitingNear: (id, at) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          with near as (
            select distinct lower(p.city || ', ' || p.region) as place, p.postal_code
            from postal_area p join market m on m.id = ${id}
            where ${2 * EARTH_MILES}::float8 * asin(sqrt(sin(radians(p.lat - m.center_lat) / 2) ^ 2
                    + cos(radians(m.center_lat)) * cos(radians(p.lat))
                      * sin(radians(p.lng - m.center_lng) / 2) ^ 2)) <= m.nearby_miles
          )
          update waitlist w set notified_at = ${at}
          where w.kind = 'area_opens' and w.notified_at is null
            and (exists (select 1 from near n where w.query = n.place or w.query = n.postal_code)
              -- "Tell me when this city opens" asks for its middle, and works without our list of ZIP codes.
              or w.query = (select lower(center_city || ', ' || center_region) from market where id = ${id}))
          returning w.id`.execute(trx);
        return rows.map((r) => r.id);
      }),

    rates: () =>
      asSystem(trx, async () =>
        (await trx.selectFrom("sales_tax_rate").selectAll().execute()).map((r) => ({
          region: r.region,
          town: r.town,
          kind: r.kind,
          rateBps: r.rate_bps,
          validFrom: plainDate(r.valid_from),
          checkedOn: plainDate(r.checked_on),
        })),
      ),

    addRate: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("sales_tax_rate")
          .values({
            region: o.region,
            town: o.town,
            kind: o.kind,
            rate_bps: o.rateBps,
            valid_from: o.validFrom,
            source_url: o.source,
            checked_on: o.checkedOn,
          })
          .execute();
      }),

    dropRate: (o) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("sales_tax_rate")
          .where("region", "=", o.region)
          .where("town", "=", o.town)
          .where("valid_from", "=", o.validFrom)
          .execute();
      }),

    checked: (o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("sales_tax_rate")
          .set({ checked_on: o.on })
          .where("region", "=", o.region)
          .where("town", "=", o.town)
          .execute();
      }),

    addHoliday: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("carrier_holiday")
          .values({ carrier: "usps", on_date: o.on, name: o.name })
          .onConflict((c) => c.columns(["carrier", "on_date"]).doUpdateSet({ name: o.name }))
          .execute();
      }),

    removeHoliday: (on) =>
      asSystem(trx, async () => {
        const gone = await trx.deleteFrom("carrier_holiday").where("on_date", "=", on).executeTakeFirst();
        return gone.numDeletedRows > 0n;
      }),
  };
}

/** The letters about our terms (Web 10.13, 11.9). */
export function ourTermsStore(trx: Scoped): OurTerms {
  return {
    coming: (on) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("terms_change")
          .select(["id", "starts_on", "changes"])
          .where("starts_on", ">", on)
          .orderBy("starts_on")
          .limit(1)
          .executeTakeFirst();
        return row ? { id: row.id, startsOn: plainDate(row.starts_on), changes: row.changes } : null;
      }),
    lastBegun: (on) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("terms_change")
          .select("starts_on")
          .where("starts_on", "<=", on)
          .orderBy("starts_on", "desc")
          .limit(1)
          .executeTakeFirst();
        return row ? plainDate(row.starts_on) : null;
      }),
    add: (o) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("terms_change")
          .values({ starts_on: o.startsOn, changes: [...o.changes], told_at: o.at, added_by: o.by })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),
    remove: (startsOn) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("terms_change").where("starts_on", "=", startsOn).execute();
      }),
    tellEverybody: (email, what, at) =>
      asSystem(trx, async () => {
        const done = await sql`
          insert into outbox (kind, payload, available_at)
          select 'email', jsonb_build_object('email', ${email}::text, 'about',
                   jsonb_build_object('userId', u.id, 'startsOn', ${what.startsOn}::text, 'announced', ${what.id}::text)), ${at}
          from auth_user u`.execute(trx);
        return Number(done.numAffectedRows ?? 0);
      }),
  };
}
