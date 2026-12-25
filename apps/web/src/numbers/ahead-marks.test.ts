import { describe, expect, it } from "vitest";
import { placed } from "./ahead-marks";

const mark = (on: string, text: string) => ({ key: `${on} ${text}`, on, text, to: "/" });

describe("marks on the strip of ten weeks", () => {
  it("stand in one row while they do not touch", () => {
    const all = placed(
      [mark("2027-04-19", "Guji, 3 bags"), mark("2027-05-24", "Guji, 3 bags")],
      "2027-04-12",
      70,
    );
    expect(all.map((m) => m.row)).toEqual([0, 0]);
    expect(all[0]?.at).toBeCloseTo(0.1);
  });
  it("move down when they would touch", () => {
    const all = placed(
      [
        mark("2027-04-19", "Guji, 3 bags"),
        mark("2027-04-21", "Brazil 4, Sumatra 1"),
        mark("2027-04-22", "Decaf 1"),
      ],
      "2027-04-12",
      70,
    );
    expect(all.map((m) => m.row)).toEqual([0, 1, 2]);
  });
  it("write their words before the dot at the end", () => {
    const [m] = placed([mark("2027-06-15", "Income tax, $1,870")], "2027-04-12", 70);
    expect(m?.before).toBe(true);
  });
  it("never leave the strip", () => {
    const [early, late] = placed([mark("2027-04-01", "a"), mark("2027-07-30", "b")], "2027-04-12", 70);
    expect([early?.at, late?.at]).toEqual([0, 1]);
  });
});
