import { describe, expect, it } from "vitest";
import {
  ActionNotAllowed,
  allowedActions,
  applyAction,
  type OrderState,
  type OrderStatus,
  RULES,
} from "./transitions";

const at = (text: string) => new Date(text);
const CUTOFF = at("2027-04-19T18:00:00-05:00");
const order = (over: Partial<OrderState> = {}): OrderState => ({
  status: "placed",
  fulfillment: "pickup",
  changeUntil: CUTOFF,
  statusSince: at("2027-04-15T09:12:00-05:00"),
  ...over,
});

describe("order transitions", () => {
  it("the normal pickup: paid, closed, roasted, ready, handed over", () => {
    const now = at("2027-04-21T10:42:00-05:00");
    let status: OrderStatus = "placed";
    for (const [action, actor] of [
      ["close_roast", "clock"],
      ["roast", "roastery"],
      ["mark_ready", "roastery"],
      ["hand_over", "roastery"],
    ] as const) {
      status = applyAction(order({ status }), action, actor, now);
    }
    expect(status).toBe("fulfilled");
  });

  it("the normal parcel: roasted, scanned, delivered", () => {
    const now = at("2027-04-19T14:14:00-05:00");
    const shipped = applyAction(order({ status: "roasted", fulfillment: "shipping" }), "scan", "clock", now);
    expect(shipped).toBe("shipped");
    expect(applyAction(order({ status: shipped, fulfillment: "shipping" }), "deliver", "clock", now)).toBe(
      "fulfilled",
    );
  });

  it("a customer may change or cancel one minute before the cutoff, not at the cutoff", () => {
    expect(allowedActions(order(), "customer", at("2027-04-19T17:59:00-05:00"))).toEqual([
      "change",
      "cancel",
      "ship_instead",
    ]);
    expect(allowedActions(order(), "customer", CUTOFF)).toEqual(["ship_instead"]);
  });

  it("the roastery can undo a wrong hand-over for ten minutes", () => {
    const done = order({ status: "fulfilled", statusSince: at("2027-04-21T10:42:00-05:00") });
    expect(applyAction(done, "undo_hand_over", "roastery", at("2027-04-21T10:52:00-05:00"))).toBe("ready");
    expect(() => applyAction(done, "undo_hand_over", "roastery", at("2027-04-21T10:52:01-05:00"))).toThrow(
      ActionNotAllowed,
    );
  });

  it("nobody takes back a hand-over that never was: another bag goes out instead of this one", () => {
    const now = at("2027-04-21T10:43:00-05:00");
    const over = order({ status: "fulfilled", statusSince: at("2027-04-21T10:42:00-05:00") });
    const replaced = { ...over, neverLeft: true };
    expect(allowedActions(over, "roastery", now)).toEqual(["undo_hand_over", "left_here"]);
    // Only a tap that had waited for a signal, because then somebody did have it.
    expect(allowedActions(replaced, "roastery", now)).toEqual(["gave_before"]);
    expect(allowedActions(replaced, "customer", now)).toEqual([]);
    expect(allowedActions(replaced, "us", now)).toEqual(["refund", "refund_part"]);
  });

  it("a parcel cannot be handed over at the counter, and a pickup cannot be scanned", () => {
    const now = at("2027-04-21T10:00:00-05:00");
    expect(() =>
      applyAction(order({ status: "ready", fulfillment: "shipping" }), "hand_over", "roastery", now),
    ).toThrow();
    expect(() => applyAction(order({ status: "roasted" }), "scan", "clock", now)).toThrow();
  });

  it("a returned parcel is back at the roastery and can be sent again", () => {
    const now = at("2027-04-22T10:00:00-05:00");
    const back = applyAction(
      order({ status: "shipped", fulfillment: "shipping" }),
      "return_to_roastery",
      "clock",
      now,
    );
    expect(back).toBe("roasted");
    expect(applyAction(order({ status: back, fulfillment: "shipping" }), "scan", "clock", now)).toBe(
      "shipped",
    );
  });

  it("a returned box can be picked up instead: it waits at the shop for seven days like any other bag", () => {
    const now = at("2027-04-22T10:00:00-05:00");
    const back = order({ status: "roasted", fulfillment: "shipping", cameBack: true });
    expect(allowedActions(back, "customer", now)).toEqual(["send_again", "pickup_instead"]);
    expect(applyAction(back, "pickup_instead", "customer", now)).toBe("roasted");
    // Nobody answered in time: the clock puts it on the shelf.
    expect(applyAction(back, "pickup_instead", "clock", now)).toBe("roasted");
    // From here it is a pickup.
    const pickup = { ...back, fulfillment: "pickup" as const };
    expect(applyAction(pickup, "mark_ready", "roastery", now)).toBe("ready");
    expect(allowedActions({ ...pickup, status: "ready" }, "roastery", now)).toEqual([
      "none_left",
      "hand_over",
    ]);
  });

  it("a box that never left cannot be turned into a pickup after the cutoff", () => {
    const now = at("2027-04-20T12:00:00-05:00");
    expect(allowedActions(order({ status: "roasted", fulfillment: "shipping" }), "customer", now)).toEqual(
      [],
    );
  });

  it("a bag that was roasted before it was sold: free to cancel until the shop has put it aside", () => {
    const now = at("2027-04-15T12:00:00-05:00");
    const bag = order({ changeUntil: null });
    expect(allowedActions(bag, "customer", now)).toEqual(["change", "cancel", "say_got_it", "ship_instead"]);
    // Or there is none, although the page has sold one.
    expect(allowedActions(bag, "roastery", now)).toEqual([
      "cannot_make",
      "none_left",
      "mark_ready",
      "hand_over",
    ]);
    expect(applyAction(bag, "move_roast", "us", now)).toBe("placed");
    expect(allowedActions({ ...bag, status: "ready" }, "customer", now)).toEqual([
      "extend_hold",
      "say_got_it",
      "ship_instead",
    ]);
  });

  it("an order for the next roast shows no 'ready' and no 'hand over' before orders close", () => {
    const now = at("2027-04-15T12:00:00-05:00");
    expect(allowedActions(order(), "roastery", now)).toEqual(["roast", "move_roast", "cannot_make"]);
  });

  it("somebody forgot to press a button: the bag that is handed over is still handed over", () => {
    const now = at("2027-04-21T10:42:00-05:00");
    for (const status of ["scheduled", "roasted", "ready"] as const) {
      expect(applyAction(order({ status }), "hand_over", "roastery", now)).toBe("fulfilled");
    }
  });

  it("an order is nobody's business until it is paid, and only the payment makes it real", () => {
    const now = at("2027-04-15T09:12:00-05:00");
    const draft = order({ status: "draft" });
    expect(allowedActions(draft, "customer", now)).toEqual([]);
    expect(allowedActions(draft, "roastery", now)).toEqual([]);
    expect(allowedActions(draft, "us", now)).toEqual([]);
    expect(applyAction(draft, "pay", "clock", now)).toBe("placed");
    expect(() => applyAction(order(), "pay", "clock", now)).toThrow(ActionNotAllowed);
  });

  it("a ready bag goes in the mail without a roast, and so does a pickup that became a parcel", () => {
    const now = at("2027-04-21T12:00:00-05:00");
    for (const status of ["placed", "scheduled", "roasted", "ready"] as const) {
      // Nobody reads "Come by" about a bag that comes to them.
      const then = status === "ready" ? "roasted" : status;
      expect(applyAction(order({ status }), "ship_instead", "customer", now)).toBe(then);
      expect(applyAction(order({ status, fulfillment: "shipping" }), "scan", "clock", now)).toBe("shipped");
    }
  });

  it("a new bag can come from the shelf instead of the roast, and no other order can", () => {
    const now = at("2027-04-19T19:00:00-05:00");
    const newBag = order({ isNewBag: true, changeUntil: at("2027-04-22T18:00:00-05:00") });
    expect(allowedActions(order({ changeUntil: newBag.changeUntil }), "roastery", now)).not.toContain(
      "from_shelf",
    );
    expect(allowedActions(newBag, "customer", now)).not.toContain("from_shelf");
    expect(applyAction(newBag, "from_shelf", "roastery", now)).toBe("placed");
    expect(applyAction({ ...newBag, status: "scheduled" }, "from_shelf", "roastery", now)).toBe("placed");
    // From now on it waits for no roast: set aside, or scanned.
    const onTheShelf = { ...newBag, changeUntil: null };
    expect(applyAction(onTheShelf, "mark_ready", "roastery", now)).toBe("ready");
    expect(applyAction({ ...onTheShelf, fulfillment: "shipping" }, "scan", "clock", now)).toBe("shipped");
    expect(allowedActions(onTheShelf, "roastery", now)).not.toContain("from_shelf");
  });

  it("nobody came for seven days: the shop is paid, and the bag can be mailed once for seven more", () => {
    const closed = applyAction(
      order({ status: "ready" }),
      "expire_hold",
      "clock",
      at("2027-04-28T15:00:00-05:00"),
    );
    expect(closed).toBe("expired");
    const late = order({ status: "expired", statusSince: at("2027-04-28T15:00:00-05:00") });
    expect(allowedActions(late, "customer", at("2027-05-05T15:00:00-05:00"))).toEqual([
      "say_got_it",
      "ship_instead",
    ]);
    expect(allowedActions(late, "customer", at("2027-05-05T15:00:01-05:00"))).toEqual([]);
    // They may also just come, as long as the shop still has to keep it.
    expect(applyAction(late, "hand_over", "roastery", at("2027-05-01T10:00:00-05:00"))).toBe("fulfilled");
    expect(allowedActions(late, "roastery", at("2027-05-05T15:00:01-05:00"))).toEqual([]);
    // Once: after that it is a parcel, and the offer is gone.
    const parcel = { ...late, fulfillment: "shipping" as const };
    expect(allowedActions(parcel, "customer", at("2027-04-29T10:00:00-05:00"))).toEqual([]);
    expect(applyAction(parcel, "scan", "clock", at("2027-04-29T10:00:00-05:00"))).toBe("shipped");
  });

  it("a gift without an address: nothing is roasted, nothing leaves, and it can always be cancelled", () => {
    const gift = order({ fulfillment: "shipping", waitsForAddress: true });
    const before = at("2027-04-19T17:00:00-05:00");
    const after = at("2027-04-19T18:01:00-05:00");
    expect(allowedActions(gift, "customer", before)).toEqual(["change", "cancel"]);
    expect(allowedActions(gift, "customer", after)).toEqual(["cancel"]);
    expect(allowedActions(gift, "clock", after)).toEqual([]);
    expect(allowedActions(gift, "roastery", after)).toEqual(["move_roast", "cannot_make"]);
    // Once somebody has said where it goes, it is an order like every other one.
    expect(allowedActions({ ...gift, waitsForAddress: false }, "clock", after)).toContain("close_roast");
    expect(allowedActions({ ...gift, waitsForAddress: false }, "customer", after)).toEqual([]);
  });

  it("money back for one of two bags does not end the order", () => {
    const now = at("2027-04-21T12:00:00-05:00");
    const ready = order({ status: "ready" });
    expect(applyAction(ready, "refund_part", "us", now)).toBe("ready");
    expect(applyAction(ready, "refund", "us", now)).toBe("refunded");
    expect(allowedActions(ready, "roastery", now)).toEqual(["none_left", "hand_over"]);
  });

  it("only we can give money back after the cutoff", () => {
    const now = at("2027-04-20T12:00:00-05:00");
    expect(allowedActions(order({ status: "roasted" }), "us", now)).toContain("refund");
    expect(allowedActions(order({ status: "roasted" }), "customer", now)).not.toContain("refund");
    expect(allowedActions(order({ status: "roasted" }), "roastery", now)).not.toContain("refund");
  });

  it("nothing happens to an order that is over", () => {
    const now = at("2027-05-20T12:00:00-05:00");
    for (const status of ["cancelled", "refunded"] as const) {
      for (const actor of ["customer", "roastery", "us", "clock"] as const) {
        expect(allowedActions(order({ status }), actor, now)).toEqual([]);
      }
    }
  });

  it("every status except the last ones has a way forward", () => {
    for (const status of ["draft", "placed", "scheduled", "roasted", "ready", "shipped"] as const) {
      expect(RULES.some((r) => r.from.includes(status) && r.to !== "same" && r.action !== "refund")).toBe(
        true,
      );
    }
  });
});
