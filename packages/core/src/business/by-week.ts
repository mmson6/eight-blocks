import { addDays, mondayOf, type PlainDate } from "../shared/plain-date";

/** By their Monday, so that a page with sixty weeks does not read all rows sixty times. */
export function byWeek<T extends { readonly on: PlainDate }>(
  rows: readonly T[],
): ReadonlyMap<PlainDate, readonly T[]> {
  const weeks = new Map<PlainDate, T[]>();
  for (const row of rows) {
    const monday = mondayOf(row.on);
    const list = weeks.get(monday);
    if (list) list.push(row);
    else weeks.set(monday, [row]);
  }
  return weeks;
}

/** Rows of a stretch of days. */
export function within<T extends { readonly on: PlainDate }>(
  weeks: ReadonlyMap<PlainDate, readonly T[]>,
  from: PlainDate,
  until: PlainDate,
): T[] {
  const found: T[] = [];
  for (let monday = mondayOf(from); monday <= until; monday = addDays(monday, 7)) {
    for (const row of weeks.get(monday) ?? []) if (row.on >= from && row.on <= until) found.push(row);
  }
  return found;
}

/** The same question again gives the same answer, without working it out again. */
export function remember<A extends string, T>(work: (a: A, on: PlainDate) => T): (a: A, on: PlainDate) => T {
  const known = new Map<string, T>();
  return (a, on) => {
    const key = `${a}|${on}`;
    const found = known.get(key);
    if (found !== undefined || known.has(key)) return found as T;
    const answer = work(a, on);
    known.set(key, answer);
    return answer;
  };
}
