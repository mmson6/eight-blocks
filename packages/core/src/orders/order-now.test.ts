import { describe, expect, it } from "vitest";
import { bagOf, mayHaveIt, type OrderFacts, orderNow } from "./order-now";

// What goes first when several things are true at once, and the days on which something turns. It is Thursday, April 22, 2027.

const AT = new Date("2027-04-21T15:00:00Z");
const order = (o: Partial<OrderFacts> = {}): OrderFacts => ({
  status: "ready",
  get: "pickup",
  today: "2027-04-22",
  isOpen: false,
  waitsForAddress: false,
  roastOn: "2027-04-20",
  late: "on_time",
  chooseFrom: null,
  newTime: null,
  holdUntil: "2027-04-28",
  keptUntil: "2027-04-29",
  shippedAt: null,
  gotItAt: null,
  arrives: null,
  lateDays: 3,
  box: null,
  wantsBack: null,
  instead: null,
  newBags: 1,
  isAllStopped: false,
  isStopOpen: false,
  isUnsafe: false,
  neverCame: false,
  choice: null,
  ...o,
});
const box = (status: "in_transit" | "returning", o: Partial<OrderFacts> = {}) =>
  order({
    status: "shipped",
    get: "shipping",
    shippedAt: AT,
    arrives: { from: "2027-04-22", until: "2027-04-23" },
    box: { status, expectedOn: null },
    ...o,
  });
const unsafe = { isUnsafe: true, isStopOpen: true } as const;

describe("what is true about an order right now", () => {
  it.each<[says: string, facts: OrderFacts, now: object]>([
    // Coffee that could hurt somebody goes before every question, as long as a bag of it reaches them.
    [
      "an unsafe bag that they have",
      order({ ...unsafe, status: "fulfilled", gotItAt: AT }),
      { is: "do_not_drink" },
    ],
    [
      "one on its way, before we have told anybody",
      box("in_transit", { isUnsafe: true }),
      { is: "do_not_drink" },
    ],
    [
      "one that they have, and the money went back",
      order({ ...unsafe, status: "refunded", gotItAt: AT }),
      { is: "do_not_drink" },
    ],
    [
      "one that the mail had before the shop could keep it",
      box("in_transit", { isUnsafe: true, status: "fulfilled", shippedAt: AT, instead: "new_bag" }),
      { is: "do_not_drink", place: { is: "left_all_the_same", bag: { is: "on_its_way" } } },
    ],
    [
      "one that never came, and the money went back",
      order({ status: "refunded", gotItAt: AT, neverCame: true }),
      { is: "refunded", bag: { is: "never_came" } },
    ],
    [
      "one that came back, was picked up at the counter, and the money went back",
      order({ ...unsafe, status: "refunded", gotItAt: AT, box: { status: "returned", expectedOn: null } }),
      { is: "do_not_drink" },
    ],
    ["one that goes back to the shop", box("returning", { isUnsafe: true }), { is: "goes_back" }],
    [
      "one that somebody else picked up",
      order({ ...unsafe, status: "fulfilled", gotItAt: AT, instead: "new_bag" }),
      { is: "never_had_it", because: "somebody_else" },
    ],
    // Nobody comes for a bag that stays there.
    [
      "ready, and its roast is stopped",
      order({ isAllStopped: true, isUnsafe: true }),
      { is: "stays_in_shop", isTold: false },
    ],
    [
      "the same, and they can choose",
      order({ isAllStopped: true, ...unsafe }),
      { is: "asks", about: "stop", meanwhile: { is: "stays_in_shop", isTold: true } },
    ],
    [
      "one of two coffees is stopped, and the other one is late",
      order({ status: "roasted", isStopOpen: true, late: "late" }),
      { is: "asks", about: "stop", meanwhile: { is: "not_ready", isEarly: false } },
    ],
    // A box counts as late the day after the last one that we had promised, or as soon as USPS names a later one.
    [
      "a box on the last day",
      box("in_transit", { today: "2027-04-23" }),
      { is: "on_its_way", due: "2027-04-23" },
    ],
    [
      "a day later",
      box("in_transit", { today: "2027-04-24" }),
      { is: "late_in_the_mail", days: 1, now: null, chooseFrom: "2027-04-26" },
    ],
    [
      "USPS names a later day",
      box("in_transit", { box: { status: "in_transit", expectedOn: "2027-04-25" } }),
      { is: "late_in_the_mail", days: 2, now: "2027-04-25" },
    ],
    [
      "a late box, and another bag comes",
      box("in_transit", { today: "2027-04-28", instead: "new_bag", isStopOpen: true }),
      { is: "given_up", box: { is: "late_in_the_mail", days: 5 } },
    ],
    [
      "USPS had named an earlier day than we, and missed it",
      box("in_transit", { box: { status: "in_transit", expectedOn: "2027-04-21" } }),
      { is: "on_its_way", due: "2027-04-22" },
    ],
    // The week after the hold.
    [
      "the last day on which it is still there",
      order({ status: "expired", today: "2027-04-29" }),
      { is: "still_there" },
    ],
    ["and the day after", order({ status: "expired", today: "2027-04-30" }), { is: "given_away" }],
    // Saying nothing is a yes to a new day, and to nothing else.
    [
      "its roast has moved",
      order({ status: "placed", choice: { kind: "moved", withoutAnswer: "new_day", isPart: false } }),
      { is: "asks", mayWait: true },
    ],
    [
      "nobody can make it",
      order({ status: "placed", choice: { kind: "cannot_make", withoutAnswer: "refund", isPart: false } }),
      { is: "asks", mayWait: false },
    ],
    [
      "another hour, and that one is over, too",
      order({ status: "roasted", newTime: { was: AT }, late: "late" }),
      { is: "not_ready" },
    ],
  ])("%s", (_, facts, now) => {
    expect(orderNow(facts)).toMatchObject(now);
  });

  it("knows who may have a bag in their hands: also when nobody has pressed a button, and after the money went back", () => {
    const may = (o: Partial<OrderFacts>) => mayHaveIt(orderNow(order(o)));
    expect([may({}), may({ status: "refunded", gotItAt: AT }), may({ status: "expired" })]).toEqual([
      true,
      true,
      true,
    ]);
    expect([
      may({ status: "placed" }),
      may({ status: "refunded" }),
      may({ status: "fulfilled", instead: "money" }),
    ]).toEqual([false, false, false]);
    expect(bagOf(orderNow(box("returning")))).toBe("with_the_mail");
  });
});
