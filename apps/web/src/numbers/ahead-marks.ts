import * as w from "@eightblocks/words";

// Where the marks of the strip of ten weeks stand (Web 16.1).

/** How wide the ten weeks are at least. Two marks that would touch at this width stand in two rows. */
const NARROW = 610;
/** A row of marks, in pixels. */
export const MARK_ROW = 34;

export interface Mark {
  readonly key: string;
  readonly on: string;
  readonly text: string;
  readonly to: string;
}
export interface Placed extends Mark {
  /** From 0 to 1. */
  readonly at: number;
  readonly row: number;
  /** Near the end the words stand before the dot. */
  readonly before: boolean;
}
const daysFrom = (from: string, on: string) => (Date.parse(on) - Date.parse(from)) / 86_400_000;

/** Puts every mark into the first row in which it touches nothing. */
export function placed(marks: readonly Mark[], from: string, days: number): readonly Placed[] {
  const rows: { left: number; right: number }[][] = [];
  return marks.map((m) => {
    const at = Math.min(1, Math.max(0, daysFrom(from, m.on) / days));
    const wide = 30 + (w.monthDay(m.on).length + 1 + m.text.length) * 7;
    const x = at * NARROW;
    const before = x + wide > NARROW + 10;
    const [left, right] = before ? [x - wide, x + 10] : [x - 6, x + wide];
    let row = rows.findIndex((taken) => taken.every((t) => right < t.left || left > t.right));
    if (row < 0) row = rows.push([]) - 1;
    rows[row]?.push({ left, right });
    return { ...m, at, row, before };
  });
}
