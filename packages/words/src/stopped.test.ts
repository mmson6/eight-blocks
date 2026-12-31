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
    const over = (o: Partial<Parameters<typeof w.overWithout>[0]>) =>
      w.overWithout({ isReplaced: true, gotItAt: null, get: "pickup", items: [{ stopped: false }], ...o });
    expect(over({ items: [{ stopped: true }] })?.state).toBe("Stopped");
    expect(over({})).toMatchObject({ state: "Replaced", text: "This one never left the shop." });
    const gotItAt = "2027-04-21T16:02:00Z";
    expect(over({ gotItAt })?.state).toBe("Somebody else has it");
    expect(over({ gotItAt, get: "shipping" })?.state).toBe("It was not there");
    // They told us how it tasted, and the shop had forgotten to press.
    expect(over({ isReplaced: false })?.title).toBe("Your money for it went back");
    expect(over({ isReplaced: false, gotItAt })).toBeNull();
  });

  it("one of two coffees stayed when they picked up the other one", () => {
    const o = order({ status: "fulfilled", gotItAt: "2027-04-21T16:02:00Z" });
    const quality = { ...guji, kind: "quality" } as const;
    expect(w.stoppedBag(quality, w.whereItStayed(o, { stayed: true }))).toBe("It stays in the shop");
    expect(w.stoppedBag(quality, w.whereItStayed(o, { stayed: false }))).toContain("Keep it");
  });
});
