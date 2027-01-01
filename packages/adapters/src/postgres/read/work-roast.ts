import {
  addDays,
  type BagInOrder,
  bagsOfLine,
  batchesAfter,
  bestDays,
  coffeesIn,
  dayOfBag,
  inPackingOrder,
  isAwaited,
  type LossRange,
  localTime,
  type MenuCoffee,
  NotFound,
  nameForShop,
  type PlainDate,
  sizeLabel,
  UNDO_MINUTES,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadMenu } from "../menu";
import { heldBackIn, stoppedIn } from "../open-matters";
import { GRAMS_PER_POUND, inGrams, type PlannedCoffee, STANDS, smallestBag } from "../roast-plan";
import { asSystem } from "../roles";
import { COUNTER_NAME, counterNameOf, loadOrders } from "../stores/orders";
import { type BatchOnBench, benchOf, packedBags } from "./bench";
import { regularBagsIn } from "./regular";
import { type At, firstNamesOf, isToShip, type LineOnPage, NOBODY, type WorkBase } from "./work-base";

// The plan of a roast, its stickers, and the bags that come out of it.

/** A coffee of the plan, with everything that has happened to it already. */
export interface CoffeeAtWork extends PlannedCoffee {
  readonly done: readonly BatchOnBench[];
  readonly range: LossRange | null;
  /** Sold out for this roast only. */
  readonly without: boolean;
}

/** One bag on the packing table. */
export interface BagOnBench extends Omit<BagInOrder, "coffee"> {
  readonly line: LineOnPage;
  readonly coffee: MenuCoffee | null;
  readonly coffeeName: string;
  readonly packed: { readonly at: Date; readonly by: string | null } | null;
  /** Another bag of the same order comes out of another roast, on this day. */
  readonly waitsFor: PlainDate | null;
  /** Or it is here already, with this day on it. */
  readonly alsoFrom: PlainDate | null;
}

const isSame = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export function roastPages(base: WorkBase) {
  const { read, shopOf, lines, businessBags, briefOf, roastRows } = base;
  return {
    /** The roast of this day, or the next one. */
    roast: (at: At, on: PlainDate | "next") =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const around = await roastRows(trx, at.shopId, {
          now,
          today,
          ...(on === "next" ? {} : { from: addDays(on, -8) }),
          most: 60,
        });
        const r = on === "next" ? around[0] : around.find((x) => x.roast_on === on);
        if (!r) throw new NotFound("roast");
        const brief = await briefOf(trx, now, at.shopId, r);
        const inIt = await lines(
          trx,
          now,
          (
            await trx
              .selectFrom("orders as o")
              .select("o.id")
              .where("o.roastery_id", "=", at.shopId)
              .where("o.status", "not in", ["draft", "cancelled", "refunded"])
              .where("o.waits_for_address", "=", false)
              .where(STANDS)
              .where((e) =>
                e.exists(
                  e
                    .selectFrom("order_item as i")
                    .select("i.id")
                    .whereRef("i.order_id", "=", "o.id")
                    .where("i.roast_id", "=", r.id),
                ),
              )
              .execute()
          ).map((x) => x.id),
        );
        inIt.sort((a, b) => a.order.counterName.localeCompare(b.order.counterName));
        /** The day of another bag of this order that is still to come ("one trip", Web 2.8). */
        const otherRoast = (l: LineOnPage): PlainDate | null =>
          l.order.items
            .filter((i) => i.roastId !== r.id && isAwaited(i))
            .flatMap((i) => i.roastOn ?? [])
            .sort()
            .at(-1) ?? null;
        /** The day on a bag of this order that is here already, from another roast or from the shelf. */
        const otherBag = (l: LineOnPage): PlainDate | null =>
          l.order.items
            .filter((i) => i.roastId !== r.id)
            .flatMap((i) => i.roastedOn ?? [])
            .sort()
            .at(-1) ?? null;
        const movedBefore = await asSystem(trx, () =>
          trx
            .selectFrom("order_choice")
            .select((e) => e.fn.count<number>("order_id").distinct().as("n"))
            // Whoever waits for a later roast anyway hears nothing of this one.
            .where("order_id", "in", [
              NOBODY,
              ...inIt.filter((l) => l.order.roastId === r.id).map((l) => l.order.id),
            ])
            .where("kind", "=", "moved")
            .executeTakeFirstOrThrow(),
        );
        const said = inIt.flatMap((l) =>
          l.order.items.flatMap((i) => (i.roastId === r.id ? (i.saidRoastedAt ?? []) : [])),
        );
        const saidAt = Math.max(
          0,
          r.state.is === "roasted" ? r.state.at.getTime() : 0,
          ...said.map((x) => x.getTime()),
        );
        const undoUntil = new Date(saidAt + UNDO_MINUTES * 60_000);
        const later = around.filter((x) => x.roast_on > r.roast_on);
        const shown = around.filter((x) => x.roast_on >= today || x.id === r.id).slice(0, 8);
        const bagsOn = await bagsIn(
          trx,
          shown.map((x) => x.id),
        );
        const regular = await asSystem(trx, () => regularBagsIn(trx, r.id));
        const gifts = await asSystem(trx, () => giftBagsIn(trx, r.id));
        const bench = await benchOf(trx, at.shopId, { id: r.id, on: r.roast_on, timeZone: shop.timeZone });
        const began = await trx
          .selectFrom("roast_began")
          .select(["coffee_id", "grams"])
          .where("roast_id", "=", r.id)
          .execute();
        /** Somebody has changed the amounts while it is roasted: only what is missing is divided anew (rule 16). */
        const batchesNow = (c: PlannedCoffee, done: readonly BatchOnBench[]): PlannedCoffee["batches"] => {
          const before = began.find((b) => b.coffee_id === c.id)?.grams;
          if (!brief.machine || done.length === 0 || before === undefined || before === c.grams)
            return c.batches;
          const went = done.map((b) => (b.greenGrams === null ? null : b.greenGrams / GRAMS_PER_POUND));
          return inGrams(batchesAfter(c.greenGrams / GRAMS_PER_POUND, went, brief.machine), c.lossBps);
        };
        // As they roast it. What nobody has sorted yet comes in the order of the plan: the largest first.
        const plan = brief.plan
          .map((c, i) => ({ c, place: bench.places.get(c.id) ?? 1000 + i }))
          .sort((a, b) => a.place - b.place)
          .map(
            ({ c }): CoffeeAtWork => ({
              ...c,
              batches: batchesNow(c, bench.batches.get(c.id) ?? []),
              // What only cafés get has no order here that could say it.
              // What only their own website or their shelf gets is roasted when the whole roast is.
              roasted: c.roasted || (c.bags === 0 && r.state.is === "roasted"),
              done: bench.batches.get(c.id) ?? [],
              range: bench.ranges.get(c.id) ?? null,
              without: bench.without.has(c.id),
            }),
          );
        const placeOf = new Map(plan.map((c, i) => [c.id, i]));
        /** Out of this roast, and not from one that was stopped: nobody packs a bag that has to stay. */
        const goes = (l: LineOnPage) => l.order.items.filter((i) => i.roastId === r.id && !l.held.has(i.id));
        const bags = inPackingOrder(
          inIt.flatMap((l) => goes(l).flatMap((i) => bagsOfLine(l.order.id, nameForShop(l.order), i))),
          (id) => placeOf.get(id),
        );
        const packed = await packedBags(trx, [...new Set(bags.map((b) => b.itemId))]);
        const ticks = packed.size > 0;
        const doers = await asSystem(trx, () =>
          firstNamesOf(trx, [
            ...plan.flatMap((c) => c.done.map((b) => b.by)),
            ...[...packed.values()].map((p) => p.by),
          ]),
        );
        const planned = new Set(brief.plan.map((c) => c.id));
        const others = await asSystem(trx, () => loadMenu(trx, now, { roasteryIds: [at.shopId] }));
        const byId = new Map(inIt.map((l) => [l.order.id, l]));
        const batches = brief.machine ? plan.reduce((n, c) => n + (c.batches?.count ?? 0), 0) : null;
        return {
          ...brief,
          plan,
          batches,
          minutes: batches && bench.batchesAnHour ? Math.round((batches / bench.batchesAnHour) * 60) : null,
          usualMore: r.state.is === "open" ? await asSystem(trx, () => usualMore(trx, r.id, now)) : null,
          askAgainAt: r.ask_again_at && r.ask_again_at > now ? r.ask_again_at : null,
          bagsToPack: bags.flatMap((b): BagOnBench[] => {
            const line = byId.get(b.orderId);
            return line
              ? [
                  {
                    ...b,
                    line,
                    coffee: line.coffees.get(b.productId) ?? null,
                    coffeeName: b.coffee,
                    packed: packed.get(`${b.itemId}:${b.bag}`) ?? wasPacked(line, ticks),
                    waitsFor: otherRoast(line),
                    alsoFrom: otherBag(line),
                  },
                ]
              : [];
          }),
          nameOf: (userId: string | null): string | null => doers.get(userId ?? "") ?? null,
          addable: others
            .filter((c) => c.kind === "coffee" && !planned.has(c.id))
            .map((c) => ({ id: c.id, name: c.name, stepGrams: smallestBag(c) })),
          today,
          pickupFrom: r.pickup_from,
          undoUntil: undoUntil > now ? undoUntil : null,
          movedFrom: r.moved_from,
          pack: inIt.flatMap((l) =>
            goes(l).map((i) => ({ order: l.order, item: i, roasted: i.roastedOn !== null })),
          ),
          stopped: await asSystem(trx, () =>
            stoppedIn(
              trx,
              inIt.flatMap((l) => l.order.items.filter((i) => i.roastId === r.id && l.held.has(i.id))),
            ),
          ),
          toSetAside: inIt
            .filter((l) => l.order.fulfillment === "pickup" && l.order.status === "roasted" && !l.stays)
            .map((l) => l.order.number),
          toShip: inIt.filter(isToShip).map((l) => l.order.number),
          days: shown.map((x) => ({
            id: x.id,
            on: x.roast_on,
            state: x.state,
            bags: bagsOn.get(x.id) ?? 0,
          })),
          next: later[0]?.roast_on ?? null,
          businesses: await asSystem(trx, () => businessBags(trx, at.shopId, { roastId: r.id })),
          movedBefore: Number(movedBefore.n),
          regular,
          gifts,
        };
      }),

    stickers: (
      at: At,
      wish: { readonly roast?: PlainDate | undefined; readonly order?: string | undefined },
    ) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        let query = trx
          .selectFrom("orders as o")
          .select("o.id")
          .where("o.roastery_id", "=", at.shopId)
          .where("o.waits_for_address", "=", false)
          .where("o.status", "not in", ["draft", "cancelled", "refunded"]);
        if (wish.order) query = query.where("o.number", "=", wish.order);
        else {
          query = query.where(STANDS).where((e) =>
            e.exists(
              e
                .selectFrom("order_item as i")
                .innerJoin("roast as r", "r.id", "i.roast_id")
                .select("i.id")
                .whereRef("i.order_id", "=", "o.id")
                .where("r.roast_on", "=", wish.roast ?? localTime(now, shop.timeZone).day)
                .where("r.roastery_id", "=", at.shopId),
            ),
          );
        }
        const orders = await loadOrders(
          trx,
          now,
          (await query.orderBy("o.pickup_name").execute()).map((r) => r.id),
        );
        const places = await trx
          .selectFrom("roast_order")
          .select(["product_id", "place"])
          .where("roastery_id", "=", at.shopId)
          .execute();
        const own = await trx
          .selectFrom("roastery")
          .select(["sticker_with_address", "legal_name", "legal_address"])
          .where("id", "=", at.shopId)
          .executeTakeFirst();
        return asSystem(trx, async () => {
          const menu = await loadMenu(trx, now, {
            productIds: [
              ...new Set(orders.flatMap((o) => o.items.flatMap((i) => [i.productId, ...coffeesIn(i)]))),
            ],
            everything: true,
          });
          // For a roast only the bags that come out of it, and in the order in which somebody packs them.
          const roastOf =
            wish.order || orders.length === 0
              ? null
              : await trx
                  .selectFrom("order_item as i")
                  .innerJoin("roast as r", "r.id", "i.roast_id")
                  .select("i.id")
                  .where(
                    "i.order_id",
                    "in",
                    orders.map((o) => o.id),
                  )
                  .where("r.roast_on", "=", wish.roast ?? localTime(now, shop.timeZone).day)
                  .execute();
          // Whoever asks for the sticker of one order gets it. For a roast there is none for a bag that has to stay.
          const held = await heldBackIn(trx, wish.order ? [] : orders.map((o) => o.id));
          const inRoast =
            roastOf &&
            new Set(
              roastOf.map((x) => x.id).filter((id) => ![...held.values()].some((all) => all.includes(id))),
            );
          const placeOf = new Map(places.map((p) => [p.product_id, p.place]));
          const byId = new Map(orders.map((o) => [o.id, o]));
          const bags = inPackingOrder(
            orders.flatMap((o) =>
              o.items
                .filter((i) => !inRoast || inRoast.has(i.id))
                .flatMap((i) => bagsOfLine(o.id, nameForShop(o), i)),
            ),
            (id) => placeOf.get(id),
          );
          // Whoever else has a bag on the shelf, or gets one from the same roast: then two people can have the same short name.
          const day = wish.roast ?? orders[0]?.roastOn ?? null;
          const beside = await trx
            .selectFrom("orders as o")
            .select(["o.id", "o.pickup_name", "o.name_for_counter", "o.hides_name", "o.number"])
            .where("o.roastery_id", "=", at.shopId)
            .where("o.fulfillment", "=", "pickup")
            .where((e) =>
              e.or([
                e("o.status", "in", ["roasted", "ready"]),
                ...(day
                  ? [
                      e("o.status", "in", ["placed", "scheduled"]).and(
                        e.exists(
                          e
                            .selectFrom("order_item as i")
                            .innerJoin("roast as r", "r.id", "i.roast_id")
                            .select("i.id")
                            .whereRef("i.order_id", "=", "o.id")
                            .where("r.roast_on", "=", day),
                        ),
                      ),
                    ]
                  : []),
              ]),
            )
            .execute();
          const names = [
            ...orders.map((o) => nameForShop(o)),
            ...beside.filter((o) => !byId.has(o.id)).map(counterNameOf),
          ];
          return {
            shop,
            /** The whole names of everybody whose bag stands beside these. */
            names,
            on: day,
            withAddress: own?.sticker_with_address ?? null,
            address: own?.legal_name && own.legal_address ? `${own.legal_name}, ${own.legal_address}` : null,
            bags: bags.flatMap((bag) => {
              const order = byId.get(bag.orderId);
              const item = order?.items.find((i) => i.id === bag.itemId);
              if (!order || !item) return [];
              const coffee = menu.find((c) => c.id === bag.productId) ?? null;
              const day = dayOfBag(item, order);
              return [
                {
                  order,
                  bag,
                  size: item.madeOf.length === 0 ? item.size : sizeLabel(bag.grams),
                  coffee,
                  roastedOn: day,
                  best: coffee && day ? bestDays(coffee, day) : null,
                  sameName: names.filter((n) => isSame(n, nameForShop(order))).length > 1,
                },
              ];
            }),
          };
        });
      }),

    /** Customers here with a bag of this coffee from this day, for one batch of the roast log. */
    whoGot: (at: At, productId: string, on: PlainDate): Promise<string[]> =>
      read(at, (trx) =>
        asSystem(trx, async () => {
          const rows = await trx
            .selectFrom("order_item as i")
            .innerJoin("orders as o", "o.id", "i.order_id")
            .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
            .select(["o.pickup_name", "o.name_for_counter", "o.hides_name", "o.number"])
            .where("o.roastery_id", "=", at.shopId)
            .where("i.roasted_on", "=", on)
            .where("i.quantity", ">", 0)
            .where(STANDS)
            .where("o.status", "not in", ["draft", "cancelled", "refunded"])
            .where((e) =>
              e.or([
                e("v.product_id", "=", productId),
                e(
                  sql<boolean>`i.made_of @> jsonb_build_array(jsonb_build_object('product_id', ${productId}::text))`,
                  "=",
                  true,
                ),
              ]),
            )
            .orderBy(COUNTER_NAME)
            .execute();
          return rows.map((o) => counterNameOf(o));
        }),
      ),
  };
}

/**
 * Many shops never tick a bag. What stands on the shelf, is in the mail, or is with its customer, was packed. `ticks`: this shop does tick them. Then a
 * label can come before the bag is in its box.
 */
const wasPacked = (l: LineOnPage, ticks: boolean): BagOnBench["packed"] =>
  ["ready", "expired", "shipped", "fulfilled"].includes(l.order.status) || (l.label && !ticks)
    ? { at: l.readyAt ?? l.order.statusSince, by: null }
    : null;

/** So many of the last roasts say how many orders still come before one closes. */
const USUAL_ROASTS = 8;
/**
 * "About 3 more by then, as on the last eight Thursdays" (roasters 4.11): what was ordered in as many hours before its orders closed. Regular
 * orders are not in it, because they are known already. null: too few roasts to say anything.
 */
async function usualMore(trx: Scoped, roastId: string, now: Date): Promise<number | null> {
  const { rows } = await sql<{ roasts: number; bags: number }>`
    with me as (select * from roast where id = ${roastId}),
    before as (
      select r.id, r.cutoff_at from roast r, me
      where r.roastery_id = me.roastery_id and r.roast_on < me.roast_on and r.status in ('roasted', 'closed')
        and extract(dow from r.roast_on) = extract(dow from me.roast_on)
      order by r.roast_on desc limit ${USUAL_ROASTS})
    select (select count(*)::int from before) as roasts,
      coalesce((select sum(i.quantity)::int from before b join order_item i on i.roast_id = b.id join orders o on o.id = i.order_id, me
        where o.status not in ('draft', 'cancelled', 'refunded') and ${STANDS}
          and o.placed_at > b.cutoff_at - (me.cutoff_at - ${now}::timestamptz) and o.placed_at <= b.cutoff_at
          and not exists (select 1 from subscription_turn t where t.order_id = o.id)), 0) as bags`.execute(
    trx,
  );
  const [r] = rows;
  return r && r.roasts >= USUAL_ROASTS / 2 ? Math.round(r.bags / r.roasts) : null;
}

const bagsIn = (trx: Scoped, roastIds: readonly string[]): Promise<ReadonlyMap<string | null, number>> =>
  asSystem(trx, async () => {
    const rows = await trx
      .selectFrom("order_item as i")
      .innerJoin("orders as o", "o.id", "i.order_id")
      .select((e) => ["i.roast_id", e.fn.sum<number>("i.quantity").as("n")])
      .where("i.roast_id", "in", roastIds.length > 0 ? [...roastIds] : [NOBODY])
      .where(STANDS)
      .where("o.waits_for_address", "=", false)
      .where("o.status", "not in", ["draft", "cancelled", "refunded"])
      .groupBy("i.roast_id")
      .execute();
    return new Map(rows.map((r) => [r.roast_id, Number(r.n)]));
  });

/** Gifts that wait for an address. Their place in the roast is kept, and nobody roasts for them yet. */
async function giftBagsIn(trx: Scoped, roastId: string): Promise<{ name: string; bags: number }[]> {
  const rows = await trx
    .selectFrom("order_item as i")
    .innerJoin("orders as o", "o.id", "i.order_id")
    .select((e) => ["i.name_snapshot as name", e.fn.sum<number>("i.quantity").as("bags")])
    .where("i.roast_id", "=", roastId)
    .where("o.waits_for_address", "=", true)
    .where("o.status", "=", "placed")
    .groupBy("i.name_snapshot")
    .orderBy("i.name_snapshot")
    .execute();
  return rows.map((r) => ({ name: r.name, bags: Number(r.bags) }));
}
