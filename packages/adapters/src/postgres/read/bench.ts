import {
  type BatchBecause,
  bagsOfLine,
  LOSS_FROM_BATCHES,
  type LossRange,
  type OrderRecord,
  type PlainDate,
  toKeep,
  usualLoss,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { asSystem } from "../roles";

// What stands beside the roaster and on the packing table right now: weights, ticks, and in which order somebody roasts. Read as the person who
// asks, because it is a matter of the team.

const GRAMS_PER_POUND = 453.59237;
const grams = (lb: string | number | null): number | null =>
  lb === null ? null : Math.round(Number(lb) * GRAMS_PER_POUND);

/** in_work: its green coffee is weighed. checked: only ticked off. weighed: both weights are there. */
export interface BatchOnBench {
  readonly id: string | null;
  readonly number: number;
  readonly state: "in_work" | "checked" | "weighed";
  readonly greenGrams: number | null;
  readonly roastedGrams: number | null;
  readonly at: Date;
  readonly by: string;
  readonly because: BatchBecause | null;
  readonly gotAway: boolean;
  readonly isCorrected: boolean;
}
export interface Bench {
  readonly batches: ReadonlyMap<string, readonly BatchOnBench[]>;
  /** The order in which this shop roasts, as far as somebody has set one. */
  readonly places: ReadonlyMap<string, number>;
  /** Nobody can order these for this roast anymore. */
  readonly without: ReadonlySet<string>;
  /** What each coffee usually loses, once six batches of it are weighed. */
  readonly ranges: ReadonlyMap<string, LossRange>;
  readonly batchesAnHour: number | null;
}

export async function benchOf(
  trx: Scoped,
  shopId: string,
  roast: { readonly id: string; readonly on: PlainDate; readonly timeZone: string },
): Promise<Bench> {
  const weighed = await sql<{
    id: string;
    product_id: string;
    batch_number: number;
    green_lb: string;
    roasted_lb: string;
    roasted_at: Date;
    weighed_by: string;
    because: BatchBecause | null;
    got_away: boolean;
    corrected_at: Date | null;
  }>`
    select id, product_id, batch_number, green_lb, roasted_lb, roasted_at, weighed_by, because, got_away, corrected_at from roast_batch
    where roastery_id = ${shopId}
      and (roast_id = ${roast.id} or (roast_id is null and (roasted_at at time zone ${roast.timeZone})::date = ${roast.on}::date))
    order by batch_number, roasted_at`.execute(trx);
  const inWork = await trx.selectFrom("batch_in_work").selectAll().where("roast_id", "=", roast.id).execute();
  const batches = new Map<string, BatchOnBench[]>();
  const add = (productId: string, b: BatchOnBench) => {
    const list = batches.get(productId) ?? [];
    list.push(b);
    batches.set(productId, list);
  };
  for (const b of weighed.rows)
    add(b.product_id, {
      id: b.id,
      number: b.batch_number,
      state: "weighed",
      greenGrams: grams(b.green_lb),
      roastedGrams: grams(b.roasted_lb),
      at: b.roasted_at,
      by: b.weighed_by,
      because: b.because,
      gotAway: b.got_away,
      isCorrected: b.corrected_at !== null,
    });
  for (const b of inWork) {
    if (batches.get(b.product_id)?.some((x) => x.number === b.number)) continue;
    add(b.product_id, {
      id: null,
      number: b.number,
      state: b.is_checked ? "checked" : "in_work",
      greenGrams: grams(b.green_lb),
      roastedGrams: null,
      at: b.weighed_at,
      by: b.weighed_by,
      because: null,
      gotAway: false,
      isCorrected: false,
    });
  }
  // A blend that only one café gets. It stands in the plan under its own id, and in no roast log.
  const forCafes = await trx.selectFrom("cafe_batch").selectAll().where("roast_id", "=", roast.id).execute();
  for (const b of forCafes)
    add(b.coffee_id, {
      id: null,
      number: b.number,
      state: b.green_lb === null ? "checked" : b.roasted_lb === null ? "in_work" : "weighed",
      greenGrams: grams(b.green_lb),
      roastedGrams: grams(b.roasted_lb),
      at: b.weighed_at,
      by: b.weighed_by,
      because: null,
      gotAway: false,
      isCorrected: false,
    });
  for (const list of batches.values()) list.sort((a, b) => a.number - b.number);

  const without = await trx
    .selectFrom("roast_without")
    .select("product_id")
    .where("roast_id", "=", roast.id)
    .execute();
  const machine = await trx
    .selectFrom("roaster_machine")
    .select("batches_an_hour")
    .where("roastery_id", "=", shopId)
    .executeTakeFirst();
  return {
    batches,
    places: await placesInRoast(trx, shopId),
    without: new Set(without.map((x) => x.product_id)),
    ranges: await rangesOf(trx, shopId),
    batchesAnHour: machine ? Number(machine.batches_an_hour) : null,
  };
}

/** In which order a shop roasts, as somebody of it has sorted the coffees. Also the blends of single businesses. The others come after them. */
export async function placesInRoast(trx: Scoped, shopId: string): Promise<ReadonlyMap<string, number>> {
  const order = await trx
    .selectFrom("roast_order")
    .select(["product_id", "place"])
    .where("roastery_id", "=", shopId)
    .execute();
  const theirs = await asSystem(trx, () =>
    trx
      .selectFrom("wholesale_coffee")
      .select(["id", "roast_place"])
      .where("roastery_id", "=", shopId)
      .where("roast_place", "is not", null)
      .execute(),
  );
  return new Map([
    ...order.map((o) => [o.product_id, o.place] as const),
    ...theirs.map((o) => [o.id, o.roast_place ?? 0] as const),
  ]);
}

/** What each coffee of a shop usually loses, from its newest batches. One that got away says nothing about it. */
export async function rangesOf(trx: Scoped, shopId: string): Promise<ReadonlyMap<string, LossRange>> {
  const { rows } = await sql<{ product_id: string; green_lb: string; roasted_lb: string }>`
    select product_id, green_lb, roasted_lb from (
      select product_id, green_lb, roasted_lb, roasted_at,
             row_number() over (partition by product_id order by roasted_at desc) as n
      from roast_batch where roastery_id = ${shopId} and not got_away) b
    where n <= ${LOSS_FROM_BATCHES} order by roasted_at desc`.execute(trx);
  const by = new Map<string, { greenLb: number; roastedLb: number }[]>();
  for (const r of rows) {
    const list = by.get(r.product_id) ?? [];
    list.push({ greenLb: Number(r.green_lb), roastedLb: Number(r.roasted_lb) });
    by.set(r.product_id, list);
  }
  const found = new Map<string, LossRange>();
  for (const [id, list] of by) {
    const range = usualLoss(list);
    if (range) found.set(id, range);
  }
  return found;
}

/** Who has packed which bag of these orders. */
export async function packedBags(
  trx: Scoped,
  itemIds: readonly string[],
): Promise<ReadonlyMap<string, { readonly at: Date; readonly by: string }>> {
  if (itemIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom("packed_bag")
    .select(["order_item_id", "bag", "packed_at", "packed_by"])
    .where("order_item_id", "in", [...itemIds])
    .execute();
  return new Map(rows.map((b) => [`${b.order_item_id}:${b.bag}`, { at: b.packed_at, by: b.packed_by }]));
}
/** What was ticked since then, for a tablet that asks every ten seconds. */
export async function tickedSince(trx: Scoped, shopId: string, since: Date): Promise<ReadonlySet<string>> {
  const rows = await trx
    .selectFrom("packed_bag")
    .select(["order_item_id", "bag"])
    .where("roastery_id", "=", shopId)
    .where("packed_at", ">", since)
    .execute();
  return new Set(rows.map((b) => `${b.order_item_id}:${b.bag}`));
}

/** What somebody still has to take away from the ready bags, for orders that are not complete yet (`toKeep`). Only those bags are in the lines. */
export const notKeptYet = <T extends { readonly order: OrderRecord; readonly held: ReadonlySet<string> }>(
  lines: readonly T[],
  ticked: { has(key: string): boolean },
) =>
  lines.flatMap((line) => {
    const { order } = line;
    const bagsOf = (i: OrderRecord["items"][number]) =>
      bagsOfLine(order.id, "", i).map((b) => ({ item: b.itemId, bag: b.bag }));
    const items = toKeep(order).filter(
      (i) => !line.held.has(i.id) && bagsOf(i).some((b) => !ticked.has(`${b.item}:${b.bag}`)),
    );
    if (items.length === 0) return [];
    const until = order.roastId === null ? null : order.roastOn;
    return [{ ...line, order: { ...order, items }, keep: { until, bags: items.flatMap(bagsOf) } }];
  });
