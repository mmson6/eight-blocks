import {
  addDays,
  type FeePlan,
  localTime,
  NOTICE_DAYS,
  OUR_TIME_ZONE,
  PLANS_WE_OFFER,
  type PlainDate,
  plainDate,
  planOn,
  type Rates,
  rateIn,
  versionOn,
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
  };
}
