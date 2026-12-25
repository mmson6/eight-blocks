import * as w from "@hereabouts/words";
import type { Mail } from "./render";

// To the team of a shop: their page, their team, their money.

/** 5.29. To all owners. `again`: three days later, when the pause has no last day. */
export function ordersPaused(d: {
  readonly shop: string;
  readonly at: string;
  readonly until: string | null;
  readonly timeZone: string;
  readonly today: string;
  readonly open: number;
  readonly again: boolean;
  readonly url: string;
}): Mail {
  const when =
    w.dayAt(d.at, d.timeZone) === d.today
      ? `today at ${w.time(d.at, d.timeZone)}`
      : `on ${w.dayAndTime(d.at, d.timeZone, d.today)}`;
  const waiting =
    d.open === 0
      ? "Nothing is left to roast."
      : `The ${w.count(d.open, "order")} you already have still ${d.open === 1 ? "needs" : "need"} roasting.`;
  return {
    subject: d.again ? "Your orders are still paused" : "New orders are paused",
    blocks: [
      { title: d.again ? "Still paused?" : "New orders are paused." },
      {
        text: `You paused ${d.shop} ${when}. ${waiting} ${
          d.until
            ? `We turn orders on again on ${w.day(d.until, d.today)} at 8:00 am.`
            : d.again
              ? "If that is how you want it, you do not have to do anything. We do not ask again."
              : "Turn it back on whenever you like."
        }`,
      },
      { button: "Open my page", to: d.url },
    ],
  };
}

/** 5.69. The morning after a night in which something was new in their own store. */
export function storeChanged(d: {
  readonly prices: readonly string[];
  readonly soldOut: readonly string[];
  readonly back: readonly string[];
  readonly gone: readonly string[];
  readonly fresh: number;
  readonly url: string;
}): Mail {
  const all = d.prices.length + d.soldOut.length + d.back.length + d.gone.length + d.fresh;
  const seen = [
    d.prices.length > 0
      ? `${d.prices.length === 1 ? "a new price" : "new prices"} for ${w.list(d.prices)}`
      : "",
    d.soldOut.length > 0 ? `${w.list(d.soldOut)} sold out` : "",
    d.back.length > 0 ? `${w.list(d.back)} back on sale` : "",
    d.gone.length > 0 ? `${w.list(d.gone)} taken away` : "",
    d.fresh > 0 ? w.count(d.fresh, "new coffee").replace(/^1 /, "one ") : "",
  ].filter(Boolean);
  return {
    subject: `${w.count(all, "change")} in your own store`,
    blocks: [
      { title: all === 1 ? "Take it over?" : "Take them over?" },
      { text: `Last night we saw ${w.list(seen)} in your own store. Nothing changed here yet.` },
      { button: all === 1 ? "Look at it" : `Look at the ${all} changes`, to: d.url },
    ],
  };
}
