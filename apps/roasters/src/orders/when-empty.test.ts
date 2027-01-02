import { describe, expect, it } from "vitest";
import { nextOnShelf, nextToRoast } from "./when-empty";

const clock = { timeZone: "America/Chicago", today: "2027-04-20", now: "2027-04-20T14:00:00Z" };
const next = {
  on: "2027-04-22",
  pickupFrom: "2027-04-23T15:00:00Z",
  orderBy: "2027-04-21T23:00:00Z",
  state: { is: "open", isToday: false },
} as const;
const bag = (get: "pickup" | "shipping") => ({ get }) as never;

describe("an empty list", () => {
  it("says when the next bags are on the shelf", () => {
    expect(nextOnShelf({ ...next, bagsToPack: [bag("pickup")] }, clock)).toMatch(
      /^The next ones are ready on Friday at 10:00\sam\.$/,
    );
    const tomorrow = { ...next, pickupFrom: "2027-04-21T15:00:00Z", bagsToPack: [bag("pickup")] };
    expect(nextOnShelf(tomorrow, clock)).toMatch(/ready tomorrow at 10:00\sam\.$/);
  });
  it("promises nothing if nobody picks up, or if the hour is over", () => {
    const text = /^Everybody who orders for pickup stands here/;
    expect(nextOnShelf(null, clock)).toMatch(text);
    expect(nextOnShelf({ ...next, bagsToPack: [bag("shipping")] }, clock)).toMatch(text);
    const over = { ...next, pickupFrom: "2027-04-20T13:00:00Z", bagsToPack: [bag("pickup")] };
    expect(nextOnShelf(over, clock)).toMatch(text);
  });
  it("says until when people can order for the next roast", () => {
    expect(nextToRoast(next, clock)).toEqual({
      title: "No order for Thursday yet.",
      text: expect.stringMatching(/^Orders close tomorrow at 6:00\spm\.$/),
    });
    expect(nextToRoast({ ...next, state: { is: "closed", isOver: false } }, clock).title).toBe(
      "Nobody waits for a roast.",
    );
    expect(nextToRoast(null, clock).title).toBe("Nobody waits for a roast.");
  });
});
