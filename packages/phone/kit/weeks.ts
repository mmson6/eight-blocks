const NAME = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

export interface Weeks {
  /** "April 2027" */
  readonly name: string;
  /** From Sunday on. Null: this place belongs to the month before or after. */
  readonly weeks: readonly (readonly (string | null)[])[];
}

/** A month as weeks: this one, or one so many ahead. */
export function weeksOf(today: string, ahead: number): Weeks {
  const now = new Date(`${today}T00:00:00Z`);
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + ahead, 1));
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const days: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let n = 1; n <= count; n++)
    days.push(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), n)).toISOString().slice(0, 10));
  while (days.length % 7 !== 0) days.push(null);
  return {
    name: NAME.format(first),
    weeks: Array.from({ length: days.length / 7 }, (_, i) => days.slice(i * 7, i * 7 + 7)),
  };
}
