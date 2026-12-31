import type { FriendRecord, Friends } from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { FriendPickupTable } from "../schema";
import { tellLockScreens, theseOrders } from "./lock-screens";

const from = (f: Selectable<FriendPickupTable>): FriendRecord => ({
  orderId: f.order_id,
  email: f.email,
  createdAt: f.created_at,
  endedAt: f.ended_at,
});

export function friendStore(trx: Scoped): Friends {
  return {
    open: ({ orderId, tokenHash, email, at }) =>
      asSystem(trx, async () => {
        const row = { token_hash: tokenHash, email, created_at: at, ended_at: null };
        await trx
          .insertInto("friend_pickup")
          .values({ order_id: orderId, ...row })
          .onConflict((c) => c.column("order_id").doUpdateSet(row))
          .execute();
        // Whoever comes is somebody else now.
        await tellLockScreens(trx, theseOrders([orderId]), at);
      }),
    byToken: (tokenHash) =>
      asSystem(trx, async () => {
        const f = await trx
          .selectFrom("friend_pickup")
          .selectAll()
          .where("token_hash", "=", tokenHash)
          .executeTakeFirst();
        return f ? from(f) : null;
      }),
    of: (orderId) =>
      asSystem(trx, async () => {
        const f = await trx
          .selectFrom("friend_pickup")
          .selectAll()
          .where("order_id", "=", orderId)
          .where("ended_at", "is", null)
          .executeTakeFirst();
        return f ? from(f) : null;
      }),
    end: (orderId, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("friend_pickup")
          .set({ ended_at: at })
          .where("order_id", "=", orderId)
          .where("ended_at", "is", null)
          .execute();
        await tellLockScreens(trx, theseOrders([orderId]), at);
      }),
    goesOn: (orderId) =>
      asSystem(trx, async () => {
        await sql`update friend_pickup f set ended_at = null from orders o
                  where o.id = f.order_id and o.id = ${orderId} and f.ended_at = o.fulfilled_at`.execute(trx);
      }),
  };
}
