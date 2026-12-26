import { arrival } from "../orders/arrival";
import { boxOf } from "../pricing/parcel";
import { localTime } from "../shared/local-time";
import type { PlainDate } from "../shared/plain-date";
import { cupsIn, daysPerBag, leftAtHome, sayItRunsOut, whenGone } from "../shelf/at-home";
import { boxPrice, type InList, mainSize, nextRoastOf, readyOf } from "./menu";
import { leaves, opensNext } from "./price-bag";

// "Your Guatemala Huehuetenango runs out around Sat, Apr 17" (Web 12.5): what somebody still has at home, and what comes in time.

/** Coffee that somebody has had from us since a day. Several bags of one line are one of these. */
export interface HadCoffee {
  readonly id: string;
  readonly coffeeId: string;
  readonly name: string;
  readonly shop: string;
  readonly grams: number;
  readonly roastedOn: PlainDate;
  readonly since: PlainDate;
  readonly get: "pickup" | "shipping";
  readonly bestUntilDay: number | null;
  /** "Would you buy it again?" Null: nobody asked, or no answer. */
  readonly again: boolean | null;
}

export interface RunsOut {
  /** What is empty last. */
  readonly last: HadCoffee;
  readonly on: PlainDate;
  /** What to buy: the same again, or another one they know, if only that comes in time. */
  readonly next: InList;
  readonly same: boolean;
  readonly get: "pickup" | "shipping";
}

export interface HowItComes {
  readonly now: Date;
  readonly holidays: readonly PlainDate[];
}

/** The first day on which somebody can have this coffee, ready or roasted. The way they got the last one, if the shop still offers it. */
export function comesOn(
  c: InList,
  wish: "pickup" | "shipping",
  { now, holidays }: HowItComes,
): { readonly on: PlainDate; readonly get: "pickup" | "shipping" } | null {
  const { shop } = c;
  const get = shop.pickup && (wish === "pickup" || !shop.ships) ? "pickup" : shop.ships ? "shipping" : null;
  const roast = nextRoastOf(c);
  const ready = readyOf(c) !== null;
  if (!get || (!ready && !roast)) return null;
  const today = localTime(now, shop.timeZone).day;
  if (get === "pickup") {
    const at = ready ? opensNext(shop, now) : (roast?.pickupFrom ?? now);
    return { on: localTime(at, shop.timeZone).day, get };
  }
  const box = boxPrice(shop, boxOf([{ grams: mainSize(c)?.grams ?? 340, quantity: 1 }]).grams);
  if (!box) return null;
  const leavesOn = leaves(shop, ready ? null : (roast?.boxesLeaveAt ?? null), today, {
    mailHolidays: holidays,
  });
  return { on: arrival(leavesOn, { min: box.daysMin, max: box.daysMax }, holidays).until, get };
}

/** Null: there is enough, something is on its way, or nothing we could name comes in time. */
export function runsOut(o: {
  /** Of the last ninety days. */
  readonly had: readonly HadCoffee[];
  /** Their answer to "How long does a bag last you?". */
  readonly answer: number | null;
  readonly onItsWay: boolean;
  readonly menu: readonly InList[];
  readonly today: PlainDate;
  readonly how: HowItComes;
}): RunsOut | null {
  const perBag = daysPerBag(
    o.answer,
    o.had.map((h) => ({ on: h.since, cups: cupsIn(h.grams) })),
  );
  const bags = o.had.map((h) => ({
    id: h.id,
    roastedOn: h.roastedOn,
    since: h.since,
    cupsLeft: cupsIn(h.grams),
    ...(h.bestUntilDay === null ? {} : { bestUntilDay: h.bestUntilDay }),
  }));
  const { allGoneOn, runsOutOn } = whenGone(leftAtHome(bags, perBag, o.today), perBag, o.today);
  const last = o.had.find((h) => runsOutOn.get(h.id) === allGoneOn);
  if (!last || !allGoneOn) return null;
  const known = [last.coffeeId, ...o.had.filter((h) => h.again !== false).map((h) => h.coffeeId)];
  const offers = [...new Set(last.again === false ? known.slice(1) : known)].flatMap((id) => {
    const next = o.menu.find((c) => c.id === id);
    const comes = next && comesOn(next, last.get, o.how);
    const inTime =
      comes && sayItRunsOut({ today: o.today, allGoneOn, onItsWay: o.onItsWay, nextArrival: comes.on });
    return next && comes && inTime ? [{ next, on: comes.on, get: comes.get }] : [];
  });
  // The same again if it comes in time. Otherwise whatever is there first.
  const pick =
    offers.find((x) => x.next.id === last.coffeeId) ?? offers.sort((a, b) => (a.on < b.on ? -1 : 1))[0];
  return pick
    ? { last, on: allGoneOn, next: pick.next, same: pick.next.id === last.coffeeId, get: pick.get }
    : null;
}
