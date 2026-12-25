import { sql, type Transaction } from "kysely";
import type { Database } from "./database";
import type { DB } from "./schema";

/**
 * Who a piece of database work is done for. The database enforces what each may see and
 * change (db/migrations/0003_row_level_security.sql).
 *
 * - system:  our own trusted code: checkout, payment webhooks, the worker, admin tools.
 * - visitor: nobody signed in. Public pages only.
 * - user:    a signed-in person. Sees their own orders; if they work at a roastery, its data.
 * - guest:   someone who opened the link in a receipt. Sees that one checkout.
 * - support: one of us, looking at one roastery's numbers. Sees them only while an owner's
 *            permission is running (support_access), and can change nothing.
 * - numbers: the nightly job that prepares reviews and reminders. Sees amounts, never people.
 *            `system` cannot read a roastery's numbers at all (migration 0008).
 */
export type Actor =
  | { readonly kind: "system" }
  | { readonly kind: "visitor" }
  | { readonly kind: "user"; readonly userId: string }
  | { readonly kind: "guest"; readonly checkoutId: string }
  | { readonly kind: "support"; readonly roasteryId: string }
  | { readonly kind: "numbers" };

/** A transaction that already knows its actor. Repositories take this, never the raw pool. */
export type Scoped = Transaction<DB>;

const ROLE: Readonly<Record<Actor["kind"], "hb_system" | "hb_app" | "hb_numbers">> = {
  system: "hb_system",
  visitor: "hb_app",
  user: "hb_app",
  guest: "hb_app",
  support: "hb_app",
  numbers: "hb_numbers",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Runs `work` in one transaction as the given actor.
 *
 * The settings are transaction-local (the third argument `true`), so they vanish at commit
 * or rollback and never leak to the next request on a pooled connection. This also means it
 * works behind a transaction-mode connection pooler.
 *
 * The API's login role has no rights of its own, so a query made outside this function
 * fails with "permission denied" instead of silently seeing everything.
 */
export function withActor<T>(db: Database, actor: Actor, work: (trx: Scoped) => Promise<T>): Promise<T> {
  const role = ROLE[actor.kind];
  const userId = actor.kind === "user" ? actor.userId : "";
  const checkoutId = actor.kind === "guest" ? actor.checkoutId : "";
  const supportId = actor.kind === "support" ? actor.roasteryId : "";

  if (actor.kind === "user" && userId.trim() === "") {
    throw new Error("A user actor needs a user id");
  }
  if (actor.kind === "guest" && !UUID.test(checkoutId)) {
    throw new Error("A guest actor needs a checkout id");
  }
  if (actor.kind === "support" && !UUID.test(supportId)) {
    throw new Error("A support actor needs a roastery id");
  }

  return db.transaction().execute(async (trx) => {
    await sql`
      select set_config('role', ${role}, true),
             set_config('app.user_id', ${userId}, true),
             set_config('app.checkout_id', ${checkoutId}, true),
             set_config('app.support_roastery_id', ${supportId}, true)
    `.execute(trx);
    return work(trx);
  });
}
