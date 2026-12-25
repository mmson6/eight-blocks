import type { Who } from "@hereabouts/core";
import { withActor } from "../actor";
import type { Database } from "../database";
import { asSystem } from "../roles";

/** What the top of every page says about the person who is signed in. */
export const readMe = (db: Database, who: Who & { readonly kind: "user" }, email: string) =>
  withActor(db, who, (trx) =>
    asSystem(trx, async () => {
      const orders = await trx
        .selectFrom("orders")
        .select((e) => e.fn.countAll<number>().as("n"))
        .where("user_id", "=", who.userId)
        .where("is_test", "=", false)
        .where("status", "in", ["placed", "scheduled", "roasted", "ready", "shipped"])
        .executeTakeFirstOrThrow();
      const following = await trx
        .selectFrom("roastery_follow")
        .select((e) => e.fn.countAll<number>().as("n"))
        .where("user_id", "=", who.userId)
        .executeTakeFirstOrThrow();
      const shops = await trx
        .selectFrom("roastery_member as m")
        .innerJoin("roastery as r", "r.id", "m.roastery_id")
        .select(["r.slug", "r.name", "m.role"])
        .where("m.user_id", "=", who.userId)
        .orderBy("r.name")
        .execute();
      const us = await trx
        .selectFrom("our_staff")
        .select("email")
        .where("email", "=", email)
        .where("removed_at", "is", null)
        .executeTakeFirst();
      return {
        ordersOnTheWay: Number(orders.n),
        following: Number(following.n),
        shops,
        us: us !== undefined,
      };
    }),
  );
