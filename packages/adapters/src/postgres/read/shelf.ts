import {
  addDays,
  type Cents,
  type CoffeeRecord,
  cents,
  localTime,
  lookAtCoffee,
  type Missing,
  NotFound,
  priceChange,
  type RecipeRecord,
  type RhythmRecord,
  type StoreChangeRecord,
  type StoreRecord,
  sharedDays,
  type Warning,
} from "@hereabouts/core";
import { sql } from "kysely";
import { type Scoped, withActor } from "../actor";
import { loadShops } from "../menu";
import { asSystem } from "../roles";
import { bagsOrdered, catalogStore, loadCoffees } from "../stores/catalog";
import { loadRhythms } from "../stores/days";
import { ownStoreStore } from "../stores/imports";
import { mustWorkAt } from "../stores/shops";
import { type KeepsOnPage, keptFrom, type LotRow, loadCosts, type ShopCosts } from "./costs";
import type { At, WorkPageDeps } from "./work";

// The shelf of a shop, for its team (Web 8.1 to 8.3, 8.11 to 8.17, 8.20 to 8.22). Read as the person themselves, so
// what a bag leaves comes back only for whoever may see the numbers.

export interface CoffeeOnShelf {
  readonly coffee: CoffeeRecord;
  readonly photo: { readonly key: string; readonly alt: string } | null;
  readonly missing: readonly Missing[];
  readonly warnings: readonly Warning[];
  readonly ordered: number;
  /** By size. null: a number is missing, or it is not theirs to see. */
  readonly keeps: ReadonlyMap<string, KeepsOnPage | null>;
}
export interface CoffeeOnPage extends CoffeeOnShelf {
  readonly photos: readonly {
    readonly id: string;
    readonly key: string;
    readonly alt: string;
    readonly turnedAway: "text_in_picture" | "not_yours" | "too_small" | "not_coffee" | null;
  }[];
  readonly recipes: readonly RecipeRecord[];
  readonly lots: readonly LotRow[] | null;
  readonly lossBps: number | null;
  readonly sold: { readonly bags: number; readonly people: number };
  readonly changedAt: Date;
  readonly changedBy: string | null;
  readonly rhythms: readonly RhythmRecord[];
}
export interface GoodOnPage {
  readonly id: string;
  readonly name: string;
  readonly price: Cents;
  readonly from: boolean;
  readonly shown: boolean;
  readonly photo: string | null;
}

const seesNumbers = (at: At): boolean => at.role !== "staff";
const mainSizeOf = (c: CoffeeRecord) => c.sizes.find((s) => s.available) ?? c.sizes[0] ?? null;

export function makeShelfPages({ database, clock }: WorkPageDeps) {
  const read = <T>(at: At, work: (trx: Scoped, now: Date) => Promise<T>): Promise<T> =>
    withActor(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId);
      return work(trx, clock.now());
    });

  const costsFor = (
    trx: Scoped,
    now: Date,
    at: At,
    coffees: readonly CoffeeRecord[],
  ): Promise<ShopCosts | null> =>
    seesNumbers(at) ? loadCosts(trx, now, at.shopId, coffees) : Promise.resolve(null);

  const keepsOf = (costs: ShopCosts | null, c: CoffeeRecord): Map<string, KeepsOnPage | null> =>
    new Map(c.sizes.map((s) => [s.id, costs && keptFrom(costs, c, s)]));

  /** Bags that are too old to sell are off the page, and nobody has to take them off. */
  async function fresh(
    trx: Scoped,
    now: Date,
    shopId: string,
    coffees: CoffeeRecord[],
  ): Promise<CoffeeRecord[]> {
    const shop = (await loadShops(trx, now, [shopId])).get(shopId);
    if (!shop) throw new NotFound("roastery");
    const oldest = addDays(localTime(now, shop.timeZone).day, -shop.market.readySaleDays);
    return coffees.map((c) => ({
      ...c,
      sizes: c.sizes.map((s) => (s.ready && s.ready.roastedOn < oldest ? { ...s, ready: null } : s)),
    }));
  }

  const everything = async (trx: Scoped, now: Date, at: At): Promise<CoffeeRecord[]> =>
    fresh(trx, now, at.shopId, await loadCoffees(trx, at.shopId));

  return {
    shelf: (at: At) =>
      read(at, async (trx, now) => {
        const all = await everything(trx, now, at);
        const costs = await costsFor(trx, now, at, all);
        const ids = all.map((c) => c.id);
        const photos = await photosOf(trx, ids);
        const ordered = await bagsOrdered(trx, ids);
        const changes =
          at.role === "staff" ? 0 : (await ownStoreStore(trx, at.who).waiting(at.shopId)).length;
        return {
          coffees: all.map(
            (c): CoffeeOnShelf => ({
              coffee: c,
              photo: photos.find((p) => p.coffeeId === c.id && p.turnedAway === null) ?? null,
              ...lookAtCoffee(c, all),
              ordered: ordered.get(c.id) ?? 0,
              keeps: keepsOf(costs, c),
            }),
          ),
          rhythms: await loadRhythms(trx, at.shopId),
          storeChanges: changes,
          seesNumbers: costs !== null && all.some((c) => c.sizes.some((s) => keptFrom(costs, c, s) !== null)),
        };
      }),

    coffee: (at: At, id: string): Promise<CoffeeOnPage> =>
      read(at, async (trx, now) => {
        const all = await everything(trx, now, at);
        const c = all.find((x) => x.id === id);
        if (!c) throw new NotFound("coffee");
        const costs = await costsFor(trx, now, at, all);
        const photos = await photosOf(trx, [id]);
        const row = await trx
          .selectFrom("product")
          .select(["updated_at", "last_changed_by"])
          .where("id", "=", id)
          .executeTakeFirstOrThrow();
        const byName = row.last_changed_by && row.last_changed_by !== "system" ? row.last_changed_by : null;
        const sold = await asSystem(trx, async () => {
          const name = byName
            ? await trx.selectFrom("auth_user").select("name").where("id", "=", byName).executeTakeFirst()
            : undefined;
          const n = await trx
            .selectFrom("order_item as i")
            .innerJoin("orders as o", "o.id", "i.order_id")
            .innerJoin("checkout as k", "k.id", "o.checkout_id")
            .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
            .select([
              (e) => e.fn.sum<string | null>("i.quantity").as("bags"),
              sql<string>`count(distinct coalesce(k.user_id, k.guest_email::text))`.as("people"),
            ])
            .where("v.product_id", "=", id)
            .where("o.status", "not in", ["draft", "cancelled", "refunded"])
            .where("o.is_test", "=", false)
            .executeTakeFirst();
          return { bags: Number(n?.bags ?? 0), people: Number(n?.people ?? 0), by: name?.name ?? null };
        });
        const cost = costs?.coffees.get(id);
        return {
          coffee: c,
          photo: photos.find((p) => p.turnedAway === null) ?? null,
          photos,
          ...lookAtCoffee(c, all),
          ordered: (await bagsOrdered(trx, [id])).get(id) ?? 0,
          keeps: keepsOf(costs, c),
          recipes: await catalogStore(trx).recipes(id),
          lots: cost?.lots ?? null,
          lossBps: cost && cost.lots.length > 0 ? cost.lossBps : null,
          sold: { bags: sold.bags, people: sold.people },
          changedAt: row.updated_at,
          changedBy: sold.by,
          rhythms: await loadRhythms(trx, at.shopId),
        };
      }),

    /** While the owner types a price: what a bag of this weight leaves. */
    keeps: (at: At, id: string, size: { readonly grams: number; readonly price: Cents }) =>
      read(at, async (trx, now) => {
        const all = await everything(trx, now, at);
        const c = all.find((x) => x.id === id);
        if (!c) throw new NotFound("coffee");
        const costs = await costsFor(trx, now, at, all);
        if (!costs) return null;
        const same = c.sizes.find((s) => s.grams === size.grams);
        const near = [...c.sizes].sort(
          (a, b) => Math.abs(a.grams - size.grams) - Math.abs(b.grams - size.grams),
        )[0];
        return keptFrom(costs, c, { id: same?.id ?? null, ...size }, near?.id ?? null);
      }),

    /** What a new price does to each of them, at the counter (Web 8.16). */
    priceLook: (
      at: At,
      lines: readonly {
        readonly id: string;
        readonly grams: number;
        readonly now: Cents;
        readonly after: Cents;
      }[],
    ) =>
      read(at, async (trx, now) => {
        const all = await everything(trx, now, at);
        const costs = await costsFor(trx, now, at, all);
        return new Map(
          lines.map((l) => {
            const c = all.find((x) => x.id === l.id);
            const size = c?.sizes.find((s) => s.grams === l.grams);
            if (!c || !size || !costs) return [l.id, null];
            const before = keptFrom(costs, c, { ...size, price: l.now })?.counter;
            const then = keptFrom(costs, c, { ...size, price: l.after })?.counter;
            if (before === undefined || then === undefined) return [l.id, null];
            return [
              l.id,
              {
                before,
                then,
                canLose: then > before && before > 0 ? priceChange(before, then, 100).canLose : null,
              },
            ];
          }),
        );
      }),

    /** What a set would cost one by one, what it leaves, and on which days all of it is roasted (Web 8.21). */
    setLook: (
      at: At,
      items: readonly { readonly coffeeId: string; readonly grams: number }[],
      price: Cents | null,
    ) =>
      read(at, async (trx, now) => {
        const all = await everything(trx, now, at);
        const parts = items.flatMap((i) => {
          const c = all.find((x) => x.id === i.coffeeId && x.kind === "coffee");
          return c ? [{ c, grams: i.grams }] : [];
        });
        const costs = await costsFor(trx, now, at, all);
        // Six ounces of a coffee that is sold by twelve costs half of it.
        const oneByOne = parts.map(({ c, grams }) => {
          const near = c.sizes.find((s) => s.grams === grams) ?? mainSizeOf(c);
          return near ? (near.price * grams) / near.grams : null;
        });
        const left =
          costs && price
            ? keptFrom(
                costs,
                {
                  id: "",
                  kind: "set",
                  parts: parts.map((p) => ({ coffeeId: p.c.id, name: p.c.name, grams: p.grams })),
                },
                { id: null, grams: 0, price },
              )
            : null;
        const days = sharedDays(parts.map((p) => p.c));
        const rhythms = await loadRhythms(trx, at.shopId);
        return {
          oneByOne: oneByOne.some((x) => x === null)
            ? null
            : cents(Math.round(oneByOne.reduce<number>((n, x) => n + (x ?? 0), 0))),
          leaves: left?.again ?? null,
          days: rhythms.filter((r) => days.includes(r.id)).map((r) => r.weekday),
        };
      }),

    goods: (at: At) =>
      read(at, async (trx) => {
        const rows = await trx
          .selectFrom("counter_item")
          .selectAll()
          .where("roastery_id", "=", at.shopId)
          .orderBy("sort_order")
          .execute();
        const wish = await trx
          .selectFrom("feature_interest")
          .select("feature")
          .where("roastery_id", "=", at.shopId)
          .where("feature", "=", "sell_goods")
          .executeTakeFirst();
        return {
          goods: rows.map(
            (r): GoodOnPage => ({
              id: r.id,
              name: r.name,
              price: cents(r.price_cents),
              from: r.is_from,
              shown: r.shown,
              photo: r.photo_key,
            }),
          ),
          wouldSell: wish !== undefined,
        };
      }),

    ownStore: (
      at: At,
    ): Promise<{ readonly link: StoreRecord | null; readonly changes: readonly StoreChangeRecord[] }> =>
      read(at, async (trx) => {
        const store = ownStoreStore(trx, at.who);
        return { link: await store.get(at.shopId), changes: await store.waiting(at.shopId) };
      }),
  };
}
export type ShelfPages = ReturnType<typeof makeShelfPages>;

async function photosOf(trx: Scoped, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const rows = await trx
    .selectFrom("product_photo")
    .select(["id", "product_id", "file_key", "alt", "turned_away_reason"])
    .where("product_id", "in", [...ids])
    .orderBy("sort_order")
    .execute();
  return rows.map((r) => ({
    coffeeId: r.product_id,
    id: r.id,
    key: r.file_key,
    alt: r.alt,
    turnedAway: r.turned_away_reason,
  }));
}
