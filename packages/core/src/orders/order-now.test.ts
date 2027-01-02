import { describe, expect, it } from "vitest";
import { allThatHold } from "../testing/all-that-hold";
import { codeNow } from "./code-now";
import { giftNow } from "./gift-now";
import {
  canBeFetched,
  isBehind,
  isInTheShop,
  isRoasted,
  isUnderWay,
  mayHaveIt,
  neverLeft,
  type OrderFacts,
  type OrderNow,
  orderNow,
  standsThere,
} from "./order-now";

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

const closedDoor = { choice: { kind: "shop_closed", withoutAnswer: "pick_up", isPart: false } } as const;
const over = { status: "fulfilled", gotItAt: null } as const;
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

  const means = (now: OrderNow) =>
    allThatHold({
      "under way": isUnderWay(now),
      "in the shop": isInTheShop(now),
      "to pack": isRoasted(now),
      "stands there": standsThere(now),
      "can be fetched": canBeFetched(now),
      behind: isBehind(now),
      "never left": neverLeft(now),
      "may have it": mayHaveIt(now),
    });
  const notThere = { choice: { kind: "cannot_make", withoutAnswer: "refund", isPart: false } } as const;
  const shelf = { status: "placed", roastOn: null } as const;
  // What the lists of a shop, the counter and the money ask about an order, wherever its bag is.
  it.each<[says: string, facts: OrderFacts, so: string]>([
    ["its roast is ahead", order({ status: "placed" }), "under way, in the shop, can be fetched, never left"],
    [
      "a bag from the shelf",
      order(shelf),
      "under way, in the shop, stands there, can be fetched, never left",
    ],
    [
      "the shop cannot find that bag",
      order({ ...shelf, ...notThere }),
      "under way, in the shop, can be fetched, never left",
    ],
    [
      "roasted",
      order({ status: "roasted" }),
      "under way, in the shop, to pack, can be fetched, never left, may have it",
    ],
    [
      "roasted, and its day is over",
      order({ status: "roasted", late: "late" }),
      "under way, in the shop, to pack, can be fetched, behind, never left, may have it",
    ],
    ["ready", order(), "under way, in the shop, stands there, can be fetched, never left, may have it"],
    [
      "ready, and the door was closed",
      order(closedDoor),
      "under way, in the shop, stands there, can be fetched, never left, may have it",
    ],
    [
      "its roast is stopped",
      order({ isAllStopped: true }),
      "under way, in the shop, never left, may have it",
    ],
    [
      "nobody came, and it is still there",
      order({ status: "expired" }),
      "under way, in the shop, stands there, can be fetched, never left, may have it",
    ],
    [
      "and a week later it is not",
      order({ status: "expired", today: "2027-04-30" }),
      "never left, may have it",
    ],
    ["the mail has it", box("in_transit"), "under way, may have it"],
    ["it goes back", box("returning"), "under way, may have it"],
    ["they have it", order({ ...over, gotItAt: AT }), "may have it"],
    ["cancelled", order({ status: "cancelled" }), "never left"],
    ["the money went back before they had it", order({ status: "refunded" }), "never left"],
    ["the money went back, and they have it", order({ status: "refunded", gotItAt: AT }), "may have it"],
    ["the money went back for a lost box", box("in_transit", { status: "refunded", neverCame: true }), ""],
    ["the money came instead, and it never left", order({ ...over, instead: "money" }), "never left"],
  ])("%s", (_, facts, so) => {
    expect(means(orderNow(facts))).toBe(so);
  });
});

describe("what somebody else may know about it", () => {
  // Whoever gets it as a gift, and whoever looks at a code at the counter. Neither learns what the customer was asked, or about money.
  it.each<[says: string, facts: OrderFacts, gift: object, code: string]>([
    [
      "nobody has said where it goes",
      order({ status: "placed", get: "shipping", waitsForAddress: true }),
      { is: "waits_for_address" },
      "by_mail",
    ],
    ["it waits for its roast", order({ status: "placed", get: "shipping" }), { is: "is_made" }, "by_mail"],
    ["the same for the counter", order({ status: "placed" }), { is: "giver_picks_it_up" }, "waits"],
    ["the door was closed, and it stands there", order(closedDoor), { is: "giver_picks_it_up" }, "here"],
    ["it was picked up", order({ ...over, gotItAt: AT }), { is: "giver_has_it" }, "picked_up"],
    [
      "its roast was stopped",
      order({ get: "shipping", status: "roasted", isAllStopped: true }),
      { is: "held" },
      "by_mail",
    ],
    ["the same for the counter", order({ isAllStopped: true }), { is: "giver_picks_it_up" }, "stopped"],
    ["the mail has it", box("in_transit"), { is: "on_its_way", due: null }, "by_mail"],
    ["it is late", box("in_transit", { today: "2027-04-27" }), { is: "late_in_the_mail" }, "by_mail"],
    ["it goes back", box("returning"), { is: "comes_back", isThere: false }, "by_mail"],
    [
      "nobody should drink it",
      box("in_transit", { isUnsafe: true }),
      { is: "do_not_drink", another: false },
      "by_mail",
    ],
    ["it arrived", box("in_transit", { status: "fulfilled", gotItAt: AT }), { is: "with_them" }, "picked_up"],
    [
      "it never came, and the money went back",
      box("in_transit", { status: "refunded", gotItAt: AT, neverCame: true }),
      { is: "over", wasSent: true },
      "cancelled",
    ],
    [
      "the money went back, and the box comes all the same",
      box("in_transit", { status: "refunded" }),
      { is: "on_its_way" },
      "cancelled",
    ],
    [
      "another bag comes, and this one never left",
      order({ ...over, instead: "new_bag" }),
      { is: "over", wasSent: false },
      "replaced",
    ],
    [
      "the money came, and this one never left",
      order({ ...over, instead: "money" }),
      { is: "over" },
      "cancelled",
    ],
    [
      "somebody else has it",
      order({ ...over, gotItAt: AT, instead: "new_bag" }),
      { is: "over", wasSent: true },
      "picked_up",
    ],
    ["it was cancelled", order({ status: "cancelled" }), { is: "over", wasSent: false }, "cancelled"],
  ])("%s", (_, facts, gift, code) => {
    const state = orderNow(facts);
    expect(giftNow({ state, get: facts.get })).toMatchObject(gift);
    expect(codeNow(state, facts.get)).toBe(code);
  });

  it("warns whoever has a gift until the new bag is there", () => {
    const first = {
      state: orderNow(order({ ...unsafe, get: "shipping", ...over, gotItAt: AT })),
      get: "shipping",
    } as const;
    const comes = { state: orderNow(box("in_transit")), get: "shipping" } as const;
    const isThere = { ...comes, state: orderNow(box("in_transit", { status: "fulfilled", gotItAt: AT })) };
    expect(giftNow(first, comes)).toEqual({ is: "do_not_drink", another: true });
    expect(giftNow(first, isThere)).toEqual({ is: "with_them" });
  });
});
