import type { Who } from "@eightblocks/core";
import { sql, type Transaction } from "kysely";
import { traceNow } from "../trace";
import type { Database } from "./database";
import { nowSpeaksAs, type Role } from "./roles";
import type { DB } from "./schema";
import { withoutLocks } from "./without-locks";

/** For whom a piece of database work is done. See `Who` in core. */
export type Actor = Who;

/** A transaction that already knows its actor. Repositories take this, never the raw pool. */
export type Scoped = Transaction<DB>;

const ROLE: Readonly<Record<Actor["kind"], Role>> = {
  system: "eb_system",
  visitor: "eb_app",
  user: "eb_app",
  guest: "eb_app",
  support: "eb_app",
  numbers: "eb_numbers",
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
 * a page. All of its questions are answered as things stood at the first one ("repeatable read"), so an order that is deleted meanwhile is
 * whole on the page, and a total fits the lines under it.
 */
export function withLook<T>(db: Database, actor: Actor, work: (trx: Scoped) => Promise<T>): Promise<T> {
  return begin(db, actor, work, "read only");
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
    .setIsolationLevel(access === "read only" ? "repeatable read" : "read committed")
    .setAccessMode(access)
    .execute(async (trx) => {
      await sql`
      select set_config('role', ${role}, true),
             set_config('app.user_id', ${userId}, true),
             set_config('app.checkout_id', ${checkoutId}, true),
             set_config('app.support_roastery_id', ${supportId}, true),
             set_config('app.trace', ${traceNow()?.id ?? ""}, true)
    `.execute(trx);
      const onlyLooks = access === "read only";
      const inside = onlyLooks ? trx.withPlugin(withoutLocks) : trx;
      nowSpeaksAs(inside, { role, onlyLooks });
      return work(inside);
    });
}
