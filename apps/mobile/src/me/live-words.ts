import type { OrderNow } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Live } from "./live";

interface LiveWords {
  readonly title: string;
  readonly sub: string;
  /** How far it is, as the ring shows it. */
  readonly part: number;
}
/** One line above the tabs, so it is short enough that the day at its end is never cut. */
const coffeeOf = (o: Live): string => (o.more > 0 ? `${o.more + 1} coffees` : w.shortCoffee(o.coffee));
const isOf = (o: Live): string => `${coffeeOf(o)} ${o.more > 0 ? "are" : "is"}`;
const arrives = (o: Live): string => (o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "");
const comes = (o: Live): string =>
  o.get === "shipping"
    ? arrives(o)
    : o.pickupFrom
      ? `Pick up from ${w.dayAndTime(o.pickupFrom, o.timeZone)}`
      : "";
/** Bags from two roasts can be in one order. Its day is that of the later one, so "by" is right for each of them. */
const notRoasted = (_: unknown, o: Live): LiveWords => ({
  title: o.roastOn
    ? `${coffeeOf(o)} ${o.more > 0 ? "roast by" : "roasts"} ${w.nearDay(o.roastOn, o.today)}`
    : `${isOf(o)} ordered`,
  sub: comes(o),
  part: 0.25,
});
const roasted = (_: unknown, o: Live): LiveWords => ({
  title: `${isOf(o)} roasted`,
  sub: comes(o),
  part: 0.6,
});

const LIVE: w.Says<OrderNow, [Live], LiveWords> = {
  do_not_drink: (_, o) => ({
    title: `Do not drink your ${coffeeOf(o)}`,
    sub: "It is on its way. Open this first",
    part: 0.8,
  }),
  // Whoever says nothing takes what was planned.
  asks: (now, o) =>
    now.mayWait
      ? w.say(LIVE, now.meanwhile, o)
      : { title: "Please choose", sub: `About your ${coffeeOf(o)}`, part: 0.3 },
  not_ready: (_, o) => ({
    title:
      o.get === "pickup"
        ? `${isOf(o)} not ready yet`
        : `${coffeeOf(o)} ${o.more > 0 ? "have" : "has"} not left yet`,
    sub: `We asked ${w.shortShop(o.shop)}`,
    part: 0.5,
  }),
  new_time: (now, o) => w.say(LIVE, now.place, o),
  waits_for_address: notRoasted,
  from_the_shelf: roasted,
  in_a_roast: notRoasted,
  roasted,
  came_back: roasted,
  ready: (_, o) => ({
    title: `${isOf(o)} ready`,
    sub: `${w.shortShop(o.shop)}${o.holdUntil ? `, until ${w.day(o.holdUntil)}` : ""}`,
    part: 1,
  }),
  stays_in_shop: (_, o) => ({
    title: `${coffeeOf(o)} ${o.more > 0 ? "stay" : "stays"} in the shop`,
    sub: "We look at its roast first",
    part: 0.3,
  }),
  on_its_way: (now, o) => ({
    title: `${coffeeOf(o)} ${o.more > 0 ? "are on their way" : "is on its way"}`,
    sub: o.expectedOn ? `Arrives ${w.day(now.due ?? o.today, o.today)}` : arrives(o),
    part: 0.8,
  }),
  late_in_the_mail: (now, o) => ({
    title: `${isOf(o)} late`,
    sub: now.now
      ? `USPS brings it ${now.now === o.today ? "today" : `on ${w.onDay(now.now, o.today)}`}`
      : `It was to come by ${w.day(now.was, o.today)}`,
    part: 0.8,
  }),
  goes_back: (_, o) => ({ title: `${isOf(o)} going back`, sub: `To ${w.shortShop(o.shop)}`, part: 0.5 }),
  ...w.whenOver((_: unknown, o: Live) => ({ title: coffeeOf(o), sub: w.shortShop(o.shop), part: 1 })),
};
/** The two lines of the order above the tabs. */
export const liveWords = (o: Live): LiveWords => w.say(LIVE, o.state, o);
