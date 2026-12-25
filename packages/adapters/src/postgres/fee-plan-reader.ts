import type { FeePlan, FeePlanReader, FeeRule } from "@hereabouts/core";
import { withActor } from "./actor";
import type { Database } from "./database";

/**
 * Postgres implementation of the FeePlanReader port.
 * Fee plans are readable only by the system role: a customer or a roastery member can
 * never query them directly, so this always runs as the system actor.
 */
export function makePostgresFeePlanReader(db: Database): FeePlanReader {
  return {
    loadPricingData(roasteryId) {
      return withActor(db, { kind: "system" }, async (trx) => {
        const planRows = await trx.selectFrom("fee_plan").select(["id", "code"]).execute();
        const ruleRows = await trx
          .selectFrom("fee_rule")
          .select(["id", "fee_plan_id", "acquisition", "order_seq", "rate_bps"])
          .execute();
        const assignmentRows = await trx
          .selectFrom("roastery_fee_assignment")
          .select(["fee_plan_id", "starts_at", "ends_at"])
          .where("roastery_id", "=", roasteryId)
          .execute();

        const rulesByPlan = new Map<string, FeeRule[]>();
        for (const r of ruleRows) {
          const list = rulesByPlan.get(r.fee_plan_id) ?? [];
          list.push({ id: r.id, acquisition: r.acquisition, orderSeq: r.order_seq, rateBps: r.rate_bps });
          rulesByPlan.set(r.fee_plan_id, list);
        }

        const plans: FeePlan[] = planRows.map((p) => ({
          id: p.id,
          code: p.code,
          rules: rulesByPlan.get(p.id) ?? [],
        }));

        return {
          plans,
          assignments: assignmentRows.map((a) => ({
            feePlanId: a.fee_plan_id,
            startsAt: a.starts_at,
            endsAt: a.ends_at,
          })),
        };
      });
    },
  };
}
