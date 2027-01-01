import { describe, expect, it } from "vitest";
import { type PlainDate, plainDate } from "../shared/plain-date";
import {
  hasEnded,
  isInBusiness,
  isNotOpenYet,
  type PaperNow,
  paperNow,
  type ShopFacts,
  type ShopNow,
  shopNow,
} from "./shop-now";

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

  it("has not opened, is in business, or is over, whatever else is up with it", () => {
    const means = (facts: Partial<ShopFacts>) => {
      const now = shopNow({ ...open, ...facts });
      return [isNotOpenYet(now), isInBusiness(now), hasEnded(now)];
    };
    expect(means({ status: "page_only" })).toEqual([true, false, false]);
    expect(means({ status: "onboarding" })).toEqual([true, false, false]);
    expect(means({ takesOrders: false, held })).toEqual([false, true, false]);
    expect(means({ accepts: false, lastOrderOn: plainDate("2027-04-14") })).toEqual([false, true, true]);
    expect(means({ status: "offboarded", leftOn: plainDate("2027-04-14") })).toEqual([false, false, true]);
  });
});

// A shop without a license that counts takes no orders.
describe("a license that a shop has sent us", () => {
  const today = plainDate("2027-04-15");
  it.each<
    [says: string, status: "pending" | "approved" | "rejected", until: PlainDate | null, is: PaperNow["is"]]
  >([
    ["nobody has looked at it, and its day is over", "pending", plainDate("2027-04-14"), "waits"],
    ["its last day", "approved", today, "counts"],
    ["the day after", "approved", plainDate("2027-04-14"), "ran_out"],
    ["it names no end", "approved", null, "counts"],
    ["we said no", "rejected", today, "refused"],
  ])("%s", (_, status, until, is) => {
    expect(paperNow({ status, until, note: null, checkedOn: null, today }).is).toBe(is);
  });
});
