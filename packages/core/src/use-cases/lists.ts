import { type InAList, inOrder } from "../catalog/in-order";
import { atLocal, localTime } from "../shared/local-time";
import { addDays, type PlainDate } from "../shared/plain-date";
import { type InList, type MenuCoffee, type MenuShop, nextRoastOf } from "./menu";
import { ASIDE_MINUTES } from "./price-bag";

// The lists of the shop pages: what is ready, what is roasted this week, who roasts next.

/** "This week" is today and the six days after it, so a weekday never stands there twice. */
export const lastDayOfWeek = (today: PlainDate): PlainDate => addDays(today, 6);

/** Ready bags, the freshest first. */
export const readyNow = (coffees: readonly InList[]): InList[] =>
  inOrder(coffees.filter((c) => c.readyRoastedOn !== null));

/** What goes into a roast this week. A coffee that is ready too stands here with its next roast. */
export const roastedThisWeek = (coffees: readonly InList[], today: PlainDate): InList[] =>
  inOrder(
    coffees
      .filter((c) => c.nextRoastOn !== null && c.nextRoastOn <= lastDayOfWeek(today))
      .map((c) => ({ ...c, readyRoastedOn: null })),
  );

export interface NextRoast<C extends MenuCoffee = InList> {
  readonly shop: MenuShop;
  readonly on: PlainDate;
  readonly orderBy: Date;
  readonly coffees: readonly C[];
  readonly miles: number | null;
}

/** One line for each roaster with its next roast and what is in it, never two (docs/WORDS.md, part 10). */
export function nextRoasts(coffees: readonly InList[]): NextRoast[] {
  const byShop = new Map<string, InList[]>();
  for (const c of coffees) byShop.set(c.shop.id, [...(byShop.get(c.shop.id) ?? []), c]);
  const lines = [...byShop.values()].flatMap((menu): NextRoast[] => {
    const first = menu
      .flatMap((c) => nextRoastOf(c) ?? [])
      .sort((a, b) => a.orderBy.getTime() - b.orderBy.getTime())[0];
    const one = menu[0];
    if (!first || !one) return [];
    return [
      {
        shop: one.shop,
        on: first.roastOn,
        orderBy: first.orderBy,
        miles: one.miles,
        coffees: menu
          .filter((c) => nextRoastOf(c)?.id === first.id)
          .sort((a: InAList, b: InAList) => a.place - b.place),
      },
    ];
  });
  return lines.sort(byTime);
}
/** A shop that stands behind the others does so in every list (Web 13.3). */
const behindLast = (a: NextRoast, b: NextRoast): number =>
  Number(a.shop.stands !== "with_others") - Number(b.shop.stands !== "with_others");
const byTime = (a: NextRoast, b: NextRoast): number =>
  behindLast(a, b) || a.orderBy.getTime() - b.orderBy.getTime();

/** The closest lines, then again in the order of time. Without a place the next ones in the city. */
export const closestRoasts = (lines: readonly NextRoast[], count: number): NextRoast[] =>
  [...lines]
    .sort((a, b) => behindLast(a, b) || (a.miles ?? 0) - (b.miles ?? 0))
    .slice(0, count)
    .sort(byTime);

/** The hours of today in which somebody can still get a ready bag. */
export interface DoorToday {
  readonly from: Date;
  readonly until: Date;
  /** It opens for them only after a break. "Today until 6:00 pm" alone would send them there at noon. */
  readonly afterBreak: boolean;
}
/** null: not today any more, or the door stays closed. */
export function openToday(shop: MenuShop, now: Date): DoorToday | null {
  const { day, minutes } = localTime(now, shop.timeZone);
  if (shop.daysOff.includes(day)) return null;
  const weekdayOf = new Date(`${day}T00:00:00Z`).getUTCDay();
  const windows = shop.hours.filter((h) => h.weekday === weekdayOf).sort((a, b) => a.opens - b.opens);
  const left = windows.find((h) => h.closes - ASIDE_MINUTES >= minutes);
  return left
    ? {
        from: atLocal(day, left.opens, shop.timeZone),
        until: atLocal(day, left.closes, shop.timeZone),
        afterBreak: left !== windows[0] && minutes < left.opens,
      }
    : null;
}
