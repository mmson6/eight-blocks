import type { Cents } from "../shared/money";
import { addDays, mondayOf, type PlainDate } from "../shared/plain-date";
import { greenLbFor } from "./bag";
import { remember, within } from "./by-week";
import type { BatchFacts, CoffeeFacts, Facts, SoldRow } from "./facts";
import { greenPriceNow } from "./green";
import { LOSS_FROM_BATCHES, LOSS_OF_LEVEL_BPS, usualLoss } from "./roast-loss";

/** Green coffee in the book of a shop: what the roaster takes, what is there, and what the beans of a bag cost. */
export function openGreenBook(
  facts: Facts,
  coffees: ReadonlyMap<string, CoffeeFacts>,
  sold: ReadonlyMap<PlainDate, readonly SoldRow[]>,
) {
  const lots = new Map(facts.lots.map((l) => [l.id, l]));
  const firstWeighed = new Map<string, PlainDate>();
  const batchesOf = new Map<string, BatchFacts[]>();
  for (const b of facts.batches) {
    const first = firstWeighed.get(b.coffeeId);
    if (!first || b.on < first) firstWeighed.set(b.coffeeId, b.on);
    const list = batchesOf.get(b.coffeeId);
    if (list) list.push(b);
    else batchesOf.set(b.coffeeId, [b]);
  }
  for (const list of batchesOf.values()) list.sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));
  /**
   * What the roaster takes, as far as anybody knew in that week: what was typed, else the usual loss of the thirty
   * batches before, else the table. A week that is over keeps its number when new batches come in.
   */
  const lossAt = remember((coffeeId: string, monday: PlainDate): number => {
    const coffee = coffees.get(coffeeId);
    if (!coffee) return LOSS_OF_LEVEL_BPS.medium;
    const all = batchesOf.get(coffeeId) ?? [];
    if (coffee.lossFrom === "typed" || (coffee.lossFrom === "weighed" && all.length === 0)) {
      return coffee.lossBps;
    }
    const before = all.filter((b) => b.on < monday && !b.gotAway).slice(0, LOSS_FROM_BATCHES);
    return usualLoss(before)?.usualBps ?? LOSS_OF_LEVEL_BPS[coffee.roast ?? "medium"];
  });
  /**
   * Green that went into the roaster for a coffee after one day, up to another. From its first weighed batch on it is
   * what was weighed, and before that what its bags took. Sets are counted with the coffees in them.
   */
  const greenUsed = (coffeeId: string, after: PlainDate, until: PlainDate): number => {
    const first = firstWeighed.get(coffeeId);
    let pounds = 0;
    if (first && first <= until) {
      for (const b of facts.batches) {
        if (b.coffeeId === coffeeId && b.on > after && b.on <= until) pounds += b.greenLb;
      }
    }
    const last = first && first <= until ? addDays(first, -1) : until;
    if (last <= after) return pounds;
    for (const r of within(sold, addDays(after, 1), last)) {
      if (r.coffeeId === null || r.grams === null) continue;
      const coffee = coffees.get(r.coffeeId);
      const whole = coffee?.parts.reduce((n, p) => n + p.grams, 0) ?? 0;
      const share =
        r.coffeeId === coffeeId
          ? 1
          : whole === 0
            ? 0
            : (coffee?.parts.reduce((n, p) => n + (p.coffeeId === coffeeId ? p.grams : 0), 0) ?? 0) / whole;
      if (share > 0) pounds += greenLbFor(r.grams * r.bags * share, lossAt(coffeeId, mondayOf(r.on)));
    }
    return pounds;
  };

  /** By the books, at the end of a day: the last count, what came since, less what was used. Null: nobody knows. */
  const onHand = remember((lotId: string, on: PlainDate): number | null => {
    const lot = lots.get(lotId);
    if (!lot) return null;
    const count = [...lot.counts].filter((c) => c.on <= on).sort((a, b) => (a.on < b.on ? 1 : -1))[0];
    const came = lot.arrived.filter((a) => a.arrivedOn <= on && (!count || a.arrivedOn > count.on));
    // A price alone says nothing about how much is there.
    if (!count && came.every((a) => a.pounds === 0)) return null;
    const first = came.reduce((d, a) => (a.arrivedOn < d ? a.arrivedOn : d), on);
    const since = count?.on ?? addDays(first, -1);
    const used = facts.coffees.reduce((n, c) => {
      const share = c.madeOf.find((m) => m.lotId === lotId)?.shareBps ?? 0;
      return share === 0 ? n : n + (greenUsed(c.id, since, on) * share) / 10_000;
    }, 0);
    return Math.max(0, (count?.pounds ?? 0) + came.reduce((n, a) => n + a.pounds, 0) - used);
  });

  /** What a pound cost that went into the roaster on that day: first in, first out. */
  const greenPrice = remember((lotId: string, on: PlainDate): Cents | null => {
    const lot = lots.get(lotId);
    if (!lot || lot.arrived.length === 0) return null;
    const before = lot.arrived.filter((a) => a.arrivedOn <= on);
    // Before the first invoice we know of, that one stands for the ones before it.
    if (before.length === 0) {
      return lot.arrived.reduce((a, b) => (b.arrivedOn < a.arrivedOn ? b : a)).centsPerLb;
    }
    return greenPriceNow(before, before.length === 1 ? null : onHand(lotId, on));
  });

  /** A pound of green for this coffee, by what is in it. Null: a price is missing. */
  const greenPerLb = remember((coffeeId: string, monday: PlainDate): number | null => {
    const parts = coffees.get(coffeeId)?.madeOf ?? [];
    const whole = parts.reduce((n, p) => n + p.shareBps, 0);
    if (whole === 0) return null;
    let sum = 0;
    for (const p of parts) {
      const price = greenPrice(p.lotId, monday);
      if (price === null) return null;
      sum += price * p.shareBps;
    }
    return sum / whole;
  });

  /** Beans for so many grams of a coffee, or of a set. */
  const beansIn = (
    coffeeId: string,
    grams: number,
    on: PlainDate,
  ): { cents: number; greenLb: number } | null => {
    const coffee = coffees.get(coffeeId);
    if (!coffee) return null;
    if (coffee.parts.length > 0) {
      const whole = coffee.parts.reduce((n, p) => n + p.grams, 0);
      let sum = { cents: 0, greenLb: 0 };
      for (const p of coffee.parts) {
        const part = p.coffeeId === coffeeId ? null : beansIn(p.coffeeId, (grams * p.grams) / whole, on);
        if (!part) return null;
        sum = { cents: sum.cents + part.cents, greenLb: sum.greenLb + part.greenLb };
      }
      return sum;
    }
    const perLb = greenPerLb(coffeeId, mondayOf(on));
    if (perLb === null) return null;
    const greenLb = greenLbFor(grams, lossAt(coffeeId, mondayOf(on)));
    return { cents: greenLb * perLb, greenLb };
  };

  return { lossAt, greenUsed, onHand, greenPrice, greenPerLb, beansIn };
}
export type GreenBook = ReturnType<typeof openGreenBook>;
