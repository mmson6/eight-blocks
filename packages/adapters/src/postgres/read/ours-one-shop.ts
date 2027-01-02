import {
  addDays,
  commissionFor,
  firstDayForPlan,
  lastDayOf,
  lastPayoutDay,
  type PlainDate,
  type PricingData,
  paperNow,
  plainDate,
  planOn,
  rateIn,
  type Tx,
  taxRateOn,
  versionOn,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { isPerson } from "../team-role";

// What the page of one shop says about it, for us, part by part (Web 10.8). `day` is the day in the time zone of the shop.

type DayOf = (moment: Date) => PlainDate;

export async function papersOf(trx: Scoped, shop: string, day: DayOf, today: PlainDate) {
  const papers = await trx
    .selectFrom("roastery_license")
    .selectAll()
    .where("roastery_id", "=", shop)
    .orderBy("created_at", "desc")
    .limit(8)
    .execute();
  return papers.map((p) => ({
    id: p.id,
    kind: p.kind,
    number: p.number,
    state: paperNow({
      status: p.status,
      until: p.valid_until && plainDate(p.valid_until),
      note: p.decided_note,
      checkedOn: p.decided_at && day(p.decided_at),
      today,
    }),
    sentOn: day(p.created_at),
    fileKey: p.file_key,
  }));
}

export async function teamOf(trx: Scoped, shop: string) {
  const team = await trx
    .selectFrom("roastery_member as m")
    .innerJoin("auth_user as u", "u.id", "m.user_id")
    .select(["u.id", "u.name", "u.email", "m.role"])
    .where("m.roastery_id", "=", shop)
    .where("m.role", "!=", "device")
    .orderBy(sql`array_position(array['owner', 'manager', 'staff', 'accountant'], m.role)`)
    .orderBy("m.created_at")
    .execute();
  return team.filter(isPerson);
}

export async function coffeesOf(trx: Scoped, shop: string) {
  const { rows } = await sql<{
    published: number;
    drafts: number;
    withoutTaste: number;
    withoutPrice: number;
  }>`
    select count(*) filter (where p.status = 'published')::int as published,
      count(*) filter (where p.status = 'draft')::int as drafts,
      count(*) filter (where p.status = 'published' and p.flavor_family is null)::int as "withoutTaste",
      count(*) filter (where p.status = 'published' and not exists (
        select 1 from product_variant v where v.product_id = p.id and v.available and v.price_cents > 0))::int
        as "withoutPrice"
    from product p where p.roastery_id = ${shop}::uuid`.execute(trx);
  return rows[0] ?? { published: 0, drafts: 0, withoutTaste: 0, withoutPrice: 0 };
}

/** The agreement as they signed it last. */
export const signedBy = (trx: Scoped, shop: string) =>
  trx
    .selectFrom("roastery_agreement as g")
    .innerJoin("fee_plan as p", "p.id", "g.fee_plan_id")
    .select(["g.version", "g.signed_at", "g.signed_name", "g.signed_title", "g.fee_plan_months"])
    .select(["p.code", "p.name"])
    .where("g.roastery_id", "=", shop)
    .orderBy("g.signed_at", "desc")
    .limit(1)
    .executeTakeFirst();
type Signed = NonNullable<Awaited<ReturnType<typeof signedBy>>>;

/** They have asked us to open, and for which day. */
export async function openingOf(trx: Scoped, shop: string, day: DayOf) {
  const sent = await trx
    .selectFrom("opening_check as c")
    .leftJoin("auth_user as u", "u.id", "c.sent_by")
    .select(["c.sent_at", "c.opens_at", "c.answer", "c.what_to_change", "u.name as by"])
    .where("c.roastery_id", "=", shop)
    .orderBy("c.sent_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return sent
    ? {
        on: day(sent.opens_at),
        sentAt: sent.sent_at,
        by: sent.by,
        answer: sent.answer,
        whatToChange: sent.what_to_change,
      }
    : null;
}

export async function noticeOf(trx: Scoped, shop: string, day: DayOf, reportDays: number) {
  const notice = await trx
    .selectFrom("roastery_notice")
    .selectAll()
    .where("roastery_id", "=", shop)
    .where("withdrawn_at", "is", null)
    .executeTakeFirst();
  if (!notice) return null;
  const lastOrderOn = plainDate(notice.last_order_on);
  return {
    byUs: notice.by_us,
    because: notice.because ?? notice.feedback,
    givenOn: day(notice.given_at),
    lastOrderOn,
    lastPayoutOn: lastPayoutDay(addDays(lastOrderOn, 5), reportDays),
  };
}

/** Until then the owner lets us look at its numbers. */
export async function mayLookUntil(trx: Scoped, shop: string, at: Date): Promise<Date | null> {
  const look = await trx
    .selectFrom("support_access")
    .select("until_at")
    .where("roastery_id", "=", shop)
    .where("revoked_at", "is", null)
    .where("until_at", ">", at)
    .orderBy("until_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return look?.until_at ?? null;
}

export const hintsOf = (trx: Scoped, market: string) =>
  trx
    .selectFrom("license_hint")
    .select(["place", "paper"])
    .where("market_id", "=", market)
    .orderBy("sort_order")
    .execute();

/** Once a year we ask whether their details are still right. */
export async function detailsOf(trx: Scoped, shop: string, day: DayOf) {
  const details = await trx
    .selectFrom("details_check")
    .select(["asked_at", "answered_at"])
    .where("roastery_id", "=", shop)
    .orderBy("year", "desc")
    .limit(1)
    .executeTakeFirst();
  return details
    ? { askedOn: day(details.asked_at), answeredOn: details.answered_at ? day(details.answered_at) : null }
    : null;
}

export async function historyOf(trx: Scoped, slug: string) {
  const history = await trx
    .selectFrom("audit_log as a")
    .leftJoin("our_staff as o", "o.email", "a.actor")
    .select(["a.id", "a.actor", "o.name", "a.action", "a.before", "a.after", "a.because", "a.created_at"])
    .where("a.target_kind", "=", "roastery")
    .where("a.target_id", "=", slug)
    .orderBy("a.id", "desc")
    .limit(12)
    .execute();
  return history.map((h) => ({
    id: String(h.id),
    by: h.name ?? h.actor,
    what: h.action,
    before: h.before as Record<string, unknown> | null,
    after: h.after as Record<string, unknown> | null,
    because: h.because,
    at: h.created_at,
  }));
}

/** The town takes something on coffee, and something else on mugs. Neighbors differ, so somebody looks it up. */
export async function taxOf(
  trx: Scoped,
  tx: Tx,
  at: { readonly region: string; readonly town: string | null },
  today: PlainDate,
) {
  const { region, town } = at;
  if (!town) return { town, coffeeBps: null, otherBps: null, checkedOn: null };
  const rates = await tx.shopping.taxRates([region]);
  const checked = await trx
    .selectFrom("sales_tax_rate")
    .select((e) => e.fn.max("checked_on").as("on"))
    .where("region", "=", region)
    .where("town", "=", town)
    .executeTakeFirst();
  return {
    town,
    coffeeBps: taxRateOn(rates, { region, town }, "groceries", today),
    otherBps: taxRateOn(rates, { region, town }, "general", today),
    checkedOn: checked?.on ? plainDate(checked.on) : null,
  };
}

/** What a shop pays us: now or from its opening day on, what comes after that, and what it could have instead. */
export async function feesOf(
  trx: Scoped,
  pricing: PricingData,
  s: {
    readonly isOpen: boolean;
    readonly opensOn: PlainDate | null;
    /** null: nothing is signed that still counts. */
    readonly signed: Signed | null;
    readonly timeZone: string;
  },
  at: Date,
  day: DayOf,
) {
  // One name for all the versions of a plan. The newest one says how it is called.
  const names = await trx.selectFrom("fee_plan").select(["family", "name"]).orderBy("created_at").execute();
  const nameOf = (family: string) => names.findLast((p) => p.family === family)?.name ?? family;
  const familyOf = (code: string) => pricing.plans.find((p) => p.code === code)?.family ?? code;
  const nameOn = (moment: Date) => ({ on: day(moment), name: nameOf(planOn(pricing, moment).family) });
  const dayBefore = (moment: Date | null | undefined) => (moment ? addDays(day(moment), -1) : null);
  const running = pricing.assignments
    .filter((a) => a.startsAt <= at && (a.endsAt === null || a.endsAt > at))
    .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())[0];
  const coming = pricing.assignments
    .filter((a) => a.startsAt > at)
    .sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())[0];

  const counts = () => {
    const code = familyOf(
      commissionFor(pricing, { acquisition: "platform", orderSeq: "first", at }).planCode,
    );
    const changesAt = running?.endsAt ?? coming?.startsAt;
    return {
      code,
      name: nameOf(code),
      from: running ? day(running.startsAt) : null,
      until: dayBefore(running?.endsAt),
      next: changesAt ? nameOn(changesAt) : null,
    };
  };
  const willCount = (signed: Signed) => {
    const { opensOn } = s;
    const until = opensOn && lastDayOf({ planCode: signed.code, months: signed.fee_plan_months }, opensOn);
    return {
      code: familyOf(signed.code),
      name: signed.name,
      from: opensOn,
      until,
      next: until ? { on: addDays(until, 1), name: nameOf("standard") } : null,
    };
  };
  const given = s.isOpen || !s.signed ? undefined : (coming ?? running);
  const today = day(at);
  return {
    plan: s.isOpen ? counts() : s.signed && willCount(s.signed),
    /** Something cheaper that we gave it before it opens. */
    given: given
      ? {
          name: nameOf(pricing.plans.find((p) => p.id === given.feePlanId)?.family ?? ""),
          from: day(given.startsAt),
          until: dayBefore(given.endsAt),
        }
      : null,
    plans: [...new Set(names.map((n) => n.family))].map((family) => {
      const p = versionOn(pricing.plans, family, at);
      return {
        code: family,
        name: nameOf(family),
        first: rateIn(p, "platform", "first"),
        repeat: rateIn(p, "platform", "repeat"),
        own: rateIn(p, "roastery", "first"),
        /** The first day on which this shop could have it. */
        firstDay: s.isOpen ? firstDayForPlan(pricing, { family, from: at, until: null }, today) : today,
      };
    }),
  };
}
