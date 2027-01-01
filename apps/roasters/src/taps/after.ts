import type {
  BatchAtWork,
  CoffeeAtWork,
  CoffeeLine,
  PackBag,
  RoastPlan,
  Today,
  Waiting,
  WorkLine,
} from "@eightblocks/contracts";
import { coffeeNow, isOnPage, roastNow } from "@eightblocks/core/live";
import { NO_COLOR } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import { byServer, serverNow } from "../shop/server-clock";
import type { KeptTap, Tap } from "./queue";
import { UNDO_MS } from "./undo-time";

// What the lists look like with the taps of this device in them, before the server knows them. Every page puts its answer through these, so a tick
// is there at once, also in a basement.

type Of<K extends Tap["what"]> = Extract<Tap, { readonly what: K }>;
const some = <K extends Tap["what"]>(taps: readonly KeptTap[], ...what: readonly K[]) =>
  taps.filter((t): t is KeptTap & { readonly tap: Of<K> } =>
    (what as readonly string[]).includes(t.tap.what),
  );
const at = (t: KeptTap): string => new Date(byServer(t.at)).toISOString();

/** A line of a list, and what this device has said about it. */
export type LineHere = WorkLine & {
  /** Tapped here. `isSent`: every other device knows it, too. */
  readonly here?: { readonly what: "handed" | "ready"; readonly at: string; readonly isSent: boolean };
  /** In a few seconds this device asks them what they want instead. */
  readonly isAsked?: true;
};

const NOBODY: ReadonlySet<string> = new Set();
/** `asked`: whom we ask in a few seconds what they want instead. */
export function linesAfter(
  all: readonly WorkLine[],
  taps: readonly KeptTap[],
  asked: ReadonlySet<string> = NOBODY,
): readonly LineHere[] {
  const lines: readonly LineHere[] = all.map((l) => (asked.has(l.number) ? { ...l, isAsked: true } : l));
  if (taps.length === 0) return lines;
  const last = lastSaid(taps);
  return lines.map((line) => {
    const here = last.get(line.number);
    return here ? { ...line, here } : line;
  });
}
/** The last word of this device about the bag of an order. null: it was taken back. */
function lastSaid(taps: readonly KeptTap[]): ReadonlyMap<string, LineHere["here"] | null> {
  const last = new Map<string, LineHere["here"] | null>();
  for (const t of some(taps, "hand_over", "undo_hand_over", "ready", "undo_ready")) {
    const numbers = "numbers" in t.tap ? t.tap.numbers : [t.tap.number];
    const says =
      t.tap.what === "hand_over"
        ? ({ what: "handed", at: at(t), isSent: t.isDone } as const)
        : t.tap.what === "ready"
          ? ({ what: "ready", at: at(t), isSent: t.isDone } as const)
          : null;
    for (const number of numbers) last.set(number, says);
  }
  return last;
}
/** Whoever has their coffee is gone from the counter at once. Without a signal our server would leave them standing there. */
export function hereAfter(here: readonly Waiting[], taps: readonly KeptTap[]): readonly Waiting[] {
  if (here.length === 0 || taps.length === 0) return here;
  const last = lastSaid(taps);
  return here.flatMap((h) => {
    const orders = h.orders.filter((o) => last.get(o.number)?.what !== "handed");
    return orders.length === h.orders.length ? [h] : orders.length > 0 ? [{ ...h, orders }] : [];
  });
}

/** Handed over by this device, and nobody else knows it yet. */
export const isHanded = (line: LineHere): boolean => line.here?.what === "handed";

/** What was ticked here for each bag. null: the tick was taken back. */
function ticksIn(taps: readonly KeptTap[]): ReadonlyMap<string, { readonly at: string } | null> {
  const ticks = new Map<string, { readonly at: string } | null>();
  for (const t of some(taps, "pack"))
    for (const { item, bag } of t.tap.bags) ticks.set(`${item} ${bag}`, t.tap.packed ? { at: at(t) } : null);
  return ticks;
}
type KeepLine = Today["toKeep"][number];
/** Bags from the shelf that somebody still has to take away from the others, for an order that is not complete yet. */
export function keepAfter(lines: readonly KeepLine[], taps: readonly KeptTap[]): readonly KeepLine[] {
  const ticks = ticksIn(taps);
  return lines.filter((l) => l.keep.bags.some((b) => !ticks.get(`${b.item} ${b.bag}`)));
}

/** A tap of last night that still waits is not the count of this evening. */
const HALF_A_DAY = 12 * 3_600_000;
/** The shelf was counted on this device before closing, so nobody is asked to do it once more. */
export function closingAfter(closing: Today["closing"], taps: readonly KeptTap[]): Today["closing"] {
  if (!closing) return null;
  const tap = some(taps, "shelf_right")
    .filter((t) => Date.parse(closing.at) - byServer(t.at) < HALF_A_DAY)
    .at(-1);
  return tap ? { ...closing, counted: { at: at(tap), by: null } } : closing;
}

/** A coffee on the shelf: somebody has said "sold out" here, or how many ready bags there are. */
export function coffeeAfter<C extends Pick<CoffeeLine, "id" | "state" | "next" | "after" | "sizes">>(
  coffee: C,
  taps: readonly KeptTap[],
): C {
  let c = coffee;
  for (const { tap } of some(taps, "sold_out", "ready_bags"))
    if (tap.what === "ready_bags") {
      if (c.sizes.some((s) => s.id === tap.size))
        c = {
          ...c,
          sizes: c.sizes.map((s) =>
            s.id === tap.size
              ? {
                  ...s,
                  ready: tap.bags > 0 ? { ...s.ready, bags: tap.bags, roastedOn: tap.roastedOn } : null,
                }
              : s,
          ),
        };
    } else if (tap.coffee === c.id && isOnPage(c.state))
      c = {
        ...c,
        state: coffeeNow({
          status: "published",
          saleState: tap.on ? "on_sale" : "sold_out",
          parts: [],
          without: tap.on === null ? null : { on: tap.on, part: null },
          roasts: [c.next?.on, c.after].filter((on) => on != null),
        }),
      };
  return c;
}

/** The shelf of green coffee, with a count that is not sent yet. */
export function lotsAfter<
  L extends { readonly id: string; readonly booksLb: number | null; readonly countedOn: string | null },
>(lots: readonly L[], taps: readonly KeptTap[], today: string): readonly L[] {
  const counts = new Map(
    some(taps, "count_green").flatMap((t) => t.tap.counts.map((c) => [c.lot, c.pounds] as const)),
  );
  return lots.map((l) => {
    const pounds = counts.get(l.id);
    return pounds === undefined ? l : { ...l, booksLb: l.booksLb === null ? null : pounds, countedOn: today };
  });
}

export function bagsAfter(bags: readonly PackBag[], taps: readonly KeptTap[]): readonly PackBag[] {
  const ticks = ticksIn(taps);
  if (ticks.size === 0) return bags;
  return bags.map((b) => {
    const tick = ticks.get(`${b.item} ${b.bag}`);
    return tick === undefined ? b : { ...b, packed: tick && { at: tick.at, by: null } };
  });
}

const GRAMS = 453.592_37;
function batchesAfter(coffee: CoffeeAtWork, roast: string, taps: readonly KeptTap[]): readonly BatchAtWork[] {
  let done = coffee.done;
  const put = (one: BatchAtWork) => {
    done = [...done.filter((b) => b.number !== one.number), one].sort((a, b) => a.number - b.number);
  };
  for (const t of some(taps, "batch_in", "batch_out", "weigh")) {
    const { tap } = t;
    if (tap.product !== coffee.id || (tap.roast !== null && tap.roast !== roast)) continue;
    const before = done.find((b) => b.number === tap.number);
    const base = { number: tap.number, id: before?.id ?? null, at: at(t), by: null, corrected: false };
    if (tap.what === "batch_out") done = done.filter((b) => b.number !== tap.number);
    else if (tap.what === "batch_in")
      put({
        ...base,
        state: tap.greenLb === null ? "checked" : "in_work",
        greenGrams: tap.greenLb === null ? null : tap.greenLb * GRAMS,
        roastedGrams: null,
        because: null,
      });
    else
      put({
        ...base,
        state: "weighed",
        greenGrams: tap.greenLb * GRAMS,
        roastedGrams: tap.roastedLb * GRAMS,
        because: tap.because,
      });
  }
  return done;
}

/** A blend that only one café gets is gray (rule 52). Our server has no word for that. */
const NO_LOOK = { color: NO_COLOR as CoffeeAtWork["look"]["color"], bag: null };
const withGray = (plan: RoastPlan): RoastPlan =>
  plan.coffees.some((c) => c.isBlend)
    ? { ...plan, coffees: plan.coffees.map((c) => (c.isBlend ? { ...c, look: NO_LOOK } : c)) }
    : plan;

/**
 * The plan of a day with everything that was tapped here: batches, bags, and "Everything is roasted". It stands as it does by now, because without a
 * signal nobody tells this device that orders for it are closed.
 */
export function planAfter(came: RoastPlan, taps: readonly KeptTap[], timeZone: string): RoastPlan {
  const plan = withGray(came);
  const { state } = plan;
  let { undoUntil } = plan;
  let roastedAt = state.is === "roasted" ? state.at : null;
  let whole: { readonly at: string; readonly products: readonly string[] | null } | null = null;
  let isTakenBack = false;
  for (const t of some(taps, "roasted", "undo_roasted")) {
    if (t.tap.roast !== plan.id) continue;
    isTakenBack = t.tap.what === "undo_roasted";
    whole = t.tap.what === "roasted" ? { at: at(t), products: t.tap.products } : null;
    undoUntil = whole ? new Date(byServer(t.at) + UNDO_MS).toISOString() : null;
    if (isTakenBack) roastedAt = null;
  }
  const isRoasted = (id: string) =>
    whole !== null && (whole.products === null || whole.products.includes(id));
  const coffees = plan.coffees.map((c) => ({
    ...c,
    done: [...batchesAfter(c, plan.id, taps)],
    roasted: (c.roasted && !isTakenBack) || isRoasted(c.id),
  }));
  if (whole && coffees.every((c) => c.roasted || c.bags === 0)) roastedAt = whole.at;
  const now = new Date(serverNow());
  const here = roastNow({
    on: plan.on,
    today: w.dayAt(now, timeZone),
    orderBy: new Date(plan.orderBy),
    now,
    isClosed: state.is === "closed" || state.is === "roasted",
    roastedAt,
  });
  return {
    ...plan,
    coffees,
    // Only our server knows whether the regular orders are in it, and whether they take long.
    state: here.is === "closing" ? { ...here, takesLong: state.is === "closing" && state.takesLong } : here,
    undoUntil,
    bagsToPack: [...bagsAfter(plan.bagsToPack, taps)],
  };
}
