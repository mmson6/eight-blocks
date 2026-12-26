import type { Who } from "@hereabouts/core";
import { sql, type Transaction } from "kysely";
import type { Database } from "./database";
import type { DB } from "./schema";
import { withoutLocks } from "./without-locks";

/** For whom a piece of database work is done. See `Who` in core. */
export type Actor = Who;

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
/** An address holds the id of a shop or its name. */
export const isId = (text: string): boolean => UUID.test(text);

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
  return begin(db, actor, work, "read write");
}

/**
 * The same, only to look: the database refuses every change, and no row is locked. A page waits for nobody, and nobody waits for
 * a page.
 */
export function withLook<T>(db: Database, actor: Actor, work: (trx: Scoped) => Promise<T>): Promise<T> {
  return begin(db, actor, (trx) => work(trx.withPlugin(withoutLocks)), "read only");
}

function begin<T>(
  db: Database,
  actor: Actor,
  work: (trx: Scoped) => Promise<T>,
  access: "read write" | "read only",
): Promise<T> {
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

  return db
    .transaction()
    .setAccessMode(access)
    .execute(async (trx) => {
      await sql`
      select set_config('role', ${role}, true),
             set_config('app.user_id', ${userId}, true),
             set_config('app.checkout_id', ${checkoutId}, true),
             set_config('app.support_roastery_id', ${supportId}, true)
    `.execute(trx);
      return work(trx);
    });
}
