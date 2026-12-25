import {
  beansCost,
  type Cents,
  type CoffeeRecord,
  cents,
  commissionFor,
  greenPriceNow,
  LOSS_OF_LEVEL_BPS,
  leftOf,
  type PlainDate,
  USUAL_CARD_RATE,
} from "@hereabouts/core";
import type { Scoped } from "../actor";
import { readPricingData } from "../fee-plan-reader";
import { asSystem } from "../roles";

// What a bag costs its shop. The prices of green, the loss and the bags are the owner's own numbers, so they are read
// as the person themselves: who may not see them gets nothing back (docs/NUMBERS.md, part 5).

interface Rate {
  readonly rateBps: number;
  readonly fixed: Cents;
}
export interface LotRow {
  readonly id: string;
  readonly name: string;
  readonly lotCode: string | null;
  readonly shareBps: number;
  readonly priceNow: Cents | null;
  /** By the books: the last count, what came since, less what was roasted. null: nobody counted or bought. */
  readonly onHandLb: number | null;
}
export interface ShopCosts {
  readonly counter: Rate;
  readonly website: Rate;
  readonly here: Rate;
  /** Our commission on somebody we brought: on the first order, and on every later one. */
  readonly firstBps: number;
  readonly againBps: number;
  readonly coffees: ReadonlyMap<
    string,
    {
      readonly lots: readonly LotRow[];
      readonly lossBps: number;
      readonly lossFrom: "usual" | "typed" | "weighed";
    }
  >;
  /** Bag, valve and label, by size. */
  readonly packaging: ReadonlyMap<string, Cents>;
}

/** Green in the shop, by lot, from counts, purchases and weighed batches. */
export async function loadGreen(
  trx: Scoped,
  shopId: string,
): Promise<
  ReadonlyMap<
    string,
    {
      readonly id: string;
      readonly name: string;
      readonly lotCode: string | null;
      readonly priceNow: Cents | null;
      readonly onHandLb: number | null;
    }
  >
> {
  const lots = await trx
    .selectFrom("green_lot")
    .select(["id", "name", "lot_code"])
    .where("roastery_id", "=", shopId)
    .execute();
  if (lots.length === 0) return new Map();
  const purchases = await trx
    .selectFrom("green_purchase")
    .select(["green_lot_id", "pounds", "cents_per_lb", "arrived_on"])
    .where("roastery_id", "=", shopId)
    .where("arrived_on", "is not", null)
    .execute();
  const counts = await trx
    .selectFrom("green_count")
    .select(["green_lot_id", "pounds", "counted_at"])
    .where("roastery_id", "=", shopId)
    .orderBy("counted_at", "desc")
    .execute();
  const used = await trx
    .selectFrom("roast_batch as b")
    .innerJoin("coffee_made_of as m", "m.product_id", "b.product_id")
    .select(["m.green_lot_id", "m.share_bps", "b.green_lb", "b.roasted_at"])
    .where("b.roastery_id", "=", shopId)
    .execute();
  return new Map(
    lots.map((l) => {
      const mine = purchases.filter((p) => p.green_lot_id === l.id);
      const count = counts.find((c) => c.green_lot_id === l.id);
      const since = count?.counted_at ?? null;
      const day = since?.toISOString().slice(0, 10) ?? "";
      const came = mine
        .filter((p) => since === null || (p.arrived_on as string) > day)
        .reduce((n, p) => n + Number(p.pounds), 0);
      const went = used
        .filter((u) => u.green_lot_id === l.id && (since === null || u.roasted_at > since))
        .reduce((n, u) => n + (Number(u.green_lb) * u.share_bps) / 10_000, 0);
      const onHandLb =
        count || mine.length > 0 ? Math.max(0, Number(count?.pounds ?? 0) + came - went) : null;
      return [
        l.id,
        {
          id: l.id,
          name: l.name,
          lotCode: l.lot_code,
          onHandLb,
          priceNow: greenPriceNow(
            mine.map((p) => ({
              pounds: Number(p.pounds),
              centsPerLb: cents(p.cents_per_lb),
              arrivedOn: p.arrived_on as PlainDate,
            })),
            onHandLb,
          ),
        },
      ];
    }),
  );
}

/** Everything `keptFrom` needs, for all coffees of a shop at once. */
export async function loadCosts(
  trx: Scoped,
  now: Date,
  shopId: string,
  coffees: readonly Pick<CoffeeRecord, "id" | "roastLevel">[],
): Promise<ShopCosts> {
  const green = await loadGreen(trx, shopId);
  const madeOf = await trx
    .selectFrom("coffee_made_of")
    .select(["product_id", "green_lot_id", "share_bps"])
    .where("roastery_id", "=", shopId)
    .orderBy("share_bps", "desc")
    .execute();
  const losses = await trx.selectFrom("coffee_loss").selectAll().where("roastery_id", "=", shopId).execute();
  const bags = await trx
    .selectFrom("bag_cost")
    .select(["product_variant_id", "packaging_cents"])
    .where("roastery_id", "=", shopId)
    .execute();
  const places = await trx.selectFrom("place_rate").selectAll().where("roastery_id", "=", shopId).execute();
  const rateAt = (place: "counter" | "website"): Rate => {
    const p = places.find((x) => x.place === place);
    return p ? { rateBps: p.card_rate_bps, fixed: cents(p.card_fixed_cents) } : USUAL_CARD_RATE[place];
  };
  // Our own rates are not theirs to look up, so our code reads them.
  const ours = await asSystem(trx, async () => {
    const market = await trx
      .selectFrom("market as m")
      .innerJoin("roastery as r", "r.market_id", "m.id")
      .select(["m.card_rate_bps", "m.card_fixed_cents"])
      .where("r.id", "=", shopId)
      .executeTakeFirstOrThrow();
    return { market, pricing: await readPricingData(trx, shopId) };
  });
  const rate = (orderSeq: "first" | "repeat") =>
    commissionFor(ours.pricing, { acquisition: "platform", orderSeq, at: now }).rateBps;
  return {
    counter: rateAt("counter"),
    website: rateAt("website"),
    here: { rateBps: ours.market.card_rate_bps, fixed: cents(ours.market.card_fixed_cents) },
    firstBps: rate("first"),
    againBps: rate("repeat"),
    packaging: new Map(bags.map((b) => [b.product_variant_id, cents(b.packaging_cents)])),
    coffees: new Map(
      coffees.map((c) => {
        const loss = losses.find((l) => l.product_id === c.id);
        return [
          c.id,
          {
            lossBps: loss?.loss_bps ?? LOSS_OF_LEVEL_BPS[c.roastLevel ?? "medium"],
            lossFrom: loss?.comes_from ?? "usual",
            lots: madeOf
              .filter((m) => m.product_id === c.id)
              .flatMap((m): LotRow[] => {
                const lot = green.get(m.green_lot_id);
                return lot ? [{ ...lot, shareBps: m.share_bps }] : [];
              }),
          },
        ];
      }),
    ),
  };
}

export interface KeepsOnPage {
  readonly counter: Cents;
  readonly again: Cents;
  readonly first: Cents;
}

/** What the beans in so many grams cost. null: a price of green is missing. */
export function beansOf(costs: ShopCosts, coffeeId: string, grams: number): Cents | null {
  const c = costs.coffees.get(coffeeId);
  const shares = c?.lots.reduce((n, l) => n + l.shareBps, 0) ?? 0;
  if (!c || shares === 0 || c.lots.some((l) => l.priceNow === null)) return null;
  const perLb = c.lots.reduce((n, l) => n + (l.priceNow ?? 0) * l.shareBps, 0) / shares;
  return beansCost(grams, c.lossBps, perLb as Cents);
}

/** What one bag leaves. null: we do not know what the beans or the bag cost, so we say nothing. */
export function keptFrom(
  costs: ShopCosts,
  c: Pick<CoffeeRecord, "id" | "parts" | "kind">,
  size: { readonly id: string | null; readonly grams: number; readonly price: Cents },
  /** A size that has no cost of its own yet takes that of the size beside it. */
  like: string | null = null,
): KeepsOnPage | null {
  if (size.price <= 0) return null;
  const parts = c.kind === "set" ? c.parts : [{ coffeeId: c.id, grams: size.grams }];
  const beans = parts.map((p) => beansOf(costs, p.coffeeId, p.grams));
  const one =
    (size.id ? costs.packaging.get(size.id) : undefined) ?? (like ? costs.packaging.get(like) : undefined);
  // The bags of a set are the smallest ones the shop has.
  const packaging =
    c.kind === "set" && one === undefined && costs.packaging.size > 0
      ? cents(Math.min(...costs.packaging.values()) * parts.length)
      : one;
  if (parts.length === 0 || packaging === undefined || beans.some((b) => b === null)) return null;
  const beansCents = cents(beans.reduce<number>((n, b) => n + (b ?? 0), 0));
  const left = (rate: Rate, commissionBps: number): Cents =>
    leftOf({
      priceCents: size.price,
      beansCents,
      packagingCents: packaging,
      cardRateBps: rate.rateBps,
      cardFixedCents: rate.fixed,
      commissionBps,
      postageCents: cents(0),
    }).left;
  return {
    counter: left(costs.counter, 0),
    again: left(costs.here, costs.againBps),
    first: left(costs.here, costs.firstBps),
  };
}
