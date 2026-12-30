// Weeks put together, for the pages about sales and about the bank. Plain sums over one answer of our server.

type Place = "eightblocks" | "website" | "counter" | "wholesale";
interface SalesRow {
  readonly from: string;
  readonly until: string;
  readonly cents: number;
  /** false: somebody still has to type a number of this week. */
  readonly complete: boolean;
  readonly places: readonly { readonly place: Place; readonly cents: number }[];
}
export const SPANS = [
  { key: "week", name: "Week" },
  { key: "month", name: "Month" },
  { key: "year", name: "Year" },
] as const;
export type Span = (typeof SPANS)[number]["key"];

export interface Part {
  readonly from: string;
  readonly until: string;
  readonly cents: number;
  /** false: it was at least so much. */
  readonly isComplete: boolean;
  readonly places: readonly { readonly place: Place; readonly cents: number }[];
}
/** Weeks put together: one of them, those that begin in one month, or all that we know. The newest part stands first. */
export function partsOf(rows: readonly SalesRow[], span: Span): readonly Part[] {
  const groups = new Map<string, SalesRow[]>();
  for (const row of rows) {
    const key = span === "week" ? row.from : span === "month" ? row.from.slice(0, 7) : row.from.slice(0, 4);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  return [...groups.values()].reverse().map((some) => {
    const places = new Map<Place, number>();
    for (const p of some.flatMap((r) => r.places)) places.set(p.place, (places.get(p.place) ?? 0) + p.cents);
    return {
      from: some[0]?.from ?? "",
      until: some.at(-1)?.until ?? "",
      cents: some.reduce((n, r) => n + r.cents, 0),
      isComplete: some.every((r) => r.complete),
      places: [...places]
        .map(([place, cents]) => ({ place, cents }))
        .filter((x) => x.cents > 0)
        .sort((a, b) => b.cents - a.cents),
    };
  });
}

/** The lowest day of each week: a bill in the middle of it counts, too. */
export function weeksOf(days: readonly { readonly on: string; readonly balance: number }[]) {
  const weeks: { on: string; balance: number }[] = [];
  days.forEach((d, i) => {
    const at = Math.floor(i / 7);
    const now = weeks[at];
    if (!now || d.balance < now.balance) weeks[at] = { on: d.on, balance: d.balance };
  });
  return weeks;
}
