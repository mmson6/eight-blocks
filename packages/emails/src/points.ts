import * as w from "@eightblocks/words";
import type { Mail } from "./render";

// Points (version 1.1): when they are about to end, and when they will be worth something else.

/** 5.52. Thirty days before. */
export function pointsEnd(d: {
  readonly points: number;
  readonly worthCents: number;
  readonly until: string;
  readonly coffeeUrl: string;
}): Mail {
  const on = w.monthDay(d.until);
  const all = w.count(d.points, "point");
  return {
    subject: `${all} ${d.points === 1 ? "runs" : "run"} out on ${on}`,
    blocks: [
      { title: `Your ${all} ${d.points === 1 ? "runs" : "run"} out on ${on}.` },
      { text: `They are worth ${w.usd(d.worthCents)}. Any order before then keeps them for another year.` },
      { button: "See coffee near you", to: d.coffeeUrl },
    ],
    why: "You have points with us.",
  };
}

/** Thirty days before points are worth less, or end sooner. To everybody who has some. */
export function pointsChange(d: {
  readonly points: number;
  readonly startsOn: string;
  readonly worth: { readonly nowCents: number; readonly thenCents: number };
  readonly forADollar: { readonly now: number; readonly later: number };
  readonly months: { readonly now: number; readonly later: number };
  readonly pointsUrl: string;
}): Mail {
  const on = w.monthDay(d.startsOn);
  const facts: [string, string][] = [
    ...(d.forADollar.now === d.forADollar.later
      ? []
      : ([
          ["Worth $1 now", w.count(d.forADollar.now, "point")],
          [`Worth $1 from ${on}`, w.count(d.forADollar.later, "point")],
          [
            `Your ${w.count(d.points, "point")}`,
            `${w.usd(d.worth.nowCents)}, then ${w.usd(d.worth.thenCents)}`,
          ],
        ] as [string, string][])),
    ...(d.months.now === d.months.later
      ? []
      : ([
          ["They end after", `${w.count(d.months.now, "month")} without an order`],
          [`From ${on}`, `${w.count(d.months.later, "month")} without an order`],
        ] as [string, string][])),
  ];
  return {
    subject: `Points change on ${on}`,
    blocks: [
      { title: `Points change on ${on}.` },
      { facts },
      { text: "Until then everything is as it was. Use them before, or keep them." },
      { button: "See my points", to: d.pointsUrl },
    ],
    why: "You have points with us.",
  };
}

/** We took it back before its first day. */
export const pointsStay = (d: { readonly startsOn: string; readonly pointsUrl: string }): Mail => ({
  subject: "Your points stay as they are",
  blocks: [
    { title: "Nothing changes." },
    {
      text: `We wrote to you about new rules for points from ${w.monthDay(d.startsOn)}. We took them back, so your points are worth what they were.`,
    },
    { button: "See my points", to: d.pointsUrl, quiet: true },
  ],
  why: "You have points with us.",
});
