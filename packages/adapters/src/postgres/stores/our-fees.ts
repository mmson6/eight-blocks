import { type FeeRule, type NamedPlan, type OurFees, plainDate, type Rates } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

const rulesOf = (rates: Rates) => [
  { acquisition: "platform" as const, order_seq: "first" as const, rate_bps: rates.first },
  { acquisition: "platform" as const, order_seq: "repeat" as const, rate_bps: rates.repeat },
  { acquisition: "roastery" as const, order_seq: "any" as const, rate_bps: rates.own },
];

/** Fee plans with their versions, and the agreement (Web 10.13). */
export function ourFeeStore(trx: Scoped): OurFees {
  return {
    plans: () =>
      asSystem(trx, async () => {
        const plans = await trx
          .selectFrom("fee_plan")
          .select(["id", "code", "family", "name", "starts_at"])
          .orderBy("created_at")
          .orderBy("code")
          .execute();
        const rules = await trx.selectFrom("fee_rule").selectAll().execute();
        return plans.map(
          (p): NamedPlan => ({
            id: p.id,
            code: p.code,
            family: p.family,
            name: p.name,
            startsAt: p.starts_at,
            rules: rules
              .filter((r) => r.fee_plan_id === p.id)
              .map(
                (r): FeeRule => ({
                  id: r.id,
                  acquisition: r.acquisition,
                  orderSeq: r.order_seq,
                  rateBps: r.rate_bps,
                }),
              ),
          }),
        );
      }),

    isUsed: (family) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ used: boolean }>`
          select exists (select 1 from roastery_fee_assignment a join fee_plan p on p.id = a.fee_plan_id
                         where p.family = ${family})
              or exists (select 1 from roastery_agreement g join fee_plan p on p.id = g.fee_plan_id
                         where p.family = ${family}) as used`.execute(trx);
        return rows[0]?.used === true;
      }),

    add: (o) =>
      asSystem(trx, async () => {
        const plan = await trx
          .insertInto("fee_plan")
          .values({
            code: o.code,
            family: o.family,
            name: o.name,
            starts_at: o.startsAt,
            told_at: o.toldAt,
            added_by: o.by,
            created_at: o.at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("fee_rule")
          .values(rulesOf(o.rates).map((r) => ({ fee_plan_id: plan.id, ...r })))
          .execute();
        return plan;
      }),

    rename: (family, name) =>
      asSystem(trx, async () => {
        await trx.updateTable("fee_plan").set({ name }).where("family", "=", family).execute();
      }),

    setRates: (planId, rates) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("fee_rule").where("fee_plan_id", "=", planId).execute();
        await trx
          .insertInto("fee_rule")
          .values(rulesOf(rates).map((r) => ({ fee_plan_id: planId, ...r })))
          .execute();
      }),

    remove: (planId, instead) =>
      asSystem(trx, async () => {
        for (const table of ["roastery_agreement", "roastery_fee_assignment"] as const) {
          const theirs = await trx
            .selectFrom(table)
            .select("id")
            .where("fee_plan_id", "=", planId)
            .limit(1)
            .executeTakeFirst();
          if (!theirs) continue;
          if (!instead) return false;
          await trx
            .updateTable(table)
            .set({ fee_plan_id: instead })
            .where("fee_plan_id", "=", planId)
            .execute();
        }
        // The rules first: the database looks at their plan before it lets them go.
        await trx.deleteFrom("fee_rule").where("fee_plan_id", "=", planId).execute();
        await trx.deleteFrom("fee_plan").where("id", "=", planId).execute();
        return true;
      }),

    shops: () =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          id: string;
          timezone: string;
          sells: boolean;
          signed: string | null;
          leaves: boolean;
        }>`
          select r.id, r.timezone, r.status in ('active', 'paused') as sells, g.family as signed,
                 exists (select 1 from roastery_notice n
                         where n.roastery_id = r.id and n.withdrawn_at is null) as leaves
          from roastery r
          left join lateral (
            select p.family from signature_that_counts(r.id) x join fee_plan p on p.id = x.fee_plan_id) g on true
          where r.status in ('active', 'paused') or (r.status = 'onboarding' and g.family is not null)
          order by r.created_at`.execute(trx);
        return rows.map((r) => ({
          id: r.id,
          timeZone: r.timezone,
          sells: r.sells,
          signed: r.sells ? null : r.signed,
          leaves: r.leaves,
        }));
      }),

    agreements: () =>
      asSystem(trx, async () =>
        (
          await trx
            .selectFrom("agreement_version")
            .select(["version", "starts_on"])
            .orderBy("starts_on")
            .execute()
        ).map((a) => ({ version: a.version, startsOn: plainDate(a.starts_on) })),
      ),

    addAgreement: (o) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("agreement_version")
          .values({
            version: o.version,
            starts_on: o.startsOn,
            file_key: o.fileKey,
            changes: [...o.changes],
            told_at: o.toldAt,
            created_at: o.at,
          })
          .execute();
      }),

    removeAgreement: (version) =>
      asSystem(trx, async () => {
        const gone = await trx
          .deleteFrom("agreement_version")
          .where("version", "=", version)
          .where((e) =>
            e.not(
              e.exists(
                e.selectFrom("roastery_agreement as g").select("g.id").where("g.version", "=", version),
              ),
            ),
          )
          .executeTakeFirst();
        return gone.numDeletedRows > 0n;
      }),

    signedShops: () =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select r.id from roastery r
          where r.status in ('active', 'paused', 'onboarding')
            and exists (select 1 from signature_that_counts(r.id))
          order by r.created_at`.execute(trx);
        return rows.map((r) => r.id);
      }),
  };
}
