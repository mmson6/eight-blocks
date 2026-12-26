import { BAG_LB, UNDO_OUT_MINUTES } from "@hereabouts/core";
import * as w from "@hereabouts/words";
import { describe, expect, it } from "vitest";

// `words` knows no rule and `core` no sentence. Where a sentence holds a number of a rule, both are compared here.

describe("words that hold a number of a rule", () => {
  it("say how much coffee is in a bag for a business", () => {
    expect(w.POUNDS_OF_A_BAG).toBe(BAG_LB);
    expect(w.inPounds(2)).toBe("10 lb");
  });
  it("wait ten minutes before anybody hears that a delivery is on its way", () => {
    expect(UNDO_OUT_MINUTES).toBe(10);
  });
});
