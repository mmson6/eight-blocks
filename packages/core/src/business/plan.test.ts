import { describe, expect, it } from "vitest";
import { type Cents, cents } from "../shared/money";
import { addDays, type PlainDate, plainDate } from "../shared/plain-date";
import { batches, HOUSE, NOTHING_PLANNED, smallShop, sold, TODAY, WEEK } from "../testing/small-shop";
import { type BankInput, bankItems, bankPlan, dueDays, lowestIn, paidOn } from "./bank";
import { type Book, openBook } from "./book";
import type { Facts } from "./facts";
import {
  bagsAhead,
  eventIn,
  greenAhead,
  type LotTerms,
  lastsWith,
  lotsAhead,
  ordersAhead,
  type PlanEvent,
} from "./outlook";
import { whatIf } from "./what-if";

// The plan for the weeks to come, with a shop that sells twenty bags of House every Wednesday.

const day = plainDate;
const MONDAYS = Array.from({ length: 12 }, (_, i) => addDays(WEEK, -7 * (11 - i)));
const steady = (more: Partial<Facts> = {}): Book =>
  openBook(
    smallShop({
      sold: MONDAYS.map((m) => sold(addDays(m, 2), 20)),
      covered: [{ place: "counter", from: MONDAYS[0] as PlainDate, until: addDays(WEEK, 6) }],
      lots: [
        {
          id: "brazil",
          name: "Brazil",
          arrived: [{ arrivedOn: day("2027-01-04"), pounds: 400, centsPerLb: cents(480) }],
          counts: [{ on: addDays(TODAY, -1), pounds: 100 }],
        },
      ],
      coffees: [HOUSE],
      ...more,
    }),
  );
const event = (o: Partial<PlanEvent>): PlanEvent => ({
  id: "e",
  name: "Market",
  from: day("2027-04-24"),
  until: null,
  again: "once",
  extraBags: 30,
  coffeeId: null,
  ...o,
});
const lot = (o: Partial<LotTerms> = {}): LotTerms => ({
  id: "brazil",
  supplierId: "midwest",
  leadDays: 10,
  safetyDays: 7,
  bagLb: 132,
  isLast: false,
  onItsWayLb: 0,
  ...o,
});
/** Twenty bags of 340 g with a loss of 20%. */
const A_WEEK_LB = (20 * 340) / 453.59237 / 0.8;

describe("days on which something happens", () => {
  const april = day("2027-04-19");
  it("once, on one day or on several", () => {
    expect(eventIn(event({}), april)).toBe(1);
    expect(eventIn(event({}), day("2027-04-26"))).toBe(0);
    expect(eventIn(event({ until: day("2027-04-25") }), april)).toBe(2);
  });
  it("again and again, until its last day", () => {
    const weekly = event({ again: "every_week", until: day("2027-05-08") });
    expect([0, 7, 14, 21].map((n) => eventIn(weekly, addDays(april, n)))).toEqual([1, 1, 1, 0]);
    expect(eventIn(event({ again: "every_month" }), day("2027-05-24"))).toBe(1);
    expect(eventIn(event({ again: "every_year", from: day("2026-04-24") }), april)).toBe(1);
  });
});

describe("bags to come", () => {
  it("are as many as ever, and nobody guesses under four weeks", () => {
    const ahead = bagsAhead(steady(), NOTHING_PLANNED, 4);
    expect(ahead?.points.map((p) => Math.round(p.expected))).toEqual([20, 20, 20, 20]);
    expect(ahead).toMatchObject({
      hasSeason: false,
      mondays: ["2027-04-12", "2027-04-19", "2027-04-26", "2027-05-03"],
    });
    const young = steady({
      sold: MONDAYS.slice(-3).map((m) => sold(addDays(m, 2), 20)),
      covered: [{ place: "counter", from: MONDAYS[9] as PlainDate, until: addDays(WEEK, 6) }],
    });
    expect(bagsAhead(young, NOTHING_PLANNED, 4)).toBeNull();
  });
  it("know a market and the days the shop is closed", () => {
    const plan = {
      ...NOTHING_PLANNED,
      events: [event({})],
      openDays: [3, 4, 5, 6, 0],
      daysOff: [{ from: day("2027-04-28"), until: day("2027-05-02") }],
    };
    expect(bagsAhead(steady(), plan, 4)?.points.map((p) => Math.round(p.expected))).toEqual([20, 50, 0, 20]);
  });
  it("do not learn from a week in which the shop was closed", () => {
    const rows = MONDAYS.map((m, i) => sold(addDays(m, 2), i === 11 ? 1 : 20));
    const closed = { ...NOTHING_PLANNED, daysOff: [{ from: WEEK, until: addDays(WEEK, 6) }] };
    expect(Math.round(bagsAhead(steady({ sold: rows }), closed, 1)?.points[0]?.expected ?? 0)).toBe(20);
    expect(
      Math.round(bagsAhead(steady({ sold: rows }), NOTHING_PLANNED, 1)?.points[0]?.expected ?? 0),
    ).toBeLessThan(18);
  });
});

describe("green to come", () => {
  it("is what the bags take, with what the roaster takes away", () => {
    const [first] = greenAhead(steady(), NOTHING_PLANNED, "brazil", 4) ?? [];
    expect(first).toBeCloseTo(A_WEEK_LB, 1);
    expect(greenAhead(steady(), NOTHING_PLANNED, "nothing-of-it", 4)).toBeNull();
  });
  it("runs out on a day, and has to be ordered early enough", () => {
    const [plan] = lotsAhead(steady(), NOTHING_PLANNED, [lot()]);
    // 100 lb at 18.7 lb a week last for 37 days, until May 19. Seven spare days and ten on the road before that.
    expect(plan).toMatchObject({ onHandLb: 100, runsOutOn: "2027-05-19", orderBy: "2027-05-02", bags: 1 });
    expect(Math.round(plan?.aWeekLb ?? 0)).toBe(19);
    const [waiting] = lotsAhead(steady(), NOTHING_PLANNED, [lot({ onItsWayLb: 132 })]);
    expect((waiting?.runsOutOn ?? "") > "2027-06-25").toBe(true);
    expect((lastsWith(steady(), NOTHING_PLANNED, lot(), 1) ?? "") > "2027-06-25").toBe(true);
  });
  it("goes in one order when the days of one importer lie close together, and never when there is no more", () => {
    const two = steady({
      coffees: [
        {
          ...HOUSE,
          madeOf: [
            { lotId: "brazil", shareBps: 5000 },
            { lotId: "sumatra", shareBps: 5000 },
          ],
        },
      ],
      lots: ["brazil", "sumatra"].map((id, i) => ({
        id,
        name: id,
        arrived: [{ arrivedOn: day("2027-01-04"), pounds: 400, centsPerLb: cents(480) }],
        counts: [{ on: addDays(TODAY, -1), pounds: 50 + i * 3 }],
      })),
    });
    const terms = [lot(), lot({ id: "sumatra" })];
    const until = day("2027-05-20");
    const orders = ordersAhead(two, NOTHING_PLANNED, terms, until);
    expect(orders).toHaveLength(1);
    expect(orders[0]?.lines.map((l) => l.lotId)).toEqual(["brazil", "sumatra"]);
    expect(orders[0]?.arrives).toBe(addDays(orders[0]?.by as PlainDate, 10));
    const other = [lot(), lot({ id: "sumatra", supplierId: "lakefront" })];
    expect(ordersAhead(two, NOTHING_PLANNED, other, until)).toHaveLength(2);
    expect(ordersAhead(two, NOTHING_PLANNED, [lot({ isLast: true })], until)).toEqual([]);
  });
  it("goes by the scale from the first weighed batch on", () => {
    const book = steady({ batches: batches("2027-04-06", [2000]) });
    expect(book.onHand("brazil", TODAY)).toBe(100);
    expect(book.greenUsed("house", addDays(WEEK, -1), addDays(WEEK, 6))).toBe(20);
  });
});

describe("the bank", () => {
  const input = (o: Partial<BankInput> = {}): BankInput => ({
    balance: { on: day("2027-04-13"), cents: cents(100_000) },
    floor: cents(50_000),
    until: day("2027-05-31"),
    payouts: [],
    regular: [],
    planned: [],
    orders: [],
    taxes: [],
    packaging: [],
    ...o,
  });
  const order = {
    by: day("2027-04-20"),
    arrives: day("2027-05-08"),
    supplierId: "midwest",
    lines: [],
    cents: cents(140_000) as Cents,
    what: "Brazil 2 bags",
    payWhen: "on_order" as const,
  };

  it("gets the weekend on Monday, and the days from Monday to Thursday on Thursday", () => {
    // Everything is sold on a Wednesday, so nothing is left for the weekend.
    const own = bankItems(steady(), null, input()).filter((i) => i.kind === "own_sales");
    expect(own.slice(0, 2).map((i) => [i.on, i.label, i.cents, i.sure])).toEqual([
      ["2027-04-15", "Counter and website, midweek", 36_000, false],
      ["2027-04-22", "Counter and website, midweek", 36_000, false],
    ]);
  });
  it("waits two weeks for a café, and knows what it waits for", () => {
    const book = steady({
      sold: MONDAYS.map((m) =>
        sold(addDays(m, 2), 20, { place: "wholesale", cents: cents(m === WEEK ? 50_000 : 20_000) }),
      ),
      covered: [{ place: "wholesale", from: MONDAYS[0] as PlainDate, until: addDays(WEEK, 6) }],
    });
    const cafes = bankItems(book, null, input()).filter((i) => i.kind === "wholesale");
    expect(cafes.slice(0, 3).map((i) => [i.on, i.cents, i.sure])).toEqual([
      ["2027-04-15", 20_000, true],
      ["2027-04-22", 50_000, true],
      ["2027-04-29", 23_750, false],
    ]);
  });
  it("pays the rent of the 31st on the last day of a short month", () => {
    const rent = { every: "month" as const, nextOn: day("2027-01-31"), endsOn: null };
    expect(dueDays(rent, day("2027-02-01"), day("2027-04-30"))).toEqual([
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
    expect(dueDays({ ...rent, endsOn: day("2027-03-30") }, day("2027-02-01"), day("2027-06-30"))).toEqual([
      "2027-02-28",
    ]);
  });
  it("pays what comes each week, each quarter and each year on its own days", () => {
    const from = day("2027-04-13");
    const days = (every: "week" | "quarter" | "year", nextOn: string, until: string) =>
      dueDays({ every, nextOn: day(nextOn), endsOn: null }, from, day(until));
    expect(days("week", "2027-04-09", "2027-04-30")).toEqual(["2027-04-16", "2027-04-23", "2027-04-30"]);
    expect(days("quarter", "2027-01-31", "2027-12-31")).toEqual(["2027-04-30", "2027-07-31", "2027-10-31"]);
    expect(days("year", "2026-05-01", "2028-06-01")).toEqual(["2027-05-01", "2028-05-01"]);
  });
  it("puts everything on its day: rent, own pay, a bill to come, taxes, green, and the next bags", () => {
    const regular = (name: string, kind: "rent" | "owner_pay" | "power_gas", varies = false) => ({
      name,
      kind,
      amountCents: cents(10_000),
      every: "month" as const,
      nextOn: day("2027-05-01"),
      endsOn: null,
      varies,
    });
    const items = bankItems(
      openBook(smallShop()),
      null,
      input({
        regular: [regular("Rent", "rent"), regular("My pay", "owner_pay"), regular("Gas", "power_gas", true)],
        planned: [{ on: day("2027-04-20"), name: "New grinder", cents: cents(90_000), kind: "planned" }],
        taxes: [
          {
            on: day("2027-04-15"),
            name: "Income tax",
            cents: cents(50_000),
            kind: "income_tax",
            sure: false,
          },
          {
            on: day("2027-06-20"),
            name: "Too late for this plan",
            cents: cents(1),
            kind: "sales_tax",
            sure: true,
          },
        ],
        orders: [{ ...order, payWhen: "net_15" }],
        packaging: [
          { on: day("2027-02-01"), cents: cents(30_000) },
          { on: day("2027-03-15"), cents: cents(32_000) },
        ],
      }),
    );
    expect(items.map((i) => [i.on, i.kind, i.cents, i.sure])).toEqual([
      ["2027-04-15", "income_tax", -50_000, false],
      ["2027-04-20", "planned", -90_000, true],
      // Forty-two days lay between the last two bills for bags.
      ["2027-04-26", "packaging", -32_000, false],
      ["2027-05-01", "regular", -10_000, true],
      ["2027-05-01", "own_pay", -10_000, true],
      ["2027-05-01", "regular", -10_000, false],
      ["2027-05-23", "green", -140_000, false],
    ]);
  });
  it("pays green on the day that was agreed", () => {
    const days = (["on_order", "on_arrival", "net_15", "net_30"] as const).map((when) => paidOn(order, when));
    expect(days).toEqual(["2027-04-20", "2027-05-08", "2027-05-23", "2027-06-07"]);
  });
  it("lets sales follow the forecast, and looks up the lowest day of a week", () => {
    const book = steady();
    const outlook = bagsAhead(
      book,
      { ...NOTHING_PLANNED, daysOff: [{ from: day("2027-04-19"), until: day("2027-04-25") }] },
      6,
    );
    const own = bankItems(book, outlook, input()).filter((i) => i.kind === "own_sales");
    // Closed from the 19th to the 25th: that Thursday brings nothing.
    expect(own.map((i) => i.on).slice(0, 2)).toEqual(["2027-04-15", "2027-04-29"]);
    const { plan } = bankPlan(book, outlook, input({ orders: [order] }));
    expect(lowestIn(plan, day("2027-04-19"))).toBe(plan.lowest.balance);
    expect(lowestIn(plan, day("2027-04-12"))).toBe(100_000);
    expect(lowestIn(plan, day("2027-07-05"))).toBeNull();
  });
  it("offers the later payment that helps the most, and none that hardly helps", () => {
    const small = { ...order, by: day("2027-04-14"), cents: cents(15_000), what: "Sumatra 1 bag" };
    const both = bankPlan(steady(), null, input({ orders: [small, order] }));
    expect(both.easier?.order.what).toBe("Brazil 2 bags");
    const only = bankPlan(steady(), null, input({ floor: cents(90_000), orders: [small] }));
    expect(only.plan.underFloorOn).toBe("2027-04-14");
    expect(only.easier).toBeNull();
    // An order after the lowest day changes nothing about it.
    const after = bankPlan(
      steady(),
      null,
      input({ floor: cents(200_000), orders: [{ ...order, by: day("2027-05-20") }] }),
    );
    expect(after.easier === null || after.easier.order.by <= after.plan.lowest.on).toBe(true);
  });
  it("does not count our payouts twice", () => {
    const book = steady({
      sold: MONDAYS.map((m) => sold(addDays(m, 2), 5, { place: "eightblocks" })),
      covered: [],
    });
    const list = bankItems(book, null, input({ payouts: [{ on: day("2027-04-16"), cents: cents(7_700) }] }));
    expect(
      list
        .filter((i) => i.kind === "payout")
        .slice(0, 2)
        .map((i) => [i.on, i.cents, i.sure]),
    ).toEqual([
      ["2027-04-16", 7_700, true],
      ["2027-04-23", 9_000, false],
    ]);
  });
  it("finds the lowest day, and what paying later would do", () => {
    const { plan, easier } = bankPlan(steady(), null, input({ orders: [order] }));
    // $1,000 and $360 come in, $1,400 go out on April 20.
    expect(plan.lowest).toEqual({ on: "2027-04-20", balance: 100_000 + 36_000 - 140_000 });
    expect(plan.underFloorOn).toBe("2027-04-20");
    expect(easier?.paidOn).toBe("2027-05-08");
    expect(easier?.plan.lowest.balance).toBeGreaterThan(50_000);
    const rich = bankPlan(
      steady(),
      null,
      input({ balance: { on: day("2027-04-13"), cents: cents(900_000) }, orders: [order] }),
    );
    expect([rich.plan.underFloorOn, rich.easier]).toEqual([null, null]);
    // It is paid when it arrives already. Nobody can make it easier.
    const late = bankPlan(
      steady(),
      null,
      input({ floor: cents(500_000), orders: [{ ...order, payWhen: "on_arrival" }] }),
    );
    expect(late.easier).toBeNull();
  });
});

describe("what if", () => {
  const base = {
    bags: 100,
    smallBags: 80,
    retailLeft: 120_000,
    wholesaleLeft: 40_000,
    retailBeans: 50_000,
    wholesaleBeans: 30_000,
    shop: 110_000,
    cardBps: 260,
  };
  const none = { price: 0, bags: 0, green: 0, shop: 0 };
  it("nothing changes, nothing is different", () => {
    expect(whatIf(base, none)).toEqual({ now: 50_000, after: 50_000, bagsThen: 100, canLose: 0 });
  });
  it("a dollar more brings its part of the card, and may lose so many bags", () => {
    const r = whatIf(base, { ...none, price: 100 });
    // 80 small bags at $1, less 2.6% for the card.
    expect(r.after).toBe(50_000 + 7_792);
    expect(r.canLose).toBe(Math.floor(100 * (1 - 120_000 / 127_792)));
    // So many bags fewer, and what is kept is still not less than now.
    expect(whatIf(base, { ...none, price: 100, bags: -(r.canLose ?? 0) }).after).toBeGreaterThanOrEqual(
      50_000,
    );
    expect(whatIf(base, { ...none, price: 100, bags: -(r.canLose ?? 0) - 1 }).after).toBeLessThan(50_000);
  });
  it("dearer green takes from both, and needs more bags", () => {
    const r = whatIf(base, { ...none, green: 10 });
    expect(r.after).toBe(50_000 - 5_000 - 3_000);
    expect(r.canLose).toBeLessThan(0);
  });
  it("says so when no number of bags helps", () => {
    expect(whatIf({ ...base, retailLeft: 10_000 }, { ...none, green: 50 }).canLose).toBeNull();
  });
});
