import { sql } from "kysely";
import type { Scoped } from "./actor";

type Role = "hb_app" | "hb_system" | "hb_numbers";

/**
 * Some rows only our own trusted code may write: the books, the outbox, amounts. A use case that runs for a
 * customer or a shop reads as that person, so the database decides what they may see. The result is then
 * written with this, in the same transaction. The person stays known (`app.user_id`).
 */
export async function asSystem<T>(trx: Scoped, work: () => Promise<T>): Promise<T> {
  const { rows } = await sql<{ role: Role }>`
    select current_user::text as role, set_config('role', 'hb_system', true)`.execute(trx);
  const before = rows[0]?.role ?? "hb_app";
  if (before === "hb_system") return work();
  const result = await work();
  // After an error the transaction is over anyway, so only a good end needs the way back.
  await sql`select set_config('role', ${before}, true)`.execute(trx);
  return result;
}
