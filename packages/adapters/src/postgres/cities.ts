import { sql } from "kysely";
import type { Scoped } from "./actor";

/**
 * In so many working hours one of us answers a question that belongs to no shop, and so to no city. The city that
 * promises the fastest answer counts.
 */
export async function ourAnswerHours(trx: Scoped): Promise<number> {
  const { rows } = await sql<{ hours: number | null }>`
    select min(support_answer_hours) as hours from market where status in ('live', 'paused')`.execute(trx);
  // Before the first city opens nobody writes to us. One working day.
  return rows[0]?.hours ?? 8;
}

/** When notices that can wait may leave, in the hours of this time zone: `from` until `until` (Web 10.16). */
export async function noticeHours(
  trx: Scoped,
  timeZone: string,
): Promise<{ readonly from: number; readonly until: number }> {
  const row = await trx
    .selectFrom("market")
    .select(["notice_from_hour", "notice_until_hour"])
    .orderBy(sql`timezone = ${timeZone}`, "desc")
    .orderBy(sql`status = 'live'`, "desc")
    .orderBy("created_at")
    .limit(1)
    .executeTakeFirst();
  return { from: row?.notice_from_hour ?? 7, until: row?.notice_until_hour ?? 21 };
}
