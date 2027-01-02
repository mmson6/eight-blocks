import type { TeamRole } from "@eightblocks/core";
import { isId, withActor, withLook } from "./actor";
import type { Database } from "./database";
import { asSystem } from "./roles";
import { roleFor } from "./team-role";

export type Role = TeamRole;

export interface AtWorkAs {
  readonly id: string;
  readonly role: Role;
  /** It is a tablet or a phone of the shop, and nobody has said "It is me" on it. */
  readonly isDevice: boolean;
  /** Somebody has, a moment ago. What is changed now was changed by this person. */
  readonly actsFor: string | null;
}

/** Who works where. Asked at every door of a shop, before the database asks once more by itself. */
export function makePeople(db: Database) {
  return {
    /** The shop with this id or address name, if this person works there, or if it is a tablet of this shop. */
    workAt: (userId: string, shop: string, now: Date): Promise<AtWorkAs | null> =>
      withLook(db, { kind: "user", userId }, async (trx) => {
        const row = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("roastery as r", "r.id", "m.roastery_id")
          .select(["r.id", "m.role"])
          .where("m.user_id", "=", userId)
          .where(isId(shop) ? "r.id" : "r.slug", "=", shop)
          .executeTakeFirst();
        if (!row) return null;
        if (row.role !== "device") return { id: row.id, role: row.role, isDevice: false, actsFor: null };
        return asSystem(trx, async () => {
          const as = await trx
            .selectFrom("shop_device as d")
            .leftJoin("roastery_member as p", (j) =>
              j.onRef("p.roastery_id", "=", "d.roastery_id").onRef("p.user_id", "=", "d.acts_for"),
            )
            .select(["d.acts_for", "d.acts_until", "p.role"])
            .where("d.user_id", "=", userId)
            .where("d.signed_out_at", "is", null)
            .executeTakeFirst();
          if (!as) return null;
          const isSomebody = as.acts_for !== null && as.acts_until !== null && as.acts_until > now;
          return isSomebody && as.role !== null
            ? { id: row.id, role: roleFor(as.role), isDevice: false, actsFor: as.acts_for }
            : { id: row.id, role: "staff" as const, isDevice: true, actsFor: null };
        });
      }),

    /**
     * A tablet that somebody has signed out, for three more days, and only to hand in what was tapped on it before (rule 34). null: it was
     * never one of this shop, or that is over.
     */
    wasTablet: (
      userId: string,
      shop: string,
    ): Promise<{ readonly id: string; readonly signedOutAt: Date } | null> =>
      withLook(db, { kind: "system" }, async (trx) => {
        const d = await trx
          .selectFrom("shop_device as d")
          .innerJoin("roastery as r", "r.id", "d.roastery_id")
          .select(["r.id", "d.signed_out_at"])
          .where("d.user_id", "=", userId)
          .where(isId(shop) ? "r.id" : "r.slug", "=", shop)
          .executeTakeFirst();
        return d?.signed_out_at ? { id: d.id, signedOutAt: d.signed_out_at } : null;
      }),

    /** The name they want to be called by. */
    rename: (userId: string, name: string): Promise<void> =>
      withActor(db, { kind: "system" }, async (trx) => {
        await trx.updateTable("auth_user").set({ name }).where("id", "=", userId).execute();
      }),

    /** One of our own people, and what they may do (Web 10.17). */
    ourStaff: (me: {
      readonly userId: string;
      readonly email: string;
    }): Promise<{
      readonly name: string;
      readonly can: "everything" | "answer_customers";
      readonly hasPasskey: boolean;
      /** The key was made with this account, and not with another one that has moved to their address. */
      readonly isTheirs: boolean;
    } | null> =>
      withLook(db, { kind: "system" }, async (trx) => {
        const row = await trx
          .selectFrom("our_staff")
          .select(["name", "can", "passkey_since", "passkey_of"])
          .where("email", "=", me.email)
          .where("removed_at", "is", null)
          .executeTakeFirst();
        return row
          ? {
              name: row.name,
              can: row.can,
              hasPasskey: row.passkey_since !== null,
              isTheirs: row.passkey_of === me.userId,
            }
          : null;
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
