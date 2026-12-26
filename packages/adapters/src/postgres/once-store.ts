import { withActor } from "./actor";
import type { Database } from "./database";

/** A server that died in the middle leaves its key behind. After a minute somebody else may try. */
const GIVEN_UP_AFTER_MS = 60_000;

export type Begun =
  | { readonly state: "new" }
  | { readonly state: "done"; readonly answer: unknown }
  /** The same request is being worked on right now. */
  | { readonly state: "busy" }
  /** The key was used for another request. */
  | { readonly state: "other" };

/**
 * A slow phone sends the same request twice. The first one does the work, the second one gets the same answer
 * (docs/ARCHITECTURE.md, "Pressed twice").
 */
export function makeOnceStore(db: Database) {
  const system = { kind: "system" } as const;
  return {
    begin: (key: string, actor: string, hash: string, now: Date): Promise<Begun> =>
      withActor(db, system, async (trx) => {
        const made = await trx
          .insertInto("idempotency_key")
          .values({ key, actor, request_hash: hash, created_at: now })
          .onConflict((c) => c.doNothing())
          .executeTakeFirst();
        if (made.numInsertedOrUpdatedRows === 1n) return { state: "new" };
        const row = await trx
          .selectFrom("idempotency_key")
          .selectAll()
          .where("key", "=", key)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!row) return { state: "busy" };
        if (row.actor !== actor || row.request_hash !== hash) return { state: "other" };
        if (row.response !== null)
          return { state: "done", answer: (row.response as { answer: unknown }).answer };
        if (now.getTime() - row.created_at.getTime() < GIVEN_UP_AFTER_MS) return { state: "busy" };
        await trx.updateTable("idempotency_key").set({ created_at: now }).where("key", "=", key).execute();
        return { state: "new" };
      }),
    finish: (key: string, answer: unknown): Promise<void> =>
      withActor(db, system, async (trx) => {
        await trx
          .updateTable("idempotency_key")
          .set({ response: JSON.stringify({ answer }) })
          .where("key", "=", key)
          .execute();
      }),
    /** It did not work, so the same key may be used again. */
    forget: (key: string): Promise<void> =>
      withActor(db, system, async (trx) => {
        await trx.deleteFrom("idempotency_key").where("key", "=", key).execute();
      }),
  };
}
export type OnceStore = ReturnType<typeof makeOnceStore>;
