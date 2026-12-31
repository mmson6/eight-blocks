import * as w from "@eightblocks/words";
import type { Live } from "./live";

/** How far it is, as the ring shows it, and the two lines beside it. */
export function liveWords(o: Live): { readonly title: string; readonly sub: string; readonly part: number } {
  const isMany = o.more > 0;
  // One line above the tabs, so it is short enough that the day at its end is never cut.
  const coffee = isMany ? `${o.more + 1} coffees` : w.shortCoffee(o.coffee);
  const [is, has] = isMany ? ["are", "have"] : ["is", "has"];
  const arrives = o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "";
  const pickup = o.pickupFrom ? `Pick up from ${w.dayAndTime(o.pickupFrom, o.timeZone)}` : "";
  const how = o.get === "pickup" ? pickup : arrives;
  switch (o.state) {
    case "asks":
      return { title: "Please choose", sub: `About your ${coffee}`, part: 0.3 };
    case "late":
      return {
        title: `${coffee} ${o.get === "pickup" ? `${is} not ready yet` : `${has} not left yet`}`,
        sub: `We asked ${w.shortShop(o.shop)}`,
        part: 0.5,
      };
    case "ready":
      return {
        title: `${coffee} ${is} ready`,
        sub: `${w.shortShop(o.shop)}${o.holdUntil ? `, until ${w.day(o.holdUntil)}` : ""}`,
        part: 1,
      };
    case "on_the_way": {
      const late = w.lateBox(o);
      if (w.comesBack(o))
        return { title: `${coffee} ${is} going back`, sub: `To ${w.shortShop(o.shop)}`, part: 0.5 };
      if (late)
        return {
          title: `${coffee} ${is} late`,
          sub: late.now
            ? `USPS brings it ${late.now === o.today ? "today" : `on ${w.onDay(late.now, o.today)}`}`
            : `It was to come by ${w.day(late.was, o.today)}`,
          part: 0.8,
        };
      return {
        title: `${coffee} ${isMany ? "are on their way" : "is on its way"}`,
        sub: o.box?.expectedOn ? `Arrives ${w.day(w.comesOn(o) ?? o.today, o.today)}` : arrives,
        part: 0.8,
      };
    }
    case "roasted":
      return { title: `${coffee} ${is} roasted`, sub: how, part: 0.6 };
    default:
      return {
        // Bags from two roasts can be in one order. Its day is that of the later one, so "by" is right for each of them.
        title: o.roastOn
          ? `${coffee} ${isMany ? "roast by" : "roasts"} ${w.nearDay(o.roastOn, o.today)}`
          : `${coffee} ${is} ordered`,
        sub: how,
        part: 0.25,
      };
  }
}
