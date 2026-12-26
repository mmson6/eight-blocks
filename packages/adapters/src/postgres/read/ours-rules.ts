import {
  addDays,
  type FeePlan,
  localTime,
  NOTICE_DAYS,
  NotFound,
  OUR_TIME_ZONE,
  PLANS_WE_OFFER,
  type PlainDate,
  plainDate,
  planOn,
  type Rates,
  rateIn,
  versionOn,
  worthOf,
} from "@hereabouts/core";
import { sql } from "kysely";
import { type Scoped, withActor } from "../actor";
import { readPricingData } from "../fee-plan-reader";
import { asSystem } from "../roles";
import { makeTx } from "../unit";
import type { OursPageDeps } from "./ours-day";

// The rules that we set ourselves, as they stand today and as they will be (Web 10.13 to 10.17, 10.22).

const ratesOf = (p: FeePlan): Rates => ({
  first: rateIn(p, "platform", "first"),
  repeat: rateIn(p, "platform", "repeat"),
  own: rateIn(p, "roastery", "first"),
});

export function makeOursRulePages({ database, clock, secrets }: OursPageDeps) {
  const read = <T>(work: (trx: Scoped, at: Date) => Promise<T>): Promise<T> =>
    withActor(database, { kind: "system" }, (trx) => asSystem(trx, () => work(trx, clock.now())));
  const dayOf = (at: Date): PlainDate => localTime(at, OUR_TIME_ZONE).day;

  return {
    // ---- 10.13 Fees and the agreement ----------------------------------------------------------------------------

    fees: () =>
      read(async (trx, at) => {
        const tx = makeTx(trx, { kind: "system" }, clock, secrets);
        const today = dayOf(at);
        const plans = await tx.ourFees.plans();
        const shops = await tx.ourFees.shops();
        const on = new Map<string, number>();
        const count = (family: string) => on.set(family, (on.get(family) ?? 0) + 1);
        for (const s of shops) {
          if (s.signed) count(s.signed);
          else count(planOn(await readPricingData(trx, s.id), at).family);
        }
        const { rows: markets } = await sql<{
          id: string;
          name: string;
          places: number;
          months: number;
        }>`select id, name, partner_places as places, partner_months as months from market
           where status in ('live', 'paused') order by created_at`.execute(trx);
        const partners: { market: string; places: number; months: number; taken: number }[] = [];
        for (const m of markets) {
          const taken = await tx.setups.partnersSoFar(m.id);
          partners.push({
            market: m.name,
            places: m.places,
            months: m.months,
            taken: Math.min(taken, m.places),
          });
        }
        const agreements = await trx
          .selectFrom("agreement_version")
          .selectAll()
          .orderBy("starts_on", "desc")
          .limit(6)
          .execute();
        const { rows: signed } = await sql<{ slug: string; name: string; version: string }>`
          select r.slug, r.name, g.version from roastery r
          join lateral (select x.version from roastery_agreement x
                        where x.roastery_id = r.id and x.signed_at > coalesce(r.left_at, '-infinity')
                        order by x.signed_at desc limit 1) g on true
          where r.status in ('active', 'paused', 'onboarding') order by lower(r.name)`.execute(trx);
        const newest = agreements[0];
        const { rows: names } = await sql<{ slug: string; name: string }>`
          select slug, name from roastery where status in ('active', 'paused') order by lower(name)`.execute(
          trx,
        );
        return {
          today,
          /** The first day of a higher fee, and of a new agreement, if the letters leave today. */
          firstDay: addDays(today, NOTICE_DAYS),
          plans: await Promise.all(
            // The two that a new shop reads stand first.
            [...new Set<string>([...PLANS_WE_OFFER, ...plans.map((p) => p.family)])].map(async (family) => {
              const mine = plans.filter((p) => p.family === family);
              const coming = mine.find((p) => p.startsAt !== null && p.startsAt > at);
              const isOffered = (PLANS_WE_OFFER as readonly string[]).includes(family);
              const isUsed = await tx.ourFees.isUsed(family);
              return {
                family,
                name: mine[0]?.name ?? family,
                ...ratesOf(versionOn(plans, family, at)),
                shops: on.get(family) ?? 0,
                /** Its rates stay, and other ones are a new version with a first day. */
                keepsRates: isOffered || isUsed,
                coming: coming?.startsAt ? { on: dayOf(coming.startsAt), ...ratesOf(coming) } : null,
              };
            }),
          ),
          partners,
          agreement: newest
            ? {
                version: newest.version,
                startsOn: plainDate(newest.starts_on),
                fileKey: newest.file_key,
                changes: newest.changes,
                isComing: newest.starts_on > today,
                /** The one that counts until then. */
                before: agreements[1] ? { startsOn: plainDate(agreements[1].starts_on) } : null,
                shops: signed.length,
                signed: signed.filter((s) => s.version === newest.version).length,
                missing: signed
                  .filter((s) => s.version !== newest.version)
                  .map((s) => ({ slug: s.slug, name: s.name })),
              }
            : null,
          shops: names,
        };
      }),

    // ---- 10.14 The first-order discount ---------------------------------------------------------------------------

    discount: () =>
      read(async (trx, at) => {
        const versions = await makeTx(trx, { kind: "system" }, clock, secrets).ourDiscounts.running(at);
        const shown = versions.map((v) => ({
          amountCents: v.amount as number,
          onlyOurCustomers: v.onlyOurCustomers,
          atMostOurFee: v.atMostOurFee,
          from: dayOf(v.startsAt),
          until: v.endsAt && addDays(dayOf(v.endsAt), -1),
          isComing: v.startsAt > at,
        }));
        const since = new Date(at.getTime() - 30 * 86_400_000);
        // A person who is new by account and email, and whose card or address has bought there before. Cost and commission come
        // from the books, so what was given back is out of both.
        const { rows } = await sql<{ used: number; cost: number; commission: number; blocked: number }>`
          with had as (
            select p.order_id from promo_redemption p join orders o on o.id = p.order_id
            where o.placed_at >= ${since} and not o.is_test and o.status <> 'draft' and p.given_back_at is null
          ), booked as (
            select a.code, s.amount_cents from posting s
            join account a on a.id = s.account_id
            join journal_entry e on e.id = s.journal_entry_id
            join had on had.order_id = e.order_id
            where a.code in ('promo_expense', 'commission_revenue')
          )
          select (select count(*)::int from had) as used,
                 (select coalesce(sum(amount_cents), 0)::int from booked where code = 'promo_expense') as cost,
                 (select coalesce(-sum(amount_cents), 0)::int from booked where code = 'commission_revenue') as commission,
                 (select count(*)::int from orders o join checkout c on c.id = o.checkout_id
                  where o.placed_at >= ${since} and not o.is_test and o.status <> 'draft'
                    and o.replaces_order_id is null and o.acquisition = 'platform' and o.order_seq = 'repeat'
                    and not exists (
                      select 1 from orders x join checkout y on y.id = x.checkout_id
                      where x.roastery_id = o.roastery_id and x.id <> o.id and x.placed_at <= o.placed_at
                        and x.status <> 'draft' and (y.user_id = c.user_id or y.guest_email = c.guest_email))) as blocked`.execute(
          trx,
        );
        const off = await trx
          .selectFrom("switch")
          .select("enabled")
          .where("key", "=", "first_order_discount")
          .executeTakeFirst();
        return {
          today: dayOf(at),
          now: shown.find((v) => !v.isComing) ?? null,
          next: shown.find((v) => v.isComing) ?? null,
          /** The switch for a bad day is off, so nobody gets it, whatever stands here (Web 10.22). */
          isSwitchedOff: off?.enabled === false,
          last30: rows[0] ?? { used: 0, cost: 0, commission: 0, blocked: 0 },
        };
      }),

    // ---- 10.14 Points ---------------------------------------------------------------------------------------------

    points: () =>
      read(async (trx, at) => {
        const versions = await makeTx(trx, { kind: "system" }, clock, secrets).ourPoints.versions(at);
        const shown = versions.map(({ id: _, startsAt, ...rules }) => ({
          ...rules,
          forADollar: rules.forADollar as 100 | 50 | 25 | 20 | 10,
          from: dayOf(startsAt),
        }));
        const [now, next = null] = shown;
        if (!now) throw new NotFound("points_policy");
        const since = new Date(at.getTime() - 30 * 86_400_000);
        const { rows } = await sql<{
          points: number;
          people: number;
          given: number;
          used: number;
          used_cents: number;
          ended: number;
        }>`
          select (select coalesce(sum(delta), 0)::int from points_ledger) as points,
                 (select count(*)::int from (select 1 from points_ledger group by user_id having sum(delta) > 0) h) as people,
                 coalesce(sum(l.delta) filter (where l.reason in ('earn', 'take_back', 'adjust', 'invite', 'invited')), 0)::int as given,
                 coalesce(-sum(l.delta) filter (where l.reason in ('redeem', 'give_back')), 0)::int as used,
                 (select coalesce(sum(p.amount_cents), 0)::int from posting p
                  join account a on a.id = p.account_id join journal_entry e on e.id = p.journal_entry_id
                  where a.code = 'points_liability' and e.kind in ('order_paid', 'refund')
                    and e.occurred_at >= ${since}) as used_cents,
                 coalesce(-sum(l.delta) filter (where l.reason = 'expire'), 0)::int as ended
          from points_ledger l where l.created_at >= ${since}`.execute(trx);
        const s = rows[0] ?? { points: 0, people: 0, given: 0, used: 0, used_cents: 0, ended: 0 };
        const today = dayOf(at);
        return {
          today,
          firstDay: addDays(today, NOTICE_DAYS),
          now,
          next,
          out: { points: s.points, worthCents: worthOf(s.points, now) as number, people: s.people },
          last30: { given: s.given, used: s.used, usedCents: s.used_cents, ended: s.ended },
        };
      }),
  };
}
