import { describe, expect, it } from "vitest";
import { cents } from "../shared/money";
import { plainDate } from "../shared/plain-date";
import { newBagMoney, nextOrderNumber, type RoastAhead, roastForNewBag } from "./new-bag";

const today = plainDate("2027-04-19");
const now = new Date("2027-04-19T18:22:00-05:00");
const roast = (day: string, orderBy: string): RoastAhead => ({
  id: day,
  roastOn: plainDate(day),
  orderBy: new Date(orderBy),
});

describe("a new bag for one that went wrong", () => {
  it("comes from the next roast that still takes orders", () => {
    const fridays = [
      roast("2027-04-30", "2027-04-29T18:00:00-05:00"),
      roast("2027-04-23", "2027-04-22T18:00:00-05:00"),
    ];
    expect(roastForNewBag(fridays, today, now)?.id).toBe("2027-04-23");
    // Tuesday's roast closed at 6:00 pm, and it is 6:22 pm.
    const closed = roast("2027-04-20", "2027-04-19T18:00:00-05:00");
    expect(roastForNewBag([closed, ...fridays], today, now)?.id).toBe("2027-04-23");
  });

  it("is not offered when nobody roasts this coffee within two weeks", () => {
    expect(roastForNewBag([], today, now)).toBeNull();
    expect(roastForNewBag([roast("2027-05-04", "2027-05-03T18:00:00-05:00")], today, now)).toBeNull();
    expect(roastForNewBag([roast("2027-05-03", "2027-05-02T18:00:00-05:00")], today, now)?.id).toBe(
      "2027-05-03",
    );
  });

  it("costs the shop the bag and the label when the grind was wrong, and our commission goes back", () => {
    expect(newBagMoney("roastery", { price: cents(2100), commission: cents(210) })).toEqual({
      shopGets: 210,
      because: "commission_back",
      labelPaidBy: "roastery",
    });
  });

  it("is a bag we buy from the shop when the mail lost the first one", () => {
    expect(newBagMoney("platform", { price: cents(2100), commission: cents(210) })).toEqual({
      shopGets: 2100,
      because: "its_price",
      labelPaidBy: "platform",
    });
  });

  it("gets the next letter of the payment", () => {
    expect(nextOrderNumber(["HB-1042-A", "HB-1042-B"])).toBe("HB-1042-C");
    expect(nextOrderNumber(["HB-1041"])).toBe("HB-1041-B");
    expect(nextOrderNumber(["HB-1041", "HB-1041-B"])).toBe("HB-1041-C");
    expect(() => nextOrderNumber([])).toThrow(RangeError);
    expect(() => nextOrderNumber(Array.from({ length: 26 }, () => "HB-1"))).toThrow(RangeError);
  });
});
