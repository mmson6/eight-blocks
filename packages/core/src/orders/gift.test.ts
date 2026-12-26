import { describe, expect, it } from "vitest";
import { giftAnswerBy, whenGiftWaits } from "./gift";

const at = (day: string) => new Date(`${day}T23:00:00Z`);

describe("a gift without an address", () => {
  it("can be answered until orders for its roast close, and never after the money went back", () => {
    expect(giftAnswerBy(at("2027-04-19"), at("2027-04-29"))).toEqual(at("2027-04-19"));
    expect(giftAnswerBy(at("2027-05-03"), at("2027-04-29"))).toEqual(at("2027-04-29"));
  });
  it("waits for the next roast, as long as there is one and the fourteen days are not over", () => {
    const g = { now: at("2027-04-19"), giveUpAt: at("2027-04-29"), hasNextRoast: true };
    expect(whenGiftWaits(g)).toBe("next_roast");
    expect(whenGiftWaits({ ...g, hasNextRoast: false })).toBe("money_back");
    expect(whenGiftWaits({ ...g, now: at("2027-04-29") })).toBe("money_back");
  });
});
