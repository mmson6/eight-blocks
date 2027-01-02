import { NotFound, OUR_TIME_ZONE, type TalkFacts, type TalkNow, talkNow } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";
import { ourAnswerHours } from "./cities";

interface Row extends Omit<TalkFacts, "timeZone" | "answerHours"> {
  readonly id: string;
  readonly timeZone: string | null;
  readonly answerHours: number | null;
}

/** How each of these conversations stands (`talkNow`), by its id. One that is about no shop has the hours of ours. */
export async function talksNow(
  trx: Scoped,
  ids: readonly string[],
  now: Date,
): Promise<(id: string) => TalkNow> {
  const { rows } = await sql<Row>`
    select t.id, t.status, t.created_at as "startedAt", t.last_line_at as "lastAt", t.solved_at as "solvedAt", t.was_all_right as "wasAllRight",
      coalesce((select max(l.created_at) from support_message l where l.thread_id = t.id and l.author = 'customer'), t.created_at) as "askedAt",
      r.timezone as "timeZone", m.support_answer_hours as "answerHours"
    from support_thread t
    left join orders o on o.id = t.order_id
    left join roastery r on r.id = coalesce(t.roastery_id, o.roastery_id)
    left join market m on m.id = r.market_id
    where t.id = any(${[...ids]}::uuid[])`.execute(trx);
  const ours = await ourAnswerHours(trx);
  return (id) => {
    const t = rows.find((r) => r.id === id);
    if (!t) throw new NotFound("conversation");
    return talkNow({ ...t, timeZone: t.timeZone ?? OUR_TIME_ZONE, answerHours: t.answerHours ?? ours }, now);
  };
}
