import { type Cents, cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";

// Who comes back (Web 15.7). A person is known by the shop's own card or link, by the email in its store, or by an
// account here. Whoever pays at the counter without a name is not in here.

/** Where somebody bought for the first time. "card": at the counter, or here through the shop's own code. */
export type FoundBy = "card" | "website" | "eightblocks";

export interface Purchase {
  readonly person: string;
  readonly on: PlainDate;
  readonly by: FoundBy;
  readonly cents: Cents;
  readonly bags: readonly {
    readonly coffeeId: string | null;
    readonly grams: number | null;
    readonly quantity: number;
  }[];
}
export interface PersonOfShop {
  readonly id: string;
  readonly name: string | null;
  /** They allowed the shop to write. */
  readonly mayWrite: boolean;
  readonly follows: boolean;
}

/** Weeks after the first bag at which the curve is drawn. */
export const COMES_BACK_WEEKS = [2, 4, 6, 8, 10, 12, 16, 20, 26] as const;
/** Fewer people than this say nothing. */
export const ENOUGH_PEOPLE = 30;
const BACK_WITHIN_WEEKS = 8;
/** Whoever has bought on so many days is a regular. */
export const REGULAR_FROM = 5;
/** "Not seen in 45 days" (Web 13.1): two bags of the usual size have run out since. */
export const AWAY_DAYS = 45;
/** So many days somebody stands on the list of the quiet ones. After that they have left, and a message is late. (proposed) */
const ON_THE_LIST_DAYS = 60;

export interface Curve {
  readonly by: FoundBy;
  readonly people: number;
  /** Parts of a hundred, one for each of `COMES_BACK_WEEKS`. Null: too few people are that far. */
  readonly points: readonly (number | null)[];
}
export type KeepsBy = "two_coffees" | "big_bag_first" | "follows" | "one_coffee";
export interface Quiet {
  readonly person: string;
  readonly name: string | null;
  readonly mayWrite: boolean;
  /** Usual days between two purchases. */
  readonly everyDays: number;
  readonly lastOn: PlainDate;
  readonly usual: {
    readonly coffeeId: string | null;
    readonly grams: number | null;
    readonly quantity: number;
  };
  readonly bags: number;
  /** In a usual month. */
  readonly bagsAMonth: number;
}
export interface People {
  readonly known: number;
  readonly inYear: number;
  readonly inEightWeeks: number;
  readonly newInEightWeeks: number;
  readonly newFromEightBlocks: number;
  /** What one of them spent in twelve months, on average. */
  readonly spentInYear: Cents | null;
  readonly curves: readonly Curve[];
  readonly quiet: readonly Quiet[];
  readonly keeps: readonly { readonly by: KeepsBy; readonly share: number; readonly people: number }[];
}

const median = (list: readonly number[]): number => {
  const sorted = [...list].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

export function whoComesBack(
  purchases: readonly Purchase[],
  persons: ReadonlyMap<string, PersonOfShop>,
  today: PlainDate,
): People {
  const by = new Map<string, Purchase[]>();
  for (const p of [...purchases].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0))) {
    const list = by.get(p.person);
    if (list) list.push(p);
    else by.set(p.person, [p]);
  }
  const histories = [...by.values()].map((list) => {
    const first = list[0] as Purchase;
    const again = list.find((p) => p.on > first.on) ?? null;
    return {
      list,
      first,
      last: list.at(-1) as Purchase,
      /** Days until they bought again. */
      after: again ? daysBetween(first.on, again.on) : null,
      since: daysBetween(first.on, today),
    };
  });
  type History = (typeof histories)[number];
  const since = (days: number) => addDays(today, -days);
  const boughtSince = (day: PlainDate) => histories.filter((h) => h.last.on > day);

  /** Of those whose first bag is long enough ago, how many had bought again by then. */
  const backBy = (some: readonly History[], weeks: number): { share: number; people: number } => {
    const old = some.filter((h) => h.since >= weeks * 7);
    const back = old.filter((h) => h.after !== null && h.after <= weeks * 7).length;
    return { share: old.length === 0 ? 0 : back / old.length, people: old.length };
  };

  const curves = (["card", "website", "eightblocks"] as const).flatMap((group): Curve[] => {
    const some = histories.filter((h) => h.first.by === group);
    if (some.length < ENOUGH_PEOPLE) return [];
    return [
      {
        by: group,
        people: some.length,
        points: COMES_BACK_WEEKS.map((w) => {
          const { share, people } = backBy(some, w);
          return people < ENOUGH_PEOPLE ? null : Math.round(share * 100);
        }),
      },
    ];
  });

  const coffeesWithin = (h: History, days: number) =>
    new Set(
      h.list
        .filter((p) => daysBetween(h.first.on, p.on) <= days)
        .flatMap((p) => p.bags.flatMap((b) => (b.coffeeId ? [b.coffeeId] : []))),
    ).size;
  const groups: Readonly<Record<KeepsBy, (h: History) => boolean>> = {
    two_coffees: (h) => coffeesWithin(h, 30) >= 2,
    big_bag_first: (h) => h.first.bags.some((b) => (b.grams ?? 0) >= 800),
    follows: (h) => persons.get(h.first.person)?.follows ?? false,
    one_coffee: (h) => coffeesWithin(h, 30) === 1,
  };
  const keeps = (Object.keys(groups) as KeepsBy[])
    .map((k) => ({ by: k, ...backBy(histories.filter(groups[k]), BACK_WITHIN_WEEKS) }))
    .filter((k) => k.people >= ENOUGH_PEOPLE)
    .sort((a, b) => b.share - a.share);

  const quiet = histories
    .flatMap((h): Quiet[] => {
      const days = [...new Set(h.list.map((p) => p.on))];
      if (days.length < REGULAR_FROM) return [];
      const gaps = days.slice(1).map((d, i) => daysBetween(days[i] as PlainDate, d));
      const every = median(gaps);
      const silent = daysBetween(h.last.on, today);
      // Somebody who comes and goes has been away as long before. That is no news.
      if (silent <= Math.max(...gaps)) return [];
      // Twice as long as usual, and that not too long ago.
      if (every < 3 || silent < every * 2 || silent > every * 2 + ON_THE_LIST_DAYS) return [];
      const usual = new Map<string, { times: number; bag: Quiet["usual"] }>();
      for (const p of h.list) {
        for (const b of p.bags) {
          const key = `${b.coffeeId} ${b.grams} ${b.quantity}`;
          usual.set(key, { times: (usual.get(key)?.times ?? 0) + 1, bag: b });
        }
      }
      const most = [...usual.values()].sort((a, b) => b.times - a.times)[0];
      const bags = h.list.reduce((n, p) => n + p.bags.reduce((a, b) => a + b.quantity, 0), 0);
      const months = Math.max(1, daysBetween(h.first.on, h.last.on) / 30.4);
      const person = persons.get(h.first.person);
      return [
        {
          person: h.first.person,
          name: person?.name ?? null,
          mayWrite: person?.mayWrite ?? false,
          everyDays: Math.round(every),
          lastOn: h.last.on,
          usual: most?.bag ?? { coffeeId: null, grams: null, quantity: 1 },
          bags,
          bagsAMonth: bags / months,
        },
      ];
    })
    .sort((a, b) => b.bagsAMonth - a.bagsAMonth);

  const yearAgo = since(365);
  const year = boughtSince(yearAgo);
  const spent = purchases.reduce((n, p) => n + (p.on > yearAgo ? p.cents : 0), 0);
  const young = histories.filter((h) => h.first.on > since(56));
  return {
    known: histories.length,
    inYear: year.length,
    inEightWeeks: boughtSince(since(56)).length,
    newInEightWeeks: young.length,
    newFromEightBlocks: young.filter((h) => h.first.by === "eightblocks").length,
    spentInYear: year.length < ENOUGH_PEOPLE ? null : cents(Math.round(spent / year.length)),
    curves,
    quiet,
    keeps,
  };
}
