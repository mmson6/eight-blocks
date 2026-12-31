import { describe, expect, it } from "vitest";
import { CHOICES, type ChoiceKind, returnOptions, whenSilent } from "./choices";

const kinds = Object.keys(CHOICES) as ChoiceKind[];

describe("when the customer decides", () => {
  it("saying nothing is always one of the offered ways", () => {
    for (const kind of kinds) expect(CHOICES[kind].options, kind).toContain(CHOICES[kind].withoutAnswer);
  });
  it("whoever did nothing wrong can have the money back", () => {
    for (const kind of kinds.filter((k) => k !== "returned"))
      expect(CHOICES[kind].options, kind).toContain("refund");
    expect(returnOptions({ pickup: true, ships: true }, true)).toEqual(["ship", "pick_up", "refund"]);
  });
  it("a wrong address means new postage or a walk, not a refund", () => {
    expect(returnOptions({ pickup: true, ships: true }, false)).toEqual(["ship", "pick_up"]);
  });
  it("nobody picks anything up at a shop without a counter", () => {
    const options = returnOptions({ pickup: false, ships: true }, false);
    expect(options).toEqual(["ship", "refund"]);
    expect(whenSilent("returned", { asked: [], options })).toBe("refund");
    // It does not mail anything anymore, and has a counter.
    expect(returnOptions({ pickup: true, ships: false }, false)).toEqual(["pick_up"]);
  });
  it("money goes back by itself only for a coffee that cannot be made", () => {
    expect(kinds.filter((kind) => CHOICES[kind].withoutAnswer === "refund")).toEqual(["cannot_make"]);
  });
  it("the first time, silence means what the table says", () => {
    for (const kind of kinds) expect(whenSilent(kind), kind).toBe(CHOICES[kind].withoutAnswer);
    expect(whenSilent("moved", { asked: ["late", "shop_closed"], daysLater: 30 })).toBe("new_day");
  });
  it("a second delay is never a silent yes: the money goes back", () => {
    expect(whenSilent("moved", { asked: ["moved"] })).toBe("refund");
    expect(whenSilent("not_ready", { asked: ["moved"] })).toBe("refund");
    expect(whenSilent("moved", { asked: ["not_ready"] })).toBe("refund");
    expect(whenSilent("moved", { asked: [], daysLater: 31 })).toBe("refund");
    for (const kind of kinds.filter((k) => k !== "returned")) {
      expect(whenSilent(kind, { asked: [kind] }), kind).toBe("refund");
    }
  });
  it("a box with a wrong address waits at the shop, however often it comes back", () => {
    expect(whenSilent("returned", { asked: ["returned"] })).toBe("pick_up");
  });
});
