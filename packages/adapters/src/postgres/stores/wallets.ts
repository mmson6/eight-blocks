import type { WalletBook, WalletCardRecord } from "@eightblocks/core";
import type { Selectable } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";
import type { WalletCardTable } from "../schema";

const from = (c: Selectable<WalletCardTable>): WalletCardRecord => ({
  id: c.id,
  orderId: c.order_id,
  wallet: c.wallet,
  said: c.said,
  changedAt: c.changed_at,
});

/** Cards in the wallets of phones (`use-cases/orders/wallet.ts`). Nobody reads them but our server. */
export function walletStore(trx: Scoped): WalletBook {
  return {
    of: (orderId) =>
      asSystem(trx, async () =>
        (
          await trx
            .selectFrom("wallet_card")
            .selectAll()
            .where("order_id", "=", orderId)
            .orderBy("wallet")
            .execute()
        ).map(from),
      ),
    byId: (id) =>
      asSystem(trx, async () => {
        const c = await trx.selectFrom("wallet_card").selectAll().where("id", "=", id).executeTakeFirst();
        return c ? from(c) : null;
      }),
    make: (orderId, wallet, at) =>
      asSystem(trx, async () => {
        const c = await trx
          .insertInto("wallet_card")
          .values({ order_id: orderId, wallet, changed_at: at, created_at: at })
          // Nothing changes, but the row comes back.
          .onConflict((x) => x.columns(["order_id", "wallet"]).doUpdateSet({ wallet }))
          .returningAll()
          .executeTakeFirstOrThrow();
        return from(c);
      }),
    said: (id, { said, at, turns, endedAt }) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("wallet_card")
          .set({ said, turns_at: turns, ended_at: endedAt, ...(at ? { changed_at: at } : {}) })
          .where("id", "=", id)
          .execute();
      }),
    phonesOf: (id) =>
      asSystem(trx, async () =>
        (
          await trx
            .selectFrom("wallet_phone")
            .select("address")
            .distinct()
            .where("card_id", "=", id)
            .execute()
        ).map((p) => p.address),
      ),
    keepPhone: ({ id, device, address, at }) =>
      asSystem(trx, async () => {
        const had = await trx
          .selectFrom("wallet_phone")
          .select("device")
          .where("card_id", "=", id)
          .where("device", "=", device)
          .executeTakeFirst();
        await trx
          .insertInto("wallet_phone")
          .values({ card_id: id, device, address, created_at: at })
          .onConflict((x) => x.columns(["card_id", "device"]).doUpdateSet({ address }))
          .execute();
        return had === undefined;
      }),
    dropPhone: (id, device) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("wallet_phone").where("card_id", "=", id).where("device", "=", device).execute();
      }),
    dropAddress: (address) =>
      asSystem(trx, async () => {
        await trx.deleteFrom("wallet_phone").where("address", "=", address).execute();
      }),
    changedOn: (device, since) =>
      asSystem(trx, async () => {
        const all = await trx
          .selectFrom("wallet_card")
          .selectAll()
          .where("id", "in", (q) =>
            q.selectFrom("wallet_phone").select("card_id").where("device", "=", device),
          )
          .execute();
        if (all.length === 0) return null;
        return all.filter((c) => since === null || c.changed_at > since).map(from);
      }),
    due: (now) =>
      asSystem(trx, async () =>
        (
          await trx
            .selectFrom("wallet_card")
            .select("order_id")
            .distinct()
            .where("ended_at", "is", null)
            .where("turns_at", "<=", now)
            .limit(200)
            .execute()
        ).map((c) => c.order_id),
      ),
  };
}
