// "Besides the news about their own orders a customer gets at most one message a day. If two are due, the one with the
// nearer date goes first. The other waits a day, and is dropped if its date has passed" (docs/JOBS_AND_MESSAGES.md).

/** What somebody could hear this morning. */
export interface News {
  readonly email: string;
  readonly kind: "roasts" | "shop_words" | "coffees" | "opened" | "again" | "all_right";
  /** After this moment nobody can do anything with it. null: it can wait. */
  readonly until: Date | null;
}

/** Of two without a date, or with the same: what they asked for before what we ask of them. */
const ORDER: Readonly<Record<News["kind"], number>> = {
  roasts: 0,
  // What a shop wrote itself, before what we say by ourselves about the same coffee.
  shop_words: 1,
  coffees: 2,
  opened: 3,
  all_right: 4,
  again: 5,
};

const first = (a: News, b: News): number =>
  (a.until?.getTime() ?? Number.POSITIVE_INFINITY) - (b.until?.getTime() ?? Number.POSITIVE_INFINITY) ||
  ORDER[a.kind] - ORDER[b.kind];

/** One for each address. Everything else is looked at again tomorrow. */
export function oneADay<N extends News>(all: readonly N[], now: Date): N[] {
  const chosen = new Map<string, N>();
  for (const n of all) {
    if (n.until !== null && n.until <= now) continue;
    const who = n.email.toLowerCase();
    const other = chosen.get(who);
    if (!other || first(n, other) < 0) chosen.set(who, n);
  }
  return [...chosen.values()];
}
