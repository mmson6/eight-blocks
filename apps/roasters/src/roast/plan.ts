import type { BatchAtWork, CoffeeAtWork, RoastPlan } from "@eightblocks/contracts";
import { isUnusual, type LossRange, lossOf } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { BatchState } from "../kit/parts";

// What is next beside the roaster (roasters 4.1 to 4.8). Plain sums over one answer of our server, so the page asks nobody while somebody weighs.

const POUND = 453.592_37;
export const lbOf = (grams: number): number => grams / POUND;
export const gramsOf = (lb: number): number => lb * POUND;

/** A weight as it stands on a scale of this kind: "4.9" to weigh, "4.90" when it was weighed. Nobody looks for a tenth in "1,087". */
export type Unit = "lb" | "kg" | "g";
export const UNITS: readonly Unit[] = ["lb", "kg", "g"];
export function toWeigh(grams: number, unit: Unit): string {
  const n = { g: grams, kg: grams / 1000, lb: lbOf(grams) }[unit];
  if (unit === "g" || n >= 1000) return Math.round(n).toLocaleString("en-US");
  return n.toFixed(unit === "kg" ? 2 : 1);
}
/** All that a day needs. Whoever weighs in grams adds up in kilograms. */
export const forAll = (unit: Unit): Unit => (unit === "g" ? "kg" : unit);
export const weighed = (grams: number, unit: Unit): string =>
  unit === "g" ? String(Math.round(grams)) : (unit === "kg" ? grams / 1000 : lbOf(grams)).toFixed(2);
/** "16.5 lb": without zeros that say nothing. */
export const inPounds = (grams: number): string => `${Number(lbOf(grams).toFixed(2))} lb`;

export interface BatchesNow {
  readonly coffee: CoffeeAtWork;
  /** So many batches there are, also those that were not planned. */
  readonly of: number;
  /** Green coffee for the next one. */
  readonly each: number;
  readonly states: readonly BatchState[];
  /** The numbers of those that nobody has begun. */
  readonly waits: readonly number[];
  readonly inRoaster: readonly BatchAtWork[];
  readonly isDone: boolean;
}

/** Less than this is a scale that is not exact, and no batch. */
const NOTHING = 0.06;
export function batchesNow(c: CoffeeAtWork): BatchesNow {
  const last = Math.max(0, ...c.done.map((b) => b.number));
  const went = c.done.reduce((n, b) => n + (b.greenGrams ?? c.batches?.eachGrams ?? 0), 0);
  const missing = Math.max(0, c.greenGrams - went);
  // Nobody has told us how large their roaster is. Then what is left is one batch, and whoever weighs it says how much it was.
  const planned = c.batches?.count ?? (c.roasted || missing < c.greenGrams * NOTHING ? last : last + 1);
  const of = Math.max(planned, last);
  const at = new Map(c.done.map((b) => [b.number, b]));
  const numbers = Array.from({ length: of }, (_, i) => i + 1);
  const waits = c.roasted ? [] : numbers.filter((n) => !at.has(n));
  const inRoaster = c.roasted ? [] : c.done.filter((b) => b.state === "in_work");
  return {
    coffee: c,
    of,
    each: c.batches?.eachGrams ?? missing,
    states: numbers.map((n) =>
      c.roasted ? "done" : !at.has(n) ? "waits" : at.get(n)?.state === "in_work" ? "in" : "done",
    ),
    waits,
    inRoaster,
    isDone: c.roasted || (of > 0 && waits.length === 0 && inRoaster.length === 0),
  };
}

export interface NextBatch {
  readonly now: BatchesNow;
  readonly number: number;
  /** "Then Guji, 2 × 4.7." */
  readonly then: string | null;
}
/** The first one in the order of the shop that nobody has weighed. */
export function nextBatch(plan: RoastPlan, unit: Unit = "lb"): NextBatch | null {
  const all = plan.coffees.map(batchesNow);
  const at = all.findIndex((n) => n.waits.length > 0);
  const now = all[at];
  const number = now?.waits[0];
  if (!now || number === undefined) return null;
  const after = all.slice(at + 1).find((n) => n.waits.length > 0);
  const then =
    now.waits.length > 1
      ? `Then batch ${now.waits[1]}, the same again.`
      : after
        ? `Then ${w.shortCoffee(after.coffee.name)}, ${after.of > 1 ? `${after.of} × ` : ""}${toWeigh(after.each, unit)}.`
        : null;
  return { now, number, then };
}
/** Everything that is in the roaster now, over all coffees. */
export const inRoasterNow = (plan: RoastPlan) =>
  plan.coffees.map(batchesNow).flatMap((now) => now.inRoaster.map((batch) => ({ now, batch })));

export function batchCount(plan: RoastPlan): { readonly done: number; readonly of: number } {
  const all = plan.coffees.map(batchesNow);
  return {
    done: all.reduce((n, c) => n + c.states.filter((s) => s === "done").length, 0),
    of: all.reduce((n, c) => n + c.of, 0),
  };
}
/** Every batch has its tick, and nothing is in the roaster anymore. */
export const isAllDone = (plan: RoastPlan): boolean => {
  const { done, of } = batchCount(plan);
  return of > 0 && done >= of && inRoasterNow(plan).length === 0;
};
/** A roaster has a smallest batch, so more can go in than was ordered. What is weighed counts as it was, because the amounts may have changed since. */
export const greenIn = (plan: RoastPlan): number =>
  plan.coffees.map(batchesNow).reduce((n, { coffee: c, waits, each }) => {
    if (!c.batches) return n + c.greenGrams;
    const went = c.done.reduce((sum, b) => sum + (b.greenGrams ?? each), 0);
    return n + went + (c.roasted ? 0 : waits.length * each);
  }, 0);

/** Half a bag. Less than that stays in the bins and is no matter for anybody. */
const LEFT_OVER = 200;
/** The smallest batch of the roaster is more than what was ordered: so much of each coffee is left over then. */
export const leftOver = (plan: Pick<RoastPlan, "coffees">) =>
  plan.coffees.flatMap((c) =>
    !c.roasted && c.batches && c.batches.extraGrams > LEFT_OVER
      ? [{ name: c.name, grams: c.batches.extraGrams }]
      : [],
  );

/** What the tab shows. ahead: people still order for it. now: what is to be roasted. */
export type Phase = "ahead" | "now" | "roasted";
const PHASES: Readonly<Record<RoastPlan["state"]["is"], Phase>> = {
  open: "ahead",
  closing: "now",
  closed: "now",
  roasted: "roasted",
};
export const phaseOf = (plan: RoastPlan): Phase => PHASES[plan.state.is];
/** While it is "closing". */
export const JUST_CLOSED = "Orders have just closed. In a minute the regular orders are in it, too.";
/** A batch of it is weighed or ticked. */
export const isBegun = (plan: Pick<RoastPlan, "coffees">): boolean =>
  plan.coffees.some((c) => c.done.length > 0);

export interface LossSays {
  readonly bps: number | null;
  readonly is: "usual" | "more" | "less" | "unknown" | "wrong";
  readonly says: string;
}
const range = (r: LossRange) => `${Math.round(r.lowBps / 100)} to ${Math.round(r.highBps / 100)}%`;
/** What a batch has lost, for whoever still stands beside the scale. */
export function lossSays(greenLb: number, roastedLb: number, usual: LossRange | null): LossSays {
  if (roastedLb >= greenLb) return { bps: null, is: "wrong", says: "That is more than went in." };
  const bps = lossOf({ greenLb, roastedLb });
  const lost = `Lost ${(bps / 100).toFixed(1)}%.`;
  if (!usual) return { bps, is: "unknown", says: lost };
  if (!isUnusual({ greenLb, roastedLb }, usual))
    return { bps, is: "usual", says: `${lost} Usual for this coffee.` };
  return bps > usual.highBps
    ? { bps, is: "more", says: `${lost} Usual is ${range(usual)}.` }
    : { bps, is: "less", says: `${lost} That is little. Usual is ${range(usual)}.` };
}
export const usualSays = range;

/** Five times the plan is no larger batch. It is grams on a scale for pounds, or a point that is missing. */
const FAR_OFF = 5;
const HARDLY_ANY_BPS = 500;
/** While nobody knows yet what is usual here. The darkest roast loses about a fifth. */
const TOO_MUCH_BPS = 4000;
/** What cannot be right is asked about once more before it is saved (rule 26). null: nothing is odd about it. */
export function oddWeight(o: {
  readonly greenLb: number;
  readonly roastedLb: number;
  /** Green coffee for one batch in the plan. null: nobody knows how large it should be. */
  readonly planGrams: number | null;
  readonly usual: LossRange | null;
  readonly unit: Unit;
}): string | null {
  const planLb = o.planGrams === null ? null : lbOf(o.planGrams);
  if (planLb && o.planGrams && (o.greenLb >= planLb * FAR_OFF || o.greenLb * FAR_OFF <= planLb))
    return `The plan says ${toWeigh(o.planGrams, o.unit)} ${o.unit} of green coffee for this batch. Is the weight right?`;
  const bps = lossOf(o);
  const lost = `${(bps / 100).toFixed(1)}%`;
  if (bps < HARDLY_ANY_BPS)
    return `It lost only ${lost}. Coffee usually loses more than a tenth. Is that right?`;
  if (!o.usual && bps > TOO_MUCH_BPS)
    return `It lost ${lost}. Coffee usually loses about a sixth. Is that right?`;
  return null;
}

// ---- What came out is less than the plan ----

/** Under half an ounce nobody packs a bag less. */
const LEAST_GRAMS = 15;
/** What came out of all batches of a coffee, and what is missing. null: not all of them are weighed, or it is enough. */
export function shortOf(
  c: CoffeeAtWork,
): { readonly outGrams: number; readonly missingGrams: number } | null {
  const now = batchesNow(c);
  if (now.waits.length > 0 || now.inRoaster.length > 0 || c.done.some((b) => b.state !== "weighed"))
    return null;
  const outGrams = c.done
    .filter((b) => b.because !== "got_away")
    .reduce((n, b) => n + (b.roastedGrams ?? 0), 0);
  const missingGrams = c.grams - outGrams;
  return missingGrams > Math.max(LEAST_GRAMS, c.grams * 0.005) ? { outGrams, missingGrams } : null;
}
export interface Part {
  readonly who: "here" | "business" | "website" | "wholesale" | "shelf";
  readonly wantsGrams: number;
  readonly getsGrams: number;
}
/** People who have paid come first, and the shop's own shelf gives up its bags before anybody else does. */
export function shareOut(c: CoffeeAtWork, outGrams: number): readonly Part[] {
  let left = outGrams;
  const wants: readonly (readonly [Part["who"], number])[] = [
    ["here", c.hereGrams],
    ["business", c.businessGrams],
    ["website", c.extra.website],
    ["wholesale", c.extra.wholesale],
    ["shelf", c.extra.shelf],
  ];
  return wants
    .filter(([, grams]) => grams > 0)
    .map(([who, wantsGrams]) => {
      const step = who === "business" ? 1 : Math.max(1, c.stepGrams);
      const fits =
        left + LEAST_GRAMS >= wantsGrams ? wantsGrams : Math.floor(Math.max(0, left) / step) * step;
      left -= fits;
      return { who, wantsGrams, getsGrams: fits };
    });
}
