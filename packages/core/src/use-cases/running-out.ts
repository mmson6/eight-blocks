import { arrival } from "../orders/arrival";
import type { OpenRoast } from "../orders/bag";
import { boxOf } from "../pricing/parcel";
import { localTime } from "../shared/local-time";
import type { PlainDate } from "../shared/plain-date";
import { sayItRunsOut } from "../shelf/at-home";
import { type HomeBag, type ShelfNow, shelfNow } from "../shelf/bag";
import { boxPrice, type InList, mainSize, nextRoastOf, readyOf } from "./menu";
import { leaves, opensNext } from "./price-bag";

// "Your Guatemala Huehuetenango runs out around Sat, Apr 17" (Web 12.5, App 2.1): what somebody still has at home, and what comes in
// time. And when there is still time: when to order next (App 2.6).

/** A bag on somebody's shelf, with what we know about its coffee. */
export interface HadCoffee extends HomeBag {
  /** Null: it is from a roaster that is not here. */
  readonly coffeeId: string | null;
  readonly name: string;
  readonly shop: string;
  readonly get: "pickup" | "shipping";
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
  /** The roast to order from. Null: a bag of it is ready. */
  readonly roast: OpenRoast | null;
  /** On this day they have it. */
  readonly comesOn: PlainDate;
  /** About three days are left, so we say it. Otherwise it is only the last roast that still comes in time. */
  readonly hurry: boolean;
}

export interface HowItComes {
  readonly now: Date;
  readonly holidays: readonly PlainDate[];
}

/** The way they got the last one, if the shop still offers it. */
const wayOf = ({ shop }: InList, wish: "pickup" | "shipping") =>
  shop.pickup && (wish === "pickup" || !shop.ships) ? "pickup" : shop.ships ? "shipping" : null;

/** The day on which somebody has it: from this roast, or a bag that is ready. */
function dayItComes(
  c: InList,
  roast: OpenRoast | null,
  wish: "pickup" | "shipping",
  { now, holidays }: HowItComes,
): { readonly on: PlainDate; readonly get: "pickup" | "shipping" } | null {
  const { shop } = c;
  const get = wayOf(c, wish);
  if (!get) return null;
  if (get === "pickup")
    return { on: localTime(roast?.pickupFrom ?? opensNext(shop, now), shop.timeZone).day, get };
  const box = boxPrice(shop, boxOf([{ grams: mainSize(c)?.grams ?? 340, quantity: 1 }]).grams);
  if (!box) return null;
  const today = localTime(now, shop.timeZone).day;
  const leavesOn = leaves(shop, roast?.boxesLeaveAt ?? null, today, { mailHolidays: holidays });
  return { on: arrival(leavesOn, { min: box.daysMin, max: box.daysMax }, holidays).until, get };
}

export interface AtHome {
  readonly had: readonly HadCoffee[];
  /** Their answer to "How long does a bag last you?". */
  readonly answer: number | null;
  readonly brewed: ReadonlyMap<PlainDate, number>;
  readonly onItsWay: boolean;
}

/** Null: there is enough, something is on its way, or nothing we could name comes in time. */
export function runsOut(
  o: AtHome & {
    readonly menu: readonly InList[];
    readonly today: PlainDate;
    readonly how: HowItComes;
    /** Also while there is enough: the last roast that still comes in time (App 2.6). */
    readonly early?: boolean;
  },
  shelf: ShelfNow = shelfNow({ bags: o.had, answer: o.answer, brewed: o.brewed, today: o.today }),
): RunsOut | null {
  const { allGoneOn } = shelf;
  const last = o.had.find((h) => allGoneOn !== null && shelf.bags.get(h.id)?.runsOutOn === allGoneOn);
  if (!last || !allGoneOn || o.onItsWay) return null;
  const known = [last, ...o.had.filter((h) => h.again !== false && h !== last)].filter(
    (h) => h.again !== false && h.coffeeId !== null,
  );
  const coffees = [...new Map(known.map((h) => [h.coffeeId, h])).values()].flatMap((h) => {
    const next = o.menu.find((c) => c.id === h.coffeeId);
    return next ? [{ next, wish: h.get, same: next.id === last.coffeeId }] : [];
  });
  const found = { last, on: allGoneOn };
  const now = coffees.flatMap(({ next, wish, same }) => {
    const ready = readyOf(next) !== null;
    const roast = ready ? null : nextRoastOf(next);
    const comes = ready || roast ? dayItComes(next, roast, wish, o.how) : null;
    const isInTime =
      comes && sayItRunsOut({ today: o.today, allGoneOn, onItsWay: false, nextArrival: comes.on });
    return comes && isInTime
      ? [{ ...found, next, same, roast, comesOn: comes.on, get: comes.get, hurry: true }]
      : [];
  });
  // The same again if it comes in time. Otherwise whatever is there first.
  const pick = now.find((x) => x.same) ?? now.sort((a, b) => (a.comesOn < b.comesOn ? -1 : 1))[0];
  if (pick || !o.early) return pick ?? null;

  const later = coffees.flatMap(({ next, wish, same }) =>
    next.shop.takesOrders && next.saleState === "on_sale"
      ? next.roasts
          .filter((r) => r.room === null || r.room > 0)
          .flatMap((roast) => {
            const comes = dayItComes(next, roast, wish, o.how);
            return comes && comes.on <= allGoneOn
              ? [{ ...found, next, same, roast, comesOn: comes.on, get: comes.get, hurry: false }]
              : [];
          })
      : [],
  );
  const lastOf = (all: readonly RunsOut[]) =>
    [...all].sort((a, b) => (a.comesOn < b.comesOn ? 1 : -1))[0] ?? null;
  return lastOf(later.filter((x) => x.same)) ?? lastOf(later);
}
