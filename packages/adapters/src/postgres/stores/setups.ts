import {
  type FoodPaper,
  type HeldBecause,
  localTime,
  NotFound,
  type NoticeRecord,
  type Notices,
  plainDate,
  type SetupRecord,
  type Setups,
  type Who,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { asSystem } from "../roles";
import { hoursBack } from "./claims";
import { mustWorkAt } from "./shops";

/** From a page to a shop that sells, and what keeps it open (Web 6.5 to 6.9, 9.9). */
export function setupStore(trx: Scoped, who: Who, now: () => Date): Setups {
  const as = async <T>(role: "manager" | "owner", shopId: string, work: () => Promise<T>): Promise<T> => {
    await mustWorkAt(trx, who, shopId, role);
    return asSystem(trx, work);
  };

  return {
    get: (shopId) =>
      as("manager", shopId, async () => {
        const { rows } = await sql<{
          id: string;
          slug: string;
          name: string;
          status: SetupRecord["status"];
          timezone: string;
          held_because: HeldBecause | null;
          market_id: string;
          country: string;
          tax_filed_by: "roastery" | "eightblocks";
          partner_places: number;
          partner_months: number;
          bank_days: number;
          legal_name: string | null;
          legal_address: string | null;
          tax_account: string | null;
          phone: string | null;
          city: string | null;
          region: string;
          pickup_enabled: boolean;
          ships: boolean;
          stripe_account_id: string | null;
          payouts_enabled: boolean;
        }>`
          select r.id, r.slug, r.name, r.status, r.timezone, r.held_because, r.market_id, m.country, m.tax_filed_by,
                 m.partner_places, m.partner_months, m.bank_days, r.legal_name, r.legal_address, r.tax_account, l.phone,
                 l.city, l.region, r.pickup_enabled, r.ships, r.stripe_account_id, r.payouts_enabled
          from roastery r
          join market m on m.id = r.market_id
          join listing l on l.roastery_id = r.id
          where r.id = ${shopId}::uuid
          for no key update of r`.execute(trx);
        const r = rows[0];
        if (!r) throw new NotFound("roastery");
        const papers = await trx
          .selectFrom("roastery_license")
          .select(["kind", "status", "valid_until"])
          .where("roastery_id", "=", shopId)
          .where("status", "!=", "rejected")
          .where("kind", "!=", "organic")
          .orderBy("created_at", "desc")
          .execute();
        const { rows: signed } = await sql<{
          version: string;
          signed_at: Date;
          code: string;
          months: number | null;
        }>`
          select g.version, g.signed_at, p.code, g.fee_plan_months as months
          from signature_that_counts(${shopId}::uuid) g join fee_plan p on p.id = g.fee_plan_id`.execute(trx);
        const { rows: plan } = await sql<{ code: string }>`
          select p.code from roastery_fee_assignment a
          join fee_plan p on p.id = a.fee_plan_id join roastery r on r.id = a.roastery_id
          where a.roastery_id = ${shopId}::uuid and a.starts_at <= ${now()}
            and a.starts_at > coalesce(r.left_at, '-infinity')
          order by a.starts_at desc limit 1`.execute(trx);
        const newest = await trx
          .selectFrom("agreement_version")
          .select(["version", "starts_on"])
          .orderBy("starts_on", "desc")
          .limit(1)
          .executeTakeFirst();
        const { rows: facts } = await sql<{ on_sale: number; first_order: Date | null }>`
          select (select count(distinct p.id)::int from product p
                    join product_variant v on v.product_id = p.id and v.available
                    where p.roastery_id = ${shopId}::uuid and p.status = 'published' and p.sale_state = 'on_sale') as on_sale,
                 (select min(o.placed_at) from orders o
                    where o.roastery_id = ${shopId}::uuid and not o.is_test
                      and o.placed_at >= coalesce((select r.owner_since from roastery r where r.id = o.roastery_id), '-infinity')
                      and o.status not in ('draft', 'cancelled')) as first_order`.execute(trx);
        const opening = await trx
          .selectFrom("opening_check")
          .select(["opens_at", "answer"])
          .where("roastery_id", "=", shopId)
          .orderBy("sent_at", "desc")
          .limit(1)
          .executeTakeFirst();
        const asked = await trx
          .selectFrom("details_check")
          .select(["year", "asked_at", "asked_again_at"])
          .where("roastery_id", "=", shopId)
          .where("answered_at", "is", null)
          .orderBy("year", "desc")
          .limit(1)
          .executeTakeFirst();
        const day = (at: Date) => localTime(at, r.timezone).day;
        return {
          id: r.id,
          slug: r.slug,
          name: r.name,
          status: r.status,
          timeZone: r.timezone,
          heldBecause: r.held_because,
          market: {
            id: r.market_id,
            country: r.country.trim(),
            taxFiledBy: r.tax_filed_by,
            partnerPlaces: r.partner_places,
            partnerMonths: r.partner_months,
            bankDays: r.bank_days,
          },
          legalName: r.legal_name,
          legalAddress: r.legal_address,
          taxAccount: r.tax_account,
          phone: r.phone,
          town: r.city,
          region: r.region,
          papers: papers.map((p) => ({
            kind: p.kind as FoodPaper["kind"],
            approved: p.status === "approved",
            waiting: p.status === "pending",
            validUntil: p.valid_until && plainDate(p.valid_until),
          })),
          agreement: signed[0]
            ? {
                version: signed[0].version,
                signedAt: signed[0].signed_at,
                planCode: signed[0].code,
                months: signed[0].months,
              }
            : null,
          plan: plan[0]?.code ?? null,
          newest: newest ? { version: newest.version, startsOn: plainDate(newest.starts_on) } : null,
          coffeesOnSale: facts[0]?.on_sale ?? 0,
          pickup: r.pickup_enabled,
          ships: r.ships,
          opening: opening ? { opensAt: opening.opens_at, answer: opening.answer } : null,
          bank: { accountId: r.stripe_account_id, canBePaid: r.payouts_enabled },
          firstOrderAt: facts[0]?.first_order ?? null,
          detailsAsked: asked
            ? {
                year: asked.year,
                on: day(asked.asked_at),
                againOn: asked.asked_again_at && day(asked.asked_again_at),
              }
            : null,
        };
      }),

    saveBusiness: (shopId, set) =>
      as("manager", shopId, async () => {
        const values = {
          legal_name: set.legalName,
          legal_address: set.legalAddress,
          tax_account: set.taxAccount,
        };
        if (changesNothing(values)) return;
        await trx.updateTable("roastery").set(values).where("id", "=", shopId).execute();
        await begin(trx, shopId);
      }),

    addPaper: (shopId, p) =>
      as("manager", shopId, async () => {
        // A better photo of the same paper takes the place of the one nobody has looked at yet.
        await trx
          .deleteFrom("roastery_license")
          .where("roastery_id", "=", shopId)
          .where("kind", "=", p.kind)
          .where("status", "=", "pending")
          .execute();
        await trx
          .insertInto("roastery_license")
          .values({
            roastery_id: shopId,
            kind: p.kind,
            number: p.number,
            file_key: p.fileKey,
            valid_until: p.validUntil,
            created_at: p.at,
          })
          .execute();
        if (p.kind !== "organic") await begin(trx, shopId);
      }),

    partnersSoFar: (marketId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ n: number }>`
          select count(distinct g.roastery_id)::int as n
          from roastery_agreement g
          join fee_plan p on p.id = g.fee_plan_id and p.family = 'partner'
          join roastery r on r.id = g.roastery_id
          where r.market_id = ${marketId}::uuid`.execute(trx);
        return rows[0]?.n ?? 0;
      }),

    sign: (shopId, s) =>
      as("owner", shopId, async () => {
        await sql`
          insert into roastery_agreement
            (roastery_id, version, signed_by, signed_name, signed_title, signed_at, fee_plan_id, fee_plan_months)
          select ${shopId}::uuid, ${s.version}, ${s.by}, ${s.name}, ${s.title}, ${s.at}, p.id, ${s.offer.months}::smallint
          from fee_plan p where p.code = ${s.offer.planCode}`.execute(trx);
      }),

    begin: (shopId) => as("manager", shopId, () => begin(trx, shopId)),

    setBankAccount: (shopId, accountId) =>
      as("owner", shopId, async () => {
        await trx
          .updateTable("roastery")
          .set({ stripe_account_id: accountId })
          .where("id", "=", shopId)
          .where("stripe_account_id", "is", null)
          .execute();
      }),

    ownerEmail: (shopId) =>
      as("owner", shopId, async () => {
        const u = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("auth_user as u", "u.id", "m.user_id")
          .select("u.email")
          .where("m.roastery_id", "=", shopId)
          .where("m.role", "=", "owner")
          .orderBy("m.created_at")
          .limit(1)
          .executeTakeFirstOrThrow();
        return u.email;
      }),

    askToOpen: (shopId, o) =>
      as("manager", shopId, async () => {
        await trx
          .deleteFrom("opening_check")
          .where("roastery_id", "=", shopId)
          .where("answer", "is", null)
          .execute();
        await trx
          .insertInto("opening_check")
          .values({ roastery_id: shopId, sent_by: o.by, sent_at: o.at, opens_at: o.opensAt })
          .execute();
        await begin(trx, shopId);
      }),

    toOpen: (at) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select r.id from roastery r
          join lateral (select c.answer, c.opens_at from opening_check c where c.roastery_id = r.id
                        order by c.sent_at desc limit 1) c on true
          where r.status in ('page_only', 'onboarding') and c.answer = 'yes' and c.opens_at <= ${at}`.execute(
          trx,
        );
        return rows.map((r) => r.id);
      }),

    sendBack: (shopId, why, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("opening_check")
          .set({ answer: "change", what_to_change: why, answered_by: "rule", answered_at: at })
          .where("roastery_id", "=", shopId)
          .where("answer", "is distinct from", "change")
          .execute();
      }),

    answerOpening: (shopId, o) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("opening_check")
          .set({
            answer: o.yes ? "yes" : "change",
            what_to_change: o.yes ? null : o.whatToChange,
            answered_by: o.by,
            answered_at: o.at,
          })
          .where("roastery_id", "=", shopId)
          .where("answer", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    decidePaper: (id, o) =>
      asSystem(trx, async () => {
        const row = await trx
          .updateTable("roastery_license")
          .set({
            status: o.yes ? "approved" : "rejected",
            decided_note: o.note,
            decided_at: o.at,
            ...(o.kind ? { kind: o.kind } : {}),
            ...(o.yes ? { valid_until: o.validUntil } : {}),
          })
          .where("id", "=", id)
          .where("status", "=", "pending")
          .returning("roastery_id")
          .executeTakeFirst();
        return row?.roastery_id ?? null;
      }),

    open: (shopId, { offer, from, until }) =>
      asSystem(trx, async () => {
        // Something cheaper that one of us gave it counts first, and what it signed comes after it (Web 10.8).
        const { rows: given } = await sql<{ ends_at: Date | null }>`
          select a.ends_at from roastery_fee_assignment a join roastery r on r.id = a.roastery_id
          where a.roastery_id = ${shopId}::uuid and a.set_by is not null and a.starts_at <= ${from}
            and a.starts_at > coalesce(r.left_at, '-infinity') and (a.ends_at is null or a.ends_at > ${from})
          order by a.starts_at desc limit 1`.execute(trx);
        const starts = given[0] ? given[0].ends_at : from;
        if (starts && (until === null || starts < until)) {
          await sql`
            insert into roastery_fee_assignment (roastery_id, fee_plan_id, starts_at, ends_at)
            select ${shopId}::uuid, p.id, ${starts}, ${until} from fee_plan p
            where p.code = ${offer.planCode}`.execute(trx);
        }
        await trx
          .updateTable("roastery")
          .set({ status: "active", accepts_orders: true, held_because: null })
          .where("id", "=", shopId)
          .execute();
        await trx
          .updateTable("listing")
          .set({ status: "orderable" })
          .where("roastery_id", "=", shopId)
          .execute();
      }),

    selling: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("roastery")
          .select("id")
          .where("status", "in", ["active", "paused"])
          // The made-up one has no license and signs nothing.
          .where("sample_day", "is", null)
          .orderBy("id")
          .execute();
        return rows.map((r) => r.id);
      }),

    hold: (shopId, because) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roastery")
          .set({ held_because: because, held_note: null, held_by: null, held_at: because && now() })
          .where("id", "=", shopId)
          .execute();
      }),

    askDetails: (shopId, year, at) =>
      asSystem(trx, async () => {
        const done = await trx
          .insertInto("details_check")
          .values({ roastery_id: shopId, year, asked_at: at })
          .onConflict((c) => c.doNothing())
          .executeTakeFirst();
        return done.numInsertedOrUpdatedRows === 1n;
      }),

    askDetailsAgain: (shopId, year, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("details_check")
          .set({ asked_again_at: at })
          .where("roastery_id", "=", shopId)
          .where("year", "=", year)
          .where("asked_again_at", "is", null)
          .execute();
      }),

    answerDetails: (shopId, by, changed, at) =>
      as("owner", shopId, async () => {
        const row = await trx
          .updateTable("details_check")
          .set({ answered_at: at, answered_by: by, changed: [...changed] })
          .where("roastery_id", "=", shopId)
          .where("answered_at", "is", null)
          .returning("year")
          .executeTakeFirst();
        return row?.year ?? null;
      }),

    waitingMoney: (shopId) =>
      as("manager", shopId, async () => {
        const { rows } = await sql<{ owed: number }>`
          select coalesce(-sum(p.amount_cents), 0) as owed
          from posting p
          join account a on a.id = p.account_id and a.code = 'roastery_payable' and a.roastery_id = ${shopId}::uuid
          join journal_entry j on j.id = p.journal_entry_id
          where p.payout_id is null
            and (j.order_id is null or exists (select 1 from order_transfer t
                                               where t.order_id = j.order_id and t.released_at is not null))`.execute(
          trx,
        );
        return rows[0]?.owed ?? 0;
      }),
  };
}

/** Whoever types in a license wants to sell. A page alone needs none. */
async function begin(trx: Scoped, shopId: string): Promise<void> {
  await trx
    .updateTable("roastery")
    .set({ status: "onboarding" })
    .where("id", "=", shopId)
    .where("status", "=", "page_only")
    .execute();
}

export function noticeStore(trx: Scoped, who: Who, now: () => Date): Notices {
  const recordOf = (r: {
    readonly roastery_id: string;
    readonly timezone: string;
    readonly given_at: Date;
    readonly last_order_on: string;
    readonly remove_listing: boolean;
    readonly by_us: boolean;
    readonly because: string | null;
  }): NoticeRecord => ({
    shopId: r.roastery_id,
    timeZone: r.timezone,
    givenAt: r.given_at,
    lastOrderOn: plainDate(r.last_order_on),
    removePage: r.remove_listing,
    fromUs: r.by_us ? (r.because ?? "") : null,
  });
  const asOwner = async <T>(shopId: string, work: () => Promise<T>): Promise<T> => {
    await mustWorkAt(trx, who, shopId, "owner");
    return asSystem(trx, work);
  };

  return {
    open: (shopId) =>
      asOwner(shopId, async () => {
        const r = await trx
          .selectFrom("roastery_notice as n")
          .innerJoin("roastery as r", "r.id", "n.roastery_id")
          .select(["n.roastery_id", "r.timezone", "n.given_at", "n.last_order_on", "n.remove_listing"])
          .select(["n.by_us", "n.because"])
          .where("n.roastery_id", "=", shopId)
          .where("n.withdrawn_at", "is", null)
          .executeTakeFirst();
        return r ? recordOf(r) : null;
      }),

    lastOrderOn: (shopId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("roastery_notice")
          .select("last_order_on")
          .where("roastery_id", "=", shopId)
          .where("withdrawn_at", "is", null)
          .executeTakeFirst();
        return r ? plainDate(r.last_order_on) : null;
      }),

    give: (o) =>
      asOwner(o.shopId, async () => {
        const row = {
          given_by: o.by,
          given_at: o.at,
          last_order_on: o.lastOrderOn,
          remove_listing: o.removePage,
          send_files: o.sendFiles,
          feedback: o.feedback,
          withdrawn_at: null,
          by_us: false,
          because: null,
        };
        await trx
          .insertInto("roastery_notice")
          .values({ roastery_id: o.shopId, ...row })
          .onConflict((c) => c.column("roastery_id").doUpdateSet(row))
          .execute();
      }),

    takeBack: (shopId, at) =>
      asOwner(shopId, async () => {
        await trx
          .updateTable("roastery_notice")
          .set({ withdrawn_at: at })
          .where("roastery_id", "=", shopId)
          .execute();
      }),

    over: () =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          roastery_id: string;
          timezone: string;
          given_at: Date;
          last_order_on: string;
          remove_listing: boolean;
          by_us: boolean;
          because: string | null;
          open_orders: number;
          status: string;
        }>`
          select n.roastery_id, r.timezone, n.given_at, n.last_order_on::text, n.remove_listing, n.by_us,
                 n.because, r.status,
                 (select count(*)::int from orders o where o.roastery_id = r.id and not o.is_test
                    and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped'))
                 -- Of a business: what has not gone out, and what stands on an invoice of ours that nobody has paid yet.
                 + (select count(*)::int from wholesale_order o
                    join wholesale_account a on a.id = o.account_id
                    left join wholesale_bill b on b.id = o.bill_id
                    where o.roastery_id = r.id
                      and (o.status in ('asked', 'placed')
                           or (o.status = 'out' and o.coffee_cents > 0 and a.pays = 'here'
                               and coalesce(b.status, 'open') not in ('paid', 'void')))) as open_orders
          from roastery_notice n join roastery r on r.id = n.roastery_id
          where n.withdrawn_at is null and r.status <> 'offboarded'
            and n.last_order_on < (now() + interval '100 years')::date`.execute(trx);
        return rows.map((r) => ({ ...recordOf(r), openOrders: r.open_orders, status: r.status }));
      }),

    close: (shopId) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roastery")
          .set({ accepts_orders: false })
          .where("id", "=", shopId)
          .where("accepts_orders", "=", true)
          .execute();
      }),

    allPaid: (shopId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ open: boolean }>`
          select exists (
            select 1 from posting p join account a on a.id = p.account_id
            where a.roastery_id = ${shopId}::uuid and p.payout_id is null
            group by a.code having sum(p.amount_cents) < 0
          ) or exists (
            select 1 from payout p join roastery r on r.id = p.roastery_id
            where r.id = ${shopId}::uuid and p.status in ('planned', 'failed')
              -- What came back from the bank of an owner before is not theirs.
              and (p.stripe_account_id is null or p.stripe_account_id = r.stripe_account_id)) as open`.execute(
          trx,
        );
        return rows[0]?.open !== true;
      }),

    leave: (o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("roastery")
          .set({ status: "offboarded", accepts_orders: false, left_at: now() })
          .where("id", "=", o.shopId)
          .execute();
        await trx
          .updateTable("listing")
          .set(
            o.removePage
              ? {
                  status: "removed",
                  removed_at: now(),
                  removed_by: "owner",
                  removed_because: "They stopped selling here and wanted no page.",
                }
              : { status: "public_info", hours: hoursBack(o.shopId) },
          )
          .where("roastery_id", "=", o.shopId)
          .execute();
        // A page without its shop shows facts only, so the pictures of the shop go.
        const photos = await trx
          .deleteFrom("listing_photo")
          .where("listing_id", "in", (e) =>
            e.selectFrom("listing").select("id").where("roastery_id", "=", o.shopId),
          )
          .returning("url")
          .execute();
        return photos.map((p) => p.url);
      }),
  };
}
