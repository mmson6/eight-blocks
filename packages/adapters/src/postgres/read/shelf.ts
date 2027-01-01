import {
  addDays,
  type Cents,
  type CoffeeNow,
  type CoffeeRecord,
  cents,
  coffeeNow,
  localTime,
  lookAtCoffee,
  type MenuCoffee,
  type Missing,
  NotFound,
  type PlainDate,
  type RecipeRecord,
  type RhythmRecord,
  type StoreChangeRecord,
  type StoreRecord,
  sharedDays,
  type Warning,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { loadMenu, loadShops } from "../menu";
import { asSystem } from "../roles";
import { bagsOrdered, catalogStore, loadCoffees } from "../stores/catalog";
import { loadRhythms } from "../stores/days";
import { ownStoreStore } from "../stores/imports";
import { mustWorkAt } from "../stores/shops";
import { type At, NOBODY, type WorkPageDeps } from "./work-base";

// The shelf of a shop, for its team (Web 8.1 to 8.3, 8.11 to 8.17, 8.20 to 8.22). What a bag leaves is not in here: the
// numbers say it, to whoever may see them (core, `use-cases/numbers/shelf.ts`).

/** What somebody behind the counter asks about a coffee. */
export interface AroundCoffee {
  /** As the shop's page shows it. null: it has no page. */
  readonly menu: MenuCoffee | null;
  /** Its next roast, with the bags that are ordered from it, and the one after that. */
  readonly next: { readonly on: PlainDate; readonly bags: number } | null;
  readonly after: PlainDate | null;
  /** So many people want to hear when it is back. */
  readonly asked: number;
  /** What people said who drank it. null: nobody has said anything. */
  readonly again: { readonly yes: number; readonly of: number } | null;
}

export interface CoffeeOnShelf {
  readonly around: AroundCoffee;
  readonly coffee: CoffeeRecord;
  readonly state: CoffeeNow;
  readonly photo: { readonly key: string; readonly alt: string } | null;
  readonly missing: readonly Missing[];
  readonly warnings: readonly Warning[];
  readonly ordered: number;
}
export interface CoffeeOnPage extends CoffeeOnShelf {
  readonly photos: readonly {
    readonly id: string;
    readonly key: string;
    readonly alt: string;
    readonly turnedAway: "text_in_picture" | "not_yours" | "too_small" | "not_coffee" | null;
    readonly bagFound: boolean | null;
  }[];
  readonly recipes: readonly RecipeRecord[];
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

const mainSizeOf = (c: CoffeeRecord) => c.sizes.find((s) => s.available) ?? c.sizes[0] ?? null;

/** `all`: everything on the shelf, because a set stands as its coffees do. */
async function aroundCoffees(
  trx: Scoped,
  now: Date,
  shopId: string,
  all: readonly CoffeeRecord[],
  ids: readonly string[],
): Promise<(c: CoffeeRecord) => { readonly around: AroundCoffee; readonly state: CoffeeNow }> {
  const menu = await loadMenu(trx, now, { roasteryIds: [shopId], everything: true });
  const nextIds = menu.flatMap((c) => (c.roasts[0] ? [c.roasts[0].id] : []));
  const without = await trx
    .selectFrom("roast_without as w")
    .innerJoin("roast as x", "x.id", "w.roast_id")
    .select(["w.product_id", "x.roast_on"])
    .where("x.roastery_id", "=", shopId)
    // Once its orders are closed, nobody can order anything for it, and this coffee is there again for the next one.
    .where("x.status", "=", "open")
    .where("x.cutoff_at", ">", now)
    .orderBy("x.roast_on")
    .execute();
  const asked = await trx
    .selectFrom("waitlist")
    .select(["product_id", (e) => e.fn.countAll<string>().as("n")])
    .where("kind", "=", "product_back")
    .where("notified_at", "is", null)
    .where("product_id", "in", [NOBODY, ...ids])
    .groupBy("product_id")
    .execute();
  const said = await trx
    .selectFrom("shelf_bag")
    .select([
      "product_id",
      (e) => e.fn.countAll<string>().as("n"),
      sql<string>`count(*) filter (where would_buy_again)`.as("yes"),
    ])
    .where("would_buy_again", "is not", null)
    .where("product_id", "in", [NOBODY, ...ids])
    .groupBy("product_id")
    .execute();
  const bags = await bagsOrdered(trx, ids, nextIds);
  return (record) => {
    const { id } = record;
    const c = menu.find((x) => x.id === id) ?? null;
    const next = c?.roasts[0] ?? null;
    const words = said.find((x) => x.product_id === id);
    const parts = all.filter((x) => record.parts.some((p) => p.coffeeId === x.id));
    const out = without.find((x) => x.product_id === id || parts.some((p) => p.id === x.product_id));
    return {
      around: {
        menu: c,
        next: next && { on: next.roastOn, bags: bags.get(id) ?? 0 },
        after: c?.roasts[1]?.roastOn ?? null,
        asked: Number(asked.find((x) => x.product_id === id)?.n ?? 0),
        again: words ? { yes: Number(words.yes), of: Number(words.n) } : null,
      },
      state: coffeeNow({
        ...record,
        parts,
        without: out
          ? { on: out.roast_on, part: parts.find((p) => p.id === out.product_id)?.name ?? null }
          : null,
        roasts: c?.roasts.map((r) => r.roastOn) ?? [],
      }),
    };
  };
}

export function makeShelfPages({ database, clock }: WorkPageDeps) {
  const read = <T>(at: At, work: (trx: Scoped, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId);
      return work(trx, clock.now());
    });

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
        const ids = all.map((c) => c.id);
        const photos = await photosOf(trx, ids);
        const ordered = await bagsOrdered(trx, ids);
        const standing = await asSystem(trx, () => aroundCoffees(trx, now, at.shopId, all, ids));
        const changes = at.can.manager ? (await ownStoreStore(trx, at.who).waiting(at.shopId)).length : 0;
        return {
          coffees: all.map(
            (c): CoffeeOnShelf => ({
              coffee: c,
              ...standing(c),
              photo: photos.find((p) => p.coffeeId === c.id && p.turnedAway === null) ?? null,
              ...lookAtCoffee(c, all),
              ordered: ordered.get(c.id) ?? 0,
            }),
          ),
          rhythms: await loadRhythms(trx, at.shopId),
          storeChanges: changes,
        };
      }),

    coffee: (at: At, id: string): Promise<CoffeeOnPage> =>
      read(at, async (trx, now) => {
        const all = await everything(trx, now, at);
        const c = all.find((x) => x.id === id);
        if (!c) throw new NotFound("coffee");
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
            .where("i.quantity", ">", 0)
            .where("o.status", "not in", ["draft", "cancelled", "refunded"])
            .where("o.is_test", "=", false)
            .executeTakeFirst();
          return { bags: Number(n?.bags ?? 0), people: Number(n?.people ?? 0), by: name?.name ?? null };
        });
        const standing = await asSystem(trx, () => aroundCoffees(trx, now, at.shopId, all, [id]));
        return {
          coffee: c,
          ...standing(c),
          photo: photos.find((p) => p.turnedAway === null) ?? null,
          photos,
          ...lookAtCoffee(c, all),
          ordered: (await bagsOrdered(trx, [id])).get(id) ?? 0,
          recipes: await catalogStore(trx).recipes(id),
          sold: { bags: sold.bags, people: sold.people },
          changedAt: row.updated_at,
          changedBy: sold.by,
          rhythms: await loadRhythms(trx, at.shopId),
        };
      }),

    /** What a set would cost one by one, and on which days all of it is roasted (Web 8.21). */
    setLook: (at: At, items: readonly { readonly coffeeId: string; readonly grams: number }[]) =>
      read(at, async (trx, now) => {
        const all = await everything(trx, now, at);
        const parts = items.flatMap((i) => {
          const c = all.find((x) => x.id === i.coffeeId && x.kind === "coffee");
          return c ? [{ c, grams: i.grams }] : [];
        });
        // Six ounces of a coffee that is sold by twelve costs half of it.
        const oneByOne = parts.map(({ c, grams }) => {
          const near = c.sizes.find((s) => s.grams === grams) ?? mainSizeOf(c);
          return near ? (near.price * grams) / near.grams : null;
        });
        const days = sharedDays(parts.map((p) => p.c));
        const rhythms = await loadRhythms(trx, at.shopId);
        return {
          oneByOne: oneByOne.some((x) => x === null)
            ? null
            : cents(Math.round(oneByOne.reduce<number>((n, x) => n + (x ?? 0), 0))),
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

async function photosOf(trx: Scoped, ids: readonly string[]) {
  if (ids.length === 0) return [];
  const rows = await trx
    .selectFrom("product_photo")
    .select(["id", "product_id", "file_key", "alt", "turned_away_reason", "cut_key", "cut_tried"])
    .where("product_id", "in", [...ids])
    .orderBy("sort_order")
    .execute();
  return rows.map((r) => ({
    coffeeId: r.product_id,
    id: r.id,
    key: r.file_key,
    alt: r.alt,
    turnedAway: r.turned_away_reason,
    bagFound: r.cut_tried ? r.cut_key !== null : null,
  }));
}
