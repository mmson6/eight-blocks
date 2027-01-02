import { batchesFor, LOSS_OF_LEVEL_BPS, type MenuCoffee, type PlainDate } from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "./actor";
import { loadMenu } from "./menu";
import { asSystem } from "./roles";
import { partsFrom } from "./stores/orders";
import { isFromRoast } from "./stores/wholesale-orders";

// How much of what a shop roasts on one day (Web 7.5, roasters 4.1). The pages show it, and the first batch of a coffee writes down how much it was
// then (`stores/hands.ts`).

/** What the lists of a shop show. The test of its owner is not one of them, and an order of the made-up shop is (docs/decisions/0041). */
export const STANDS = sql<boolean>`(not o.is_test or o.is_sample)`;

export interface Places {
  readonly website: number;
  readonly wholesale: number;
  readonly shelf: number;
}
export interface PlannedCoffee {
  readonly id: string;
  readonly name: string;
  readonly orders: number;
  readonly bags: number;
  readonly hereGrams: number;
  readonly extra: Places;
  /** For businesses that order here, in bags of five pounds. */
  readonly businessGrams: number;
  /** A blend for one business. It is no coffee of the shop, so nobody can add bags of it or weigh it. */
  readonly isBlend: boolean;
  readonly lastTime: Places | null;
  readonly grams: number;
  readonly lossBps: number;
  readonly lossKnown: boolean;
  readonly greenGrams: number;
  readonly batches: {
    readonly count: number;
    readonly eachGrams: number;
    readonly extraGrams: number;
  } | null;
  readonly madeOf: readonly { readonly name: string; readonly shareBps: number }[];
  readonly roasted: boolean;
  readonly stepGrams: number;
  /** null: a blend for one business. */
  readonly coffee: MenuCoffee | null;
}
export const GRAMS_PER_POUND = 453.59237;
/** One more on a plus button is one more of the smallest bag they sell. */
export const smallestBag = (c: MenuCoffee): number =>
  Math.min(...c.sizes.flatMap((s) => (s.grams ? [s.grams] : [])), 454);
const NOTHING: Places = { website: 0, wholesale: 0, shelf: 0 };
export interface Machine {
  readonly largestLb: number;
  readonly smallestLb: number;
}
async function machineOf(trx: Scoped, shopId: string): Promise<Machine | null> {
  const m = await trx
    .selectFrom("roaster_machine")
    .select(["largest_batch_lb", "smallest_batch_lb"])
    .where("roastery_id", "=", shopId)
    .executeTakeFirst();
  return m ? { largestLb: Number(m.largest_batch_lb), smallestLb: Number(m.smallest_batch_lb) } : null;
}

const placesOf = (rows: readonly { place: string; grams: number }[]): Places => {
  const of = (place: string) => rows.filter((r) => r.place === place).reduce((n, r) => n + r.grams, 0);
  return rows.length === 0
    ? NOTHING
    : { website: of("website"), wholesale: of("wholesale"), shelf: of("shelf") };
};

/** Somebody has said it for every bag of it. */
const isRoasted = (bags: readonly { readonly roasted_on: PlainDate | null }[]): boolean =>
  bags.length > 0 && bags.every((b) => b.roasted_on !== null);

/** Batches in the weights of a plan. What is left over is roasted by then. */
export const inGrams = (
  b: ReturnType<typeof batchesFor>,
  lossBps: number,
): NonNullable<PlannedCoffee["batches"]> => ({
  count: b.count,
  eachGrams: Math.round(b.eachLb * GRAMS_PER_POUND),
  extraGrams: Math.round(b.extraLb * GRAMS_PER_POUND * (1 - lossBps / 10_000)),
});

/** How much of what goes into this roast. What only the team knows is read as the person who asks. */
export async function planned(
  trx: Scoped,
  now: Date,
  shopId: string,
  roastId: string,
): Promise<{ readonly coffees: PlannedCoffee[]; readonly machine: Machine | null }> {
  const machine = await machineOf(trx, shopId);
  const extra = await trx
    .selectFrom("roast_extra_line")
    .select(["product_id", "place", "grams", "roasted_on"])
    .where("roast_id", "=", roastId)
    .execute();
  const losses = await trx
    .selectFrom("coffee_loss")
    .select(["product_id", "loss_bps"])
    .where("roastery_id", "=", shopId)
    .execute();
  const made = await trx
    .selectFrom("coffee_made_of as m")
    .innerJoin("green_lot as g", "g.id", "m.green_lot_id")
    .select(["m.product_id", "m.share_bps", "g.name"])
    .where("m.roastery_id", "=", shopId)
    .orderBy("m.share_bps", "desc")
    .execute();
  return asSystem(trx, async () => {
    const sold = await trx
      .selectFrom("order_item as i")
      .innerJoin("orders as o", "o.id", "i.order_id")
      .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
      .select(["v.product_id", "i.order_id", "i.quantity", "i.grams", "i.roasted_on", "i.made_of"])
      .where("i.roast_id", "=", roastId)
      // Nobody knows yet whether this bag is in it.
      .where("o.waits_for_address", "=", false)
      .where("o.status", "in", ["placed", "scheduled", "roasted", "ready", "shipped", "fulfilled", "expired"])
      .where(STANDS)
      .execute();
    // Nobody roasts a set. The plan says how much of each coffee in it.
    const items = sold.flatMap((i) => {
      const parts = partsFrom(i.made_of);
      return parts.length === 0 ? [i] : parts.map((p) => ({ ...i, product_id: p.productId, grams: p.grams }));
    });
    const business = await trx
      .selectFrom("wholesale_order_line as l")
      .innerJoin("wholesale_order as o", "o.id", "l.order_id")
      .select(["l.product_id", "l.coffee_id", "l.name", "l.bags", "l.grams", "l.roasted_on"])
      .where(isFromRoast(roastId))
      .where("o.status", "in", ["placed", "out"])
      .execute();
    const gramsOf = (rows: readonly { readonly bags: number; readonly grams: number }[]) =>
      rows.reduce((n, l) => n + l.bags * l.grams, 0);
    const before = await trx
      .selectFrom("roast as r")
      .innerJoin("roast as me", (j) => j.on("me.id", "=", roastId))
      .innerJoin("roast_extra_line as x", "x.roast_id", "r.id")
      .select("r.id")
      .whereRef("r.roastery_id", "=", "me.roastery_id")
      .whereRef("r.roast_on", "<", "me.roast_on")
      .orderBy("r.roast_on", "desc")
      .limit(1)
      .executeTakeFirst();
    const last = before
      ? await trx
          .selectFrom("roast_extra_line")
          .select(["product_id", "place", "grams"])
          .where("roast_id", "=", before.id)
          .execute()
      : [];
    const ids = [
      ...new Set([
        ...items.map((i) => i.product_id),
        ...extra.map((x) => x.product_id),
        ...business.flatMap((l) => (l.product_id ? [l.product_id] : [])),
      ]),
    ];
    const menu = await loadMenu(trx, now, { productIds: ids, everything: true });
    const greenFor = (grams: number, lossBps: number) => {
      const greenGrams = Math.round(grams / (1 - lossBps / 10_000));
      const b = machine
        ? batchesFor(greenGrams / GRAMS_PER_POUND, machine.largestLb, machine.smallestLb)
        : null;
      return {
        greenGrams,
        batches: b && inGrams(b, lossBps),
      };
    };
    const coffees = menu.map((c): PlannedCoffee => {
      const mine = items.filter((i) => i.product_id === c.id);
      const theirs = business.filter((l) => l.product_id === c.id);
      const own = extra.filter((x) => x.product_id === c.id);
      const places = placesOf(own);
      const hereGrams = mine.reduce((n, i) => n + (i.grams ?? 0) * i.quantity, 0);
      const businessGrams = gramsOf(theirs);
      const grams = hereGrams + businessGrams + places.website + places.wholesale + places.shelf;
      const known = losses.find((l) => l.product_id === c.id)?.loss_bps;
      const lossBps = known ?? LOSS_OF_LEVEL_BPS[c.roastLevel ?? "medium"];
      return {
        id: c.id,
        name: c.name,
        orders: new Set(mine.map((i) => i.order_id)).size,
        bags: mine.reduce((n, i) => n + i.quantity, 0),
        hereGrams,
        extra: places,
        businessGrams,
        isBlend: false,
        lastTime: before ? placesOf(last.filter((x) => x.product_id === c.id)) : null,
        grams,
        lossBps,
        lossKnown: known !== undefined,
        ...greenFor(grams, lossBps),
        madeOf: made
          .filter((m) => m.product_id === c.id)
          .map((m) => ({ name: m.name, shareBps: m.share_bps })),
        roasted: isRoasted([...mine, ...theirs, ...own]),
        stepGrams: smallestBag(c),
        coffee: c,
      };
    });
    const blends = new Map(business.filter((l) => l.product_id === null).map((l) => [l.coffee_id, l.name]));
    for (const [id, name] of blends) {
      const theirs = business.filter((l) => l.coffee_id === id);
      const grams = gramsOf(theirs);
      coffees.push({
        id,
        name,
        orders: 0,
        bags: 0,
        hereGrams: 0,
        extra: NOTHING,
        businessGrams: grams,
        isBlend: true,
        lastTime: null,
        grams,
        lossBps: LOSS_OF_LEVEL_BPS.medium,
        lossKnown: false,
        ...greenFor(grams, LOSS_OF_LEVEL_BPS.medium),
        madeOf: [],
        roasted: isRoasted(theirs),
        stepGrams: 454,
        coffee: null,
      });
    }
    return { coffees: coffees.sort((a, b) => b.grams - a.grams || a.name.localeCompare(b.name)), machine };
  });
}

/**
 * The first batch of a coffee goes in. From now on a change of the amounts divides only what is still missing, so we write down how much it was
 * until then.
 */
export async function itBegins(
  trx: Scoped,
  shopId: string,
  { roastId, coffeeId }: { readonly roastId: string; readonly coffeeId: string },
  at: Date,
): Promise<void> {
  const known = await trx
    .selectFrom("roast_began")
    .select("coffee_id")
    .where("roast_id", "=", roastId)
    .where("coffee_id", "=", coffeeId)
    .executeTakeFirst();
  if (known) return;
  const { coffees } = await planned(trx, at, shopId, roastId);
  const grams = coffees.find((c) => c.id === coffeeId)?.grams ?? 0;
  if (grams <= 0) return;
  await trx
    .insertInto("roast_began")
    .values({ roast_id: roastId, coffee_id: coffeeId, roastery_id: shopId, grams, began_at: at })
    .onConflict((c) => c.doNothing())
    .execute();
}
