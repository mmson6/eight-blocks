import { sql } from "kysely";
import { type Scoped, withActor } from "./actor";
import type { Database } from "./database";
import { asSystem } from "./roles";

/** Counts once more, and says how often it was with this time. */
export const countOnce = (trx: Scoped, key: string, since: Date): Promise<number> =>
  asSystem(trx, async () => {
    const { rows } = await sql<{ n: number }>`
      insert into call_count (key, since) values (${key}, ${since})
      on conflict (key, since) do update set n = call_count.n + 1 returning n`.execute(trx);
    return rows[0]?.n ?? 1;
  });

/** Counts that do not belong to a change of anything else. */
export function makeCallCounter(db: Database) {
  const system = { kind: "system" } as const;
  return {
    count: (key: string, since: Date): Promise<number> =>
      withActor(db, system, (trx) => countOnce(trx, key, since)),
    look: (key: string, since: Date): Promise<number> =>
      withActor(db, system, async (trx) => {
        const row = await trx
          .selectFrom("call_count")
          .select("n")
          .where("key", "=", key)
          .where("since", "=", since)
          .executeTakeFirst();
        return row?.n ?? 0;
      }),
  };
}
export type CallCounter = ReturnType<typeof makeCallCounter>;
