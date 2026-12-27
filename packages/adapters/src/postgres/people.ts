import { isId, withActor, withLook } from "./actor";
import type { Database } from "./database";

export type Role = "owner" | "manager" | "staff" | "accountant";

/** Who works where. Asked at every door of a shop, before the database asks once more by itself. */
export function makePeople(db: Database) {
  return {
    /** The shop with this id or address name, if this person works there. */
    workAt: (userId: string, shop: string): Promise<{ readonly id: string; readonly role: Role } | null> =>
      withLook(db, { kind: "user", userId }, async (trx) => {
        const row = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("roastery as r", "r.id", "m.roastery_id")
          .select(["r.id", "m.role"])
          .where("m.user_id", "=", userId)
          .where(isId(shop) ? "r.id" : "r.slug", "=", shop)
          .executeTakeFirst();
        return row ?? null;
      }),

    /** The name they want to be called by. */
    rename: (userId: string, name: string): Promise<void> =>
      withActor(db, { kind: "system" }, async (trx) => {
        await trx.updateTable("auth_user").set({ name }).where("id", "=", userId).execute();
      }),

    /** One of our own people, and what they may do (Web 10.17). */
    ourStaff: (
      email: string,
    ): Promise<{
      readonly name: string;
      readonly can: "everything" | "answer_customers";
      readonly hasPasskey: boolean;
    } | null> =>
      withLook(db, { kind: "system" }, async (trx) => {
        const row = await trx
          .selectFrom("our_staff")
          .select(["name", "can", "passkey_since"])
          .where("email", "=", email)
          .where("removed_at", "is", null)
          .executeTakeFirst();
        return row ? { name: row.name, can: row.can, hasPasskey: row.passkey_since !== null } : null;
      }),

    /** A shop that we type in after a visit, until its owner presses the button in our email (Web 10.23). */
    weTypeIn: (shop: string): Promise<{ readonly id: string } | null> =>
      withLook(db, { kind: "system" }, async (trx) => {
        const row = await trx
          .selectFrom("prepared_shop as p")
          .innerJoin("roastery as r", "r.id", "p.roastery_id")
          .select("r.id")
          .where(isId(shop) ? "r.id" : "r.slug", "=", shop)
          .where("p.opened_at", "is", null)
          .executeTakeFirst();
        return row ?? null;
      }),

    /** A shop whose owner lets us look at its numbers right now (Web 18.6). */
    letsUsLook: (shop: string, now: Date): Promise<{ readonly id: string; readonly until: Date } | null> =>
      withLook(db, { kind: "system" }, async (trx) => {
        const row = await trx
          .selectFrom("support_access as s")
          .innerJoin("roastery as r", "r.id", "s.roastery_id")
          .select(["r.id", "s.until_at"])
          .where(isId(shop) ? "r.id" : "r.slug", "=", shop)
          .where("s.revoked_at", "is", null)
          .where("s.until_at", ">", now)
          .orderBy("s.until_at", "desc")
          .limit(1)
          .executeTakeFirst();
        return row ? { id: row.id, until: row.until_at } : null;
      }),

    /** eightblocks.market/bluedoor. Only shops that are here have such an address. */
    shopByLink: (
      name: string,
    ): Promise<{ readonly id: string; readonly slug: string; readonly market: string } | null> =>
      withLook(db, { kind: "system" }, async (trx) => {
        const row = await trx
          .selectFrom("roastery as r")
          .innerJoin("market as m", "m.id", "r.market_id")
          .select(["r.id", "r.slug", "m.slug as market"])
          .where("r.link_name", "=", name)
          .where("r.status", "in", ["active", "paused"])
          .executeTakeFirst();
        return row ?? null;
      }),

    /** Whether this order, or this payment, is this person's own. */
    isTheirs: (userId: string, what: { readonly number?: string; readonly checkoutId?: string }) =>
      withLook(db, { kind: "user", userId }, async (trx) => {
        const row = await trx
          .selectFrom("checkout as c")
          .select("c.id")
          .where("c.user_id", "=", userId)
          .$if(what.checkoutId !== undefined, (q) => q.where("c.id", "=", what.checkoutId ?? ""))
          .$if(what.number !== undefined, (q) =>
            q.where((e) =>
              e.exists(
                e
                  .selectFrom("orders as o")
                  .select("o.id")
                  .whereRef("o.checkout_id", "=", "c.id")
                  .where("o.number", "=", what.number ?? ""),
              ),
            ),
          )
          .limit(1)
          .executeTakeFirst();
        return row !== undefined;
      }),

    /** Which of these payments a guest's browser knows holds the order with this number. */
    checkoutOf: (number: string, among: readonly string[]): Promise<string | null> =>
      withLook(db, { kind: "system" }, async (trx) => {
        if (among.length === 0) return null;
        const row = await trx
          .selectFrom("orders")
          .select("checkout_id")
          .where("number", "=", number)
          .where("checkout_id", "in", [...among])
          .executeTakeFirst();
        return row?.checkout_id ?? null;
      }),
  };
}
export type People = ReturnType<typeof makePeople>;
