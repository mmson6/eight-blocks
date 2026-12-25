import { describe, expect, it } from "vitest";
import { withRoom } from "./drawn";

describe("words under a chart", () => {
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun"];
  const every = (step: number) => months.map((_, i) => step * i + step / 2);

  it("stand under every bar when there is room", () => {
    expect(withRoom(months, every(40))).toEqual([true, true, true, true, true, true]);
  });
  it("leave out what would touch the next one, and keep the newest", () => {
    expect(withRoom(months, every(20))).toEqual([false, true, false, true, false, true]);
  });
  it("keep the first one, too, if a page asks for it", () => {
    expect(withRoom(["First bag", "4 wk", "8 wk", "", "26 wk"], [30, 50, 100, 150, 250], 0)).toEqual([
      true,
      false,
      true,
      false,
      true,
    ]);
  });
});
