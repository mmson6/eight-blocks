import { addDays, mondayOf, type PlainDate, plainDate, weekday } from "@eightblocks/core";

// Sixty-seven weeks of Blue Door's own sales, invented once and always the same: what went over the counter, through
// their website and to cafés. The designs show the numbers that come out of it, so a page can be laid beside its design.

export type SampleKey = "house" | "brazil" | "guji" | "marcala" | "rwanda" | "decafp";
export const KEYS: readonly SampleKey[] = ["house", "brazil", "guji", "marcala", "rwanda", "decafp"];
export type SampleSize = "oz12" | "lb2" | "lb5";
type Channel = "counter" | "web" | "whole";

export const GRAMS: Readonly<Record<SampleSize, number>> = { oz12: 340, lb2: 907, lb5: 2268 };
/** Dollars, by coffee and size. House cost a dollar less before January 12. */
export const PRICES: Readonly<Record<SampleKey, Readonly<Record<SampleSize, number>>>> = {
  house: { oz12: 18, lb2: 42, lb5: 62 },
  brazil: { oz12: 17, lb2: 40, lb5: 58 },
  guji: { oz12: 22, lb2: 52, lb5: 92 },
  marcala: { oz12: 20, lb2: 47, lb5: 74 },
  rwanda: { oz12: 23, lb2: 54, lb5: 95 },
  decafp: { oz12: 19, lb2: 45, lb5: 72 },
};
const HOUSE_BEFORE = { until: "2027-01-11", oz12: 17, lb2: 40 } as const;

export const FIRST_MONDAY = plainDate("2025-12-29");
export const WEEKS = 67;

/** How a year goes at a small roastery, week by week. */
const YEAR = [
  0.9, 0.92, 0.94, 0.94, 0.96, 0.97, 0.98, 0.99, 1, 1, 1.01, 1, 1, 1.01, 1, 0.99, 0.98, 0.98, 0.97, 0.98,
  0.96, 0.94, 0.92, 0.91, 0.9, 0.88, 0.85, 0.85, 0.86, 0.86, 0.87, 0.88, 0.88, 0.9, 0.94, 0.97, 0.99, 1.01,
  1.03, 1.04, 1.05, 1.07, 1.09, 1.12, 1.16, 1.22, 1.3, 1.38, 1.46, 1.52, 1.5, 0.94,
];
const SHARES: Readonly<Record<"counter" | "web", Readonly<Record<SampleKey, number>>>> = {
  counter: { house: 0.27, brazil: 0.2, guji: 0.19, marcala: 0.13, rwanda: 0.11, decafp: 0.1 },
  web: { house: 0.19, brazil: 0.14, guji: 0.25, marcala: 0.13, rwanda: 0.17, decafp: 0.12 },
};
/** Which part of a week's sales falls on Monday, Tuesday … Sunday. */
const DAYS: Readonly<Record<Channel, readonly number[]>> = {
  counter: [0, 0, 0.12, 0.14, 0.18, 0.31, 0.25],
  web: [0.17, 0.16, 0.14, 0.14, 0.11, 0.12, 0.16],
  whole: [0, 0.55, 0, 0.45, 0, 0, 0],
};
/** Bags in each hour from 8 am, by weekday (0 is Sunday). */
const HOURS: Readonly<Record<number, readonly number[]>> = {
  3: [2, 2, 1, 1, 1, 1, 1],
  4: [2, 2, 2, 1, 2, 1, 1],
  5: [2, 3, 2, 2, 2, 2, 1],
  6: [2, 5, 6, 5, 3, 2, 1],
  0: [1, 4, 5, 3, 2, 2, 1],
};

export interface SampleLine {
  readonly key: SampleKey;
  readonly size: SampleSize;
  readonly quantity: number;
  readonly cents: number;
}
export interface SampleOrder {
  readonly place: "counter" | "website" | "wholesale";
  readonly number: string;
  readonly on: PlainDate;
  /** Minutes after midnight, on the clock of the shop. */
  readonly at: number;
  readonly lines: readonly SampleLine[];
  /** Index of a customer with a name, or null. */
  readonly person: number | null;
  readonly mailed: boolean;
  readonly freePostage: boolean;
}
export interface SamplePerson {
  readonly name: string;
  readonly email: string;
  readonly mayWrite: boolean;
}

/** Always the same numbers for the same seed. */
function dice(seed: number) {
  let state = seed >>> 0;
  return (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Units by channel, coffee and size. This part has to stay as it is: the designs were made from it. */
function units() {
  // The designs multiplied without `Math.imul`, so this one does it the same way.
  let seed = 20270415;
  const roll = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const noise = (a: number): number => 1 + ((roll() + roll() + roll() - 1.5) / 1.5) * a;
  const spread = (total: number, mix: Readonly<Record<SampleKey, number>>): Record<SampleKey, number> => {
    const raw = KEYS.map((k) => mix[k] * noise(0.16));
    const sum = raw.reduce((a, b) => a + b, 0);
    const exact = raw.map((x) => (x / sum) * total);
    const whole = exact.map(Math.floor);
    const rest = total - whole.reduce((a, b) => a + b, 0);
    const order = KEYS.map((_, i) => i).sort(
      (a, b) => (exact[b] ?? 0) - (whole[b] ?? 0) - ((exact[a] ?? 0) - (whole[a] ?? 0)),
    );
    for (const i of order.slice(0, rest)) whole[i] = (whole[i] ?? 0) + 1;
    return Object.fromEntries(KEYS.map((k, i) => [k, whole[i] ?? 0])) as Record<SampleKey, number>;
  };
  return Array.from({ length: WEEKS }, (_, i) => {
    const monday = addDays(FIRST_MONDAY, 7 * i);
    const season = YEAR[i % 52] ?? 1;
    const grow = 0.9 + (0.17 * i) / 66;
    const sold: Record<Channel, Map<string, number>> = {
      counter: new Map(),
      web: new Map(),
      whole: new Map(),
    };
    const put = (channel: Channel, key: SampleKey, size: SampleSize, bags: number) => {
      const name = `${key} ${size}`;
      if (bags > 0) sold[channel].set(name, (sold[channel].get(name) ?? 0) + bags);
    };
    for (const [channel, base, two] of [
      ["counter", 62, 0.11],
      ["web", 38, 0.17],
    ] as const) {
      const bags = Math.round(base * season * grow * noise(0.07));
      const mix = spread(bags, SHARES[channel]);
      for (const key of KEYS) {
        let big = 0;
        for (let j = 0; j < mix[key]; j++) if (roll() < two) big++;
        put(channel, key, "lb2", big);
        put(channel, key, "oz12", mix[key] - big);
      }
    }
    // Two cafés and an office. Oak Table came in September.
    put("whole", "house", "lb5", 5 + (roll() < 0.35 ? 1 : 0));
    put("whole", "brazil", "lb5", 2);
    if (monday >= "2026-09-14") {
      put("whole", "brazil", "lb5", 2 + (roll() < 0.3 ? 1 : 0));
      put("whole", "house", "lb5", 1);
    }
    if (i % 2 === 0) {
      put("whole", "house", "lb5", 1);
      put("whole", "marcala", "lb5", 1);
    } else put("whole", "guji", "lb5", 1);
    return { monday, sold };
  });
}

const priceOn = (key: SampleKey, size: SampleSize, monday: PlainDate): number => {
  const old = key === "house" && monday <= HOUSE_BEFORE.until && size !== "lb5" ? HOUSE_BEFORE[size] : null;
  return (old ?? PRICES[key][size]) * 100;
};

/** So many things over so many places, by their weights, without losing one. */
function share(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((w) => (w / sum) * total);
  const whole = exact.map(Math.floor);
  const rest = total - whole.reduce((a, b) => a + b, 0);
  const order = weights
    .map((_, i) => i)
    .sort((a, b) => (exact[b] ?? 0) - (whole[b] ?? 0) - ((exact[a] ?? 0) - (whole[a] ?? 0)));
  for (const i of order.slice(0, rest)) whole[i] = (whole[i] ?? 0) + 1;
  return whole;
}

const FIRST =
  "Alma Ben Cleo Dev Edie Finn Gia Hugo Iris Jack Kit Lena Milo Noor Otis Pia Quinn Rosa Sid Tess Uma Vera Wes Xena Yuri Zoe".split(
    " ",
  );
const LAST =
  "Adler Brook Castro Dunn Ellis Fox Grant Hale Ito Jones Klein Lopez Moss Nash Owens Park Quill Reed Stone Tran Usher Vance Webb York Zamora".split(
    " ",
  );

/** The six of the design who used to come like clockwork. `last`: their last bag. */
const QUIET = [
  { name: "Nora Bell", weeks: 2, last: "2027-03-02", key: "guji", size: "oz12", quantity: 2, times: 15 },
  { name: "Felix Reyes", weeks: 3, last: "2027-02-21", key: "rwanda", size: "oz12", quantity: 1, times: 12 },
  { name: "June Taylor", weeks: 4, last: "2027-02-14", key: "brazil", size: "oz12", quantity: 1, times: 13 },
  { name: "Devon Price", weeks: 2, last: "2027-03-09", key: "house", size: "lb2", quantity: 1, times: 26 },
  { name: "Ines Moreno", weeks: 3, last: "2027-02-27", key: "house", size: "oz12", quantity: 1, times: 9 },
  { name: "Carl Weber", weeks: 4, last: "2027-02-10", key: "marcala", size: "oz12", quantity: 1, times: 7 },
] as const;

/**
 * The same bags as orders with a number, a day, an hour and sometimes a person. Everybody who buys on the website has
 * a name; at the counter three of ten scan the card.
 */
export function sampleSales(): { readonly orders: SampleOrder[]; readonly people: SamplePerson[] } {
  const roll = dice(415);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(roll() * list.length)] as T;
  const people: SamplePerson[] = QUIET.map((q) => ({
    name: q.name,
    email: `${q.name.toLowerCase().replace(" ", ".")}@mail.example`,
    mayWrite: true,
  }));
  /** Who comes back: how often, and when the last time was. */
  const known: { person: number; place: "counter" | "web"; every: number; next: number; left: number }[] = [];
  const newPerson = (): number => {
    const n = people.length;
    const name = `${FIRST[n % FIRST.length]} ${LAST[(n * 7) % LAST.length]}`;
    people.push({
      name,
      email: `${name.toLowerCase().replace(" ", ".")}.${n}@mail.example`,
      mayWrite: roll() < 0.4,
    });
    return n;
  };
  const buyer = (week: number, place: "counter" | "web"): number => {
    const due = known
      .filter((k) => k.place === place && k.left > 0 && k.next <= week)
      .sort((a, b) => a.next - b.next)[0];
    // One slot of four is kept for somebody new, also when many regulars are due.
    if (due && roll() > 0.24) {
      due.left--;
      due.next = week + Math.max(1, Math.round(due.every * (0.8 + roll() * 0.4)));
      return due.person;
    }
    const person = newPerson();
    // Two of three who scan the card come back, and half of those who find the website.
    const stays = roll() < (place === "counter" ? 0.69 : 0.53);
    if (stays) {
      const every = pick([1, 2, 2, 3, 3, 4, 4, 6, 8]);
      known.push({ person, place, every, next: week + every, left: 2 + Math.floor(roll() * 14) });
    }
    return person;
  };

  const orders: SampleOrder[] = [];
  let shopify = 330;
  let register = 1200;
  let invoice = 700;
  for (const [index, { monday, sold }] of units().entries()) {
    for (const channel of ["web", "counter"] as const) {
      const bags: { key: SampleKey; size: SampleSize }[] = [...sold[channel]].flatMap(([name, count]) => {
        const [key, size] = name.split(" ") as [SampleKey, SampleSize];
        return Array.from({ length: count }, () => ({ key, size }));
      });
      // Shuffled, so that a day has all kinds.
      for (let i = bags.length - 1; i > 0; i--) {
        const j = Math.floor(roll() * (i + 1));
        [bags[i], bags[j]] = [bags[j] as (typeof bags)[number], bags[i] as (typeof bags)[number]];
      }
      const count = Math.round(bags.length / (channel === "web" ? 1.35 : 1.2));
      const days = share(count, DAYS[channel]).flatMap((n, d) => Array.from({ length: n }, () => d));
      const slots = days.map((d) => ({
        day: addDays(monday, d),
        bags: [] as typeof bags,
        person: null as number | null,
      }));

      // First the six with a name in the design, out of the bags that were sold anyway.
      for (const [n, q] of QUIET.entries()) {
        const weeksAgo = Math.round(
          (Date.parse(mondayOfText(q.last)) - Date.parse(monday)) / (7 * 86_400_000),
        );
        const web = weekday(plainDate(q.last)) === 2 || weekday(plainDate(q.last)) === 1;
        if ((channel === "web") !== web) continue;
        if (weeksAgo < 0 || weeksAgo % q.weeks !== 0 || weeksAgo / q.weeks >= q.times) continue;
        const wanted = bags.filter((b) => b.key === q.key && b.size === q.size).slice(0, q.quantity);
        const day = weeksAgo === 0 ? plainDate(q.last) : null;
        const slot = slots.find((s) => s.bags.length === 0 && (day === null || s.day === day));
        if (!slot || wanted.length < q.quantity) continue;
        for (const b of wanted) bags.splice(bags.indexOf(b), 1);
        slot.bags.push(...wanted);
        slot.person = n;
      }
      // Then one bag for every order, and the rest on top.
      for (const s of slots) if (s.bags.length === 0) s.bags.push(...bags.splice(0, 1));
      while (bags.length > 0)
        pick(slots.filter((s) => s.person === null || s.person > 5)).bags.push(...bags.splice(0, 1));

      const mailed = Math.round(count * 0.7);
      const free = Math.round(count * 0.17);
      for (const [n, s] of slots.entries()) {
        if (s.bags.length === 0) continue;
        const person = s.person ?? (channel === "web" || roll() < 0.3 ? buyer(index, channel) : null);
        orders.push({
          place: channel === "web" ? "website" : "counter",
          number: channel === "web" ? `#${++shopify}` : `R-${++register}`,
          on: channel === "counter" && NO_NUMBER.includes(s.day) ? addDays(s.day, -1) : s.day,
          at: channel === "web" ? 480 + Math.floor(roll() * 780) : hourOn(s.day, roll),
          lines: linesOf(s.bags, monday),
          person,
          mailed: channel === "web" && (n * 7) % count < mailed,
          freePostage: channel === "web" && (n * 7) % count < free,
        });
      }
    }
    // What went out to cafés and to an office, on Tuesday and Thursday.
    const boxes = [...sold.whole].flatMap(([name, count]) => {
      const [key, size] = name.split(" ") as [SampleKey, SampleSize];
      return Array.from({ length: count }, () => ({ key, size }));
    });
    const tuesday = share(boxes.length, DAYS.whole)[1] ?? 0;
    for (const [day, part] of [
      [1, boxes.slice(0, tuesday)],
      [3, boxes.slice(tuesday)],
    ] as const) {
      orders.push({
        place: "wholesale",
        number: `INV-${++invoice}`,
        on: addDays(monday, day),
        at: 540,
        lines: linesOf(part, monday),
        person: null,
        mailed: false,
        freePostage: false,
      });
    }
  }
  return { orders, people };
}

const mondayOfText = (day: string): PlainDate => mondayOf(plainDate(day));

/** On these two Sundays the register was off, so nobody knows what was sold (Web 17.5). */
const NO_NUMBER = ["2027-02-14", "2027-03-07"];

function hourOn(day: PlainDate, roll: () => number): number {
  const hours = HOURS[weekday(day)] ?? [1];
  let left = roll() * hours.reduce((a, b) => a + b, 0);
  const at = hours.findIndex((h) => {
    left -= h;
    return left < 0;
  });
  return (8 + Math.max(0, at)) * 60 + Math.floor(roll() * 60);
}

function linesOf(bags: readonly { key: SampleKey; size: SampleSize }[], monday: PlainDate): SampleLine[] {
  const lines = new Map<string, SampleLine>();
  for (const { key, size } of bags) {
    const before = lines.get(`${key} ${size}`);
    const price = priceOn(key, size, monday);
    lines.set(`${key} ${size}`, {
      key,
      size,
      quantity: (before?.quantity ?? 0) + 1,
      cents: (before?.cents ?? 0) + price,
    });
  }
  return [...lines.values()];
}
