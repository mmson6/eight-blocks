import type { RoastPlan, Today, WeekSoFar } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { allTurns, type Facts, shopTurns } from "./turns";

// It is Tuesday, April 20, 2027, five minutes after eight in Chicago.
const NOW = new Date("2027-04-20T13:05:00Z");
const opens = (page: string, shop: string) => `app://open${page}?shop=${shop}`;
const LB = 453.592_37;

const line = (called: string, person = called) =>
  ({ called, person, state: { is: "ready", isLastDay: false } }) as Today["pickups"][number];
const roast = {
  id: "r1",
  on: "2027-04-20",
  state: { is: "closed", isOver: false },
  orderBy: "2027-04-19T23:00:00Z",
  orders: 11,
  bags: 14,
  hereGrams: 5000,
  businessGrams: 0,
  grams: 5000,
  batches: 7,
} as const;
const next = {
  ...roast,
  id: "r2",
  on: "2027-04-22",
  state: { is: "open", isToday: false },
  orderBy: "2027-04-21T23:00:00Z",
  bags: 2,
} as const;
const today = (more: Partial<Today> = {}) =>
  ({
    now: NOW.toISOString(),
    roast,
    next,
    pickups: [line("Marcus Tran"), line("Nina Berg")],
    ...more,
  }) as Today;
const coffee = (name: string, color: string, count: number, each: number) => ({
  id: name,
  name,
  grams: 1000,
  greenGrams: count * each * LB,
  look: { color },
  batches: { count, eachGrams: each * LB, extraGrams: 0 },
  done: [],
  roasted: false,
});
const plan = {
  on: "2027-04-20",
  state: { is: "closed", isOver: false },
  minutes: 150,
  bagsToPack: [],
  coffees: [coffee("Honduras Marcala", "honey", 4, 4.9), coffee("Ethiopia Guji Hambela", "peach", 2, 4.7)],
} as unknown as RoastPlan;
const week = { cents: 14_200, lastWeek: { monday: "2027-04-12", kept: 100_700 } } as WeekSoFar;
const facts = (more: Partial<Facts> = {}): Facts => ({
  slug: "blue-door",
  work: { name: "Blue Door Roasters", timeZone: "America/Chicago" },
  today: today(),
  day: "2027-04-20",
  plan,
  week,
  days: null,
  ...more,
});
const first = (f: Facts) => shopTurns(f, NOW, opens)[0]?.says;

it("tells whoever does the taxes only the week", () => {
  const f = { slug: "blue", work: { name: "Blue Door", timeZone: "America/Chicago" }, day: "2027-04-20" };
  const [now] = shopTurns(
    { ...f, today: null, plan: null, days: null, week: { cents: 118_400, lastWeek: null } as WeekSoFar },
    NOW,
    opens,
  );
  expect(now?.says.week.big).toBe("$1,184");
  expect(now?.says.roast).toMatchObject({ big: "–", line: "For whoever works there" });
  expect(now?.says.shelf).toMatchObject({ big: "–", line: "For whoever works there" });
  expect(now?.says.next).toMatchObject({ roasts: [], line: "For whoever works there" });
});

describe("the widgets of a team", () => {
  it("count people on the shelf, also if one of them has two orders and two have the same first name", () => {
    const shelf = (...pickups: Today["pickups"]) => {
      const says = first(facts({ today: today({ pickups }) }))?.shelf;
      return `${says?.big}: ${says?.line}`;
    };
    expect(shelf(line("Dana Kim"), line("Dana Kim"), line("Marcus Tran"))).toBe("2: Dana and Marcus");
    expect(shelf(line("Dana Kim"), line("Dana Webb"), line("Marcus Tran"))).toBe("3: Dana and Marcus");
    expect(
      shelf(line("Dana Kim"), line("Dana Webb"), line("Marcus Tran"), line("Nina Berg"), line("Nina Lee")),
    ).toBe("5: Dana, Marcus, and 2 more");
  });

  it("say what to roast today, and from when that is", () => {
    const says = first(facts());
    expect(says?.roast).toMatchObject({
      shop: "Blue Door",
      asOf: "8:05",
      title: "Roast today",
      big: "29.0",
      unit: "lb",
      line: "0 of 6 batches",
      few: ["6", "batches"],
      opens: "app://open/roast?shop=blue-door",
    });
    expect(says?.roast.coffees[0]).toEqual({
      name: "Honduras Marcala",
      color: expect.stringMatching(/^#/),
      says: "4 × 4.9 lb",
    });
    expect(says?.shelf).toMatchObject({ big: "2", line: "Marcus and Nina" });
  });

  it("say what is left when it is roasted, and the next one on a day without a roast", () => {
    const bag = (packed: boolean) => ({ packed: packed ? { at: "", by: null } : null });
    const done = {
      ...plan,
      state: { is: "roasted", at: NOW.toISOString() },
      bagsToPack: [bag(true), bag(false)],
    } as unknown as RoastPlan;
    expect(first(facts({ plan: done }))?.roast).toMatchObject({
      title: "Roasted",
      big: "1",
      unit: "bag",
      line: "to pack",
    });
    const quiet = facts({ today: today({ roast: null }), plan: null });
    expect(first(quiet)?.roast).toMatchObject({
      title: "Roast Thursday",
      big: "2",
      unit: "bags",
      line: expect.stringMatching(/^Orders close Wed, 6:00/),
    });
    const none = facts({ today: today({ roast: null, next: null, pickups: [] }), plan: null });
    expect(first(none)?.roast.line).toBe("None is planned");
    expect(first(none)?.shelf).toMatchObject({ big: "0", line: "Nobody waits" });
  });

  it("show an amount only to whoever leads the shop, and none behind Face ID", () => {
    expect(first(facts())?.week).toMatchObject({ big: "$142", line: "$1,007 kept last week", isMoney: true });
    expect(first(facts({ week: null }))?.week).toMatchObject({ big: "–", isMoney: false });
    expect(first(facts({ week: "locked" }))?.week.line).toMatch(/with your face/);
  });

  it("list the next roasts in the order of their days", () => {
    const at = (on: string, n: number) => ({ id: on, on, orderBy: "", pickupFrom: "", bags: n });
    const days = {
      days: [{ next: at("2027-04-27", 1) }, { next: at("2027-04-22", 2) }, { next: null }],
      extras: [at("2027-04-24", 0)],
    } as unknown as Facts["days"];
    expect(first(facts({ days }))?.next.roasts).toEqual([
      { day: "Thu", date: "22", bags: "2 bags" },
      { day: "Sat", date: "24", bags: "none yet" },
      { day: "Tue", date: "27", bags: "1 bag" },
    ]);
    expect(first(facts())?.next.roasts).toHaveLength(1);
  });

  it("know tonight what is true after midnight, and end after two nights", () => {
    const turns = shopTurns(facts(), NOW, opens);
    expect(turns.map((t) => new Date(t.from).toISOString())).toEqual([
      "2027-04-20T13:05:00.000Z",
      "2027-04-21T05:00:00.000Z",
      "2027-04-22T05:00:00.000Z",
      "2027-04-23T05:00:00.000Z",
    ]);
    // On Wednesday the roast of Tuesday is over, and on Thursday the next one is today.
    expect(turns[1]?.says.roast).toMatchObject({ title: "Roast Thursday", asOf: "Tue" });
    expect(turns[2]?.says.roast).toMatchObject({ title: "Roast today", big: "2", unit: "bags" });
    expect(turns[3]?.says.roast.line).toBe("Open the app once");
    expect(turns[3]?.says.shelf.big).toBe("–");
  });

  it("keep each shop apart, also when their nights begin at different hours", () => {
    const denver = facts({ slug: "high-street", work: { name: "High Street", timeZone: "America/Denver" } });
    const all = allTurns(
      { "blue-door": shopTurns(facts(), NOW, opens), "high-street": shopTurns(denver, NOW, opens) },
      "blue-door",
    );
    expect(all[0]?.says.last).toBe("blue-door");
    const between = all.find((t) => new Date(t.from).toISOString() === "2027-04-21T05:00:00.000Z");
    expect(between?.says.shops["blue-door"]?.roast.asOf).toBe("Tue");
    expect(between?.says.shops["high-street"]?.roast.asOf).toBe("7:05");
  });
});
