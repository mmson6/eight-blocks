import { type Hours, readHours } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import { describe, expect, it } from "vitest";

const at = (weekday: number, opens: number, closes: number): Hours => ({
  weekday,
  opens: opens * 60,
  closes: closes * 60,
});

// The form of a listing shows the hours in our words, and reads them again when somebody saves (Web 10.10).
describe("opening hours, written and read again", () => {
  it.each<[string, Hours[]]>([
    ["every day the same", [0, 1, 2, 3, 4, 5, 6].map((d) => at(d, 7, 16))],
    ["a week and a weekend", [...[1, 2, 3, 4, 5].map((d) => at(d, 7, 16)), at(6, 8, 15), at(0, 8, 15)]],
    ["two days that are not neighbors", [at(2, 9, 12), at(5, 9, 12)]],
    ["a break at noon", [at(1, 8, 11), at(1, 13, 17), at(3, 8, 17)]],
    ["until midnight", [at(6, 18, 24)]],
    ["half hours", [{ weekday: 4, opens: 450, closes: 930 }]],
    ["over the weekend into Monday", [at(5, 7, 14), at(6, 7, 14), at(0, 7, 14), at(1, 7, 14)]],
  ])("%s", (_, hours) => {
    const text = w.openingHours(hours).join("\n");
    const order = (h: Hours) => ((h.weekday + 6) % 7) * 10_000 + h.opens;
    expect(readHours(text)).toEqual({
      hours: [...hours].sort((a, b) => order(a) - order(b)),
      unclear: null,
    });
  });
});
