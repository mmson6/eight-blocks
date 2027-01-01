import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { type ShopFacts, type ShopNow, shopNow } from "./shop-now";

const open: ShopFacts = {
  status: "active",
  takesOrders: true,
  accepts: true,
  lastOrderOn: null,
  leftOn: null,
  held: null,
  pause: { since: null, until: null, note: null },
};
const held = { because: "us", note: "Call us, please.", licenseEnded: null } as const;
const pause = { since: new Date("2027-04-15T15:00:00Z"), until: plainDate("2027-04-20"), note: null };

// Two things at once: what the owner reads is the one that decides when orders come again.
describe("where a shop stands", () => {
  it.each<[string, Partial<ShopFacts>, ShopNow]>([
    [
      "a break, and we stop its orders: ours counts",
      { status: "paused", takesOrders: false, held, pause },
      { is: "held", ...held },
    ],
    [
      "we stop its orders, and its last day is over: nothing opens again",
      { takesOrders: false, accepts: false, held, lastOrderOn: plainDate("2027-04-14") },
      { is: "ending", lastOrderOn: plainDate("2027-04-14") },
    ],
    [
      "a break, and its last day is over: nothing opens again",
      { status: "paused", takesOrders: false, accepts: false, pause, lastOrderOn: plainDate("2027-04-14") },
      { is: "ending", lastOrderOn: plainDate("2027-04-14") },
    ],
    [
      "it leaves, and the last day is still to come",
      { lastOrderOn: plainDate("2027-05-14") },
      { is: "open" },
    ],
  ])("%s", (_name, facts, is) => {
    expect(shopNow({ ...open, ...facts })).toEqual(is);
  });
});
