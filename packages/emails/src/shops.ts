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
