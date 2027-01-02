import type { OpenWindow } from "@eightblocks/contracts";

/** One day as somebody sets it: open or not, from when to when, and closed for a while in between. */
export interface DayHours {
  readonly isOpen: boolean;
  readonly opens: number;
  readonly closes: number;
  readonly pause: readonly [from: number, until: number] | null;
}

const EIGHT = 8 * 60;
const THREE = 15 * 60;

/** What it is now. A closed day begins with the hours of another one. */
export function startOf(all: readonly OpenWindow[], day: number): DayHours {
  const theirs = all.filter((h) => h.weekday === day).sort((a, b) => a.opens - b.opens);
  const [one, two] = theirs;
  const usual = one ?? all[0];
  return {
    isOpen: one !== undefined,
    opens: usual?.opens ?? EIGHT,
    closes: (two ?? one ?? all[0])?.closes ?? THREE,
    pause: one && two ? [one.closes, two.opens] : null,
  };
}

/** All hours of the week, with these days changed. */
export function hoursFrom(all: readonly OpenWindow[], days: readonly number[], h: DayHours): OpenWindow[] {
  const others = all.filter((x) => !days.includes(x.weekday));
  if (!h.isOpen) return [...others];
  return [
    ...others,
    ...days.flatMap((weekday) =>
      h.pause
        ? [
            { weekday, opens: h.opens, closes: h.pause[0] },
            { weekday, opens: h.pause[1], closes: h.closes },
          ]
        : [{ weekday, opens: h.opens, closes: h.closes }],
    ),
  ];
}
