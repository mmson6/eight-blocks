import { cents, type PriceRow, type ShopOffer, type WholesaleBook } from "@eightblocks/core";
import type { Selectable } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { asSystem } from "../roles";
import type { WholesaleCoffeeTable, WholesaleShopTable } from "../schema";
import { only } from "./wholesale-rows";

const offerFrom = (o: Selectable<WholesaleShopTable>): ShopOffer => ({
  shopId: o.roastery_id,
  takesNew: o.takes_new,
  deliversMiles: o.delivers_miles,
  ships: o.ships,
  pickup: o.pickup,
  samples: o.samples,
  howToPay: o.how_to_pay,
  rates: { firstBps: o.first_bps, laterBps: o.later_bps, firstMonths: o.first_months },
});

const rowFrom = (r: Selectable<WholesaleCoffeeTable>): PriceRow => ({
  id: r.id,
  shopId: r.roastery_id,
  productId: r.product_id,
  name: r.name,
  price: r.price_cents === null ? null : cents(r.price_cents),
  onlyFor: r.only_account_id,
});
/** What a roaster offers to businesses: its list, its prices, and prices for one of them. */
export function offerRows(trx: Scoped) {
  return {
    // ---- what roasters offer ----------------------------------------------------------------------

    offer: (shopId) =>
      asSystem(trx, async () => {
        const row = await trx
          .selectFrom("wholesale_shop")
          .selectAll()
          .where("roastery_id", "=", shopId)
          .executeTakeFirst();
        return row ? offerFrom(row) : null;
      }),

    offers: (marketId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("wholesale_shop as w")
          .innerJoin("roastery as r", "r.id", "w.roastery_id")
          .selectAll("w")
          .where("r.market_id", "=", marketId)
          .where("r.takes_orders", "=", true)
          .execute();
        return rows.map(offerFrom);
      }),

    saveOffer: (o, by, at, agreed) =>
      asSystem(trx, async () => {
        const set = {
          takes_new: o.takesNew,
          delivers_miles: o.deliversMiles,
          ships: o.ships,
          pickup: o.pickup,
          samples: o.samples,
          how_to_pay: o.howToPay,
          updated_at: at,
        };
        const said = {
          first_bps: o.rates.firstBps,
          later_bps: o.rates.laterBps,
          first_months: o.rates.firstMonths,
          agreed_by: by,
          agreed_at: at,
        };
        await trx
          .insertInto("wholesale_shop")
          .values({ roastery_id: o.shopId, ...set, ...said })
          .onConflict((c) => c.column("roastery_id").doUpdateSet(agreed ? { ...set, ...said } : set))
          .execute();
      }),

    rows: (shopIds) =>
      asSystem(trx, async () => {
        if (shopIds.length === 0) return [];
        const rows = await trx
          .selectFrom("wholesale_coffee")
          .selectAll()
          .where("roastery_id", "in", [...shopIds])
          .where("removed_at", "is", null)
          .orderBy("only_account_id", (o) => o.asc().nullsFirst())
          .orderBy("sort_order")
          .orderBy("created_at")
          .orderBy("name")
          .execute();
        return rows.map(rowFrom);
      }),

    names: (rowIds) =>
      asSystem(trx, async () => {
        if (rowIds.length === 0) return {};
        const rows = await trx
          .selectFrom("wholesale_coffee as w")
          .leftJoin("product as p", "p.id", "w.product_id")
          .select((e) => ["w.id", e.fn.coalesce("p.name", "w.name").as("name")])
          .where("w.id", "in", [...rowIds])
          .execute();
        return Object.fromEntries(rows.map((r) => [r.id, r.name]));
      }),

    addRow: (r, at) =>
      asSystem(trx, async () => {
        const { place } = await trx
          .selectFrom("wholesale_coffee")
          .select((e) => e.fn.coalesce(e.fn.max("sort_order"), e.val(0)).as("place"))
          .where("roastery_id", "=", r.shopId)
          .executeTakeFirstOrThrow();
        const row = await trx
          .insertInto("wholesale_coffee")
          .values({
            roastery_id: r.shopId,
            product_id: r.productId,
            name: r.name,
            price_cents: r.price,
            only_account_id: r.onlyFor,
            sort_order: Number(place) + 1,
            created_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        return row.id;
      }),

    saveRow: (id, change) =>
      asSystem(trx, async () => {
        const set = only({ name: change.name, price_cents: change.price });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_coffee").set(set).where("id", "=", id).execute();
      }),

    removeRow: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("wholesale_coffee").set({ removed_at: at }).where("id", "=", id).execute();
      }),

    ownPrices: (accountIds) =>
      asSystem(trx, async () => {
        if (accountIds.length === 0) return [];
        const rows = await trx
          .selectFrom("wholesale_own_price")
          .selectAll()
          .where("account_id", "in", [...accountIds])
          .execute();
        return rows.map((r) => ({
          accountId: r.account_id,
          rowId: r.coffee_id,
          price: cents(r.price_cents),
        }));
      }),

    setOwnPrice: (o) =>
      asSystem(trx, async () => {
        if (o.price === null) {
          await trx
            .deleteFrom("wholesale_own_price")
            .where("account_id", "=", o.accountId)
            .where("coffee_id", "=", o.rowId)
            .execute();
          return;
        }
        const price = o.price;
        await trx
          .insertInto("wholesale_own_price")
          .values({
            account_id: o.accountId,
            coffee_id: o.rowId,
            roastery_id: o.shopId,
            price_cents: price,
          })
          .onConflict((c) => c.columns(["account_id", "coffee_id"]).doUpdateSet({ price_cents: price }))
          .execute();
      }),
  } satisfies Partial<WholesaleBook>;
}
