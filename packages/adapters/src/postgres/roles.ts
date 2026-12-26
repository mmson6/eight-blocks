import { sql } from "kysely";
import type { Scoped } from "./actor";

export type Role = "hb_app" | "hb_system" | "hb_numbers";

interface Speaking {
  role: Role;
  /** Nothing can change in it, so what was read once is still true. */
  readonly onlyLooks: boolean;
}
/** As whom each open transaction speaks right now. `withActor` and `withLook` write it down when it begins. */
const speaksAs = new WeakMap<Scoped, Speaking>();
export const nowSpeaksAs = (trx: Scoped, at: Speaking): void => void speaksAs.set(trx, at);
export const speaking = (trx: Scoped): Readonly<Speaking> | undefined => speaksAs.get(trx);

/**
 * Some rows only our own trusted code may write: the books, the outbox, amounts. A use case that runs for a
 * customer or a shop reads as that person, so the database decides what they may see. The result is then
 * written with this, in the same transaction. The person stays known (`app.user_id`).
 */
export async function asSystem<T>(trx: Scoped, work: () => Promise<T>): Promise<T> {
  const at = speaksAs.get(trx);
  if (!at) throw new Error("This transaction was not begun by withActor or withLook");
  const before = at.role;
  if (before === "hb_system") return work();
  const speak = async (role: Role) => {
    await sql`select set_config('role', ${role}, true)`.execute(trx);
    at.role = role;
  };
  await speak("hb_system");
  try {
    const result = await work();
    await speak(before);
    return result;
  } catch (error) {
    // A use case can catch a no of ours and go on, and then it is that person again. If the database said no, the transaction is
    // over, and so is this.
    await speak(before).catch(() => undefined);
    throw error;
  }
}
