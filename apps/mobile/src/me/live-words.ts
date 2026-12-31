import * as w from "@eightblocks/words";
import type { Live } from "./live";

/** How far it is, as the ring shows it, and the two lines beside it. */
export function liveWords(o: Live): { readonly title: string; readonly sub: string; readonly part: number } {
  const coffee = `${w.shortCoffee(o.coffee)}${o.more > 0 ? ` and ${o.more} more` : ""}`;
  const arrives = o.arrives ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}` : "";
  const pickup = o.pickupFrom ? `Pick up from ${w.dayAndTime(o.pickupFrom, o.timeZone)}` : "";
  const how = o.get === "pickup" ? pickup : arrives;
  switch (o.state) {
    case "asks":
      return { title: "Please choose", sub: `About your ${coffee}`, part: 0.3 };
    case "late":
      return {
        title: `${coffee} ${o.get === "pickup" ? "is not ready yet" : "has not left yet"}`,
        sub: `We asked ${w.shortShop(o.shop)}`,
        part: 0.5,
      };
    case "ready":
      return {
        title: `${coffee} is ready`,
        sub: `${w.shortShop(o.shop)}${o.holdUntil ? `, until ${w.day(o.holdUntil)}` : ""}`,
        part: 1,
      };
    case "on_the_way":
      return { title: `${coffee} is on its way`, sub: arrives, part: 0.8 };
    case "roasted":
      return { title: `${coffee} is roasted`, sub: how, part: 0.6 };
    default:
      return {
        title: o.roastOn ? `${coffee} roasts ${w.weekdayName(o.roastOn)}` : `${coffee} is ordered`,
        sub: how,
        part: 0.25,
      };
  }
}
