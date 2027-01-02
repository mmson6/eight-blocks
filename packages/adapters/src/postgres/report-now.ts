import { NotFound, type ReportFacts } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";
import { NEW_BAG_STATE } from "./open-matters";

/**
 * What decides how each of these reports stands, by its id. `reportNow`, `reportAtShop` and `reportForUs` in packages/core say the rest, each for its own
 * reader. Every page, list, email and use case asks here. Many reports cost one question, like a single one.
 */
export async function reportFacts(trx: Scoped, ids: readonly string[]): Promise<(id: string) => ReportFacts> {
  const { rows } = await sql<ReportFacts & { readonly id: string }>`
    select r.id, r.status, r.created_at as "createdAt", r.decided_at as "decidedAt", r.decided_by is not distinct from 'rule' as "isByRule",
      r.second_look_at as "secondLookAt", q.answer_by as "shopAnswersBy", r.cost_on as pays,
      r.roastery_agreed_at as "agreedAt", r.roastery_disagreed_at as "disagreedAt", r.shop_was_right as "shopWasRight",
      exists (select 1 from orders n where n.replaces_report_id = r.id and n.status <> 'draft' and ${NEW_BAG_STATE} <> 'off') as "hasNewBag",
      exists (select 1 from orders n where n.replaces_report_id = r.id and n.fulfilled_at is not null) as "gotNewBag",
      exists (select 1 from refund f where f.problem_report_id = r.id) as "hasRefund",
      exists (select 1 from order_choice c where c.order_id = r.order_id and c.chosen is null
              and c.options #>> '{offers,reportId}' = r.id::text) as "isChoosing",
      s.timezone as "timeZone", m.support_answer_hours as "answerHours"
    from problem_report r
    join orders o on o.id = r.order_id
    join roastery s on s.id = o.roastery_id
    join market m on m.id = s.market_id
    left join shop_question q on q.problem_report_id = r.id
    where r.id = any(${[...ids]}::uuid[])`.execute(trx);
  return (id) => {
    const facts = rows.find((r) => r.id === id);
    if (!facts) throw new NotFound("report");
    return facts;
  };
}
