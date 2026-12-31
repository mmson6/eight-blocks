import { describe, expect, it } from "vitest";
import * as w from "./index";

// What stands on the page of an order whose roast was stopped, or that ended without a pickup. We only know what the shop has told us.

const stop = { id: "1", kind: "safety", choice: null, fineAgain: false } as const;
const order = (o: object = {}) => ({
  status: "ready",
  gotItAt: null,
  shippedAt: null,
  gift: null,
  items: [{ quantity: 1, stopped: true }],
  stops: [stop],
  ...o,
});
const guji = { coffee: "Guji", kind: "safety", fineAgain: false } as const;

describe("a bag that nobody should drink", () => {
  it("stays in the shop, and whoever has it already reads what to do", () => {
    const o = order();
    expect(w.stays(o).text).toBe(
      "You choose: a new bag, or your money back. If you have it already, please do not drink it.",
    );
    expect(w.stoppedBag(guji, w.whereItIs(o))).toBe(
      "It stays in the shop. If you have it already, please do not drink it",
    );
    const dull = order({ stops: [{ ...stop, kind: "quality" }] });
    expect(w.stays(dull).text).toBe("You choose: a new bag, or your money back.");
    expect(w.stoppedBag({ ...guji, kind: "quality" }, w.whereItIs(dull))).toBe("It stays in the shop");
    expect(w.stoppedBag({ ...guji, fineAgain: true }, w.whereItIs(o))).toBe("It stays in the shop");
  });

  it("says why an order is over that nobody has picked up", () => {
    const over = (neverLeft: boolean, stopped: boolean) =>
      w.overWithoutPickup({ neverLeft, items: [{ stopped }] });
    expect(over(true, true)).toMatchObject({ state: "Stopped", title: "A new bag goes out instead" });
    expect(over(true, false)).toMatchObject({ state: "Replaced", text: "This one never left the shop." });
    expect(over(false, false)).toMatchObject({ state: "Picked up", title: "Your money for it went back" });
  });
});
