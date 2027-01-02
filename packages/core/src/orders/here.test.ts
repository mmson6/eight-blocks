import { describe, expect, it } from "vitest";
import { type ArrivalNow, HERE, hereState, isAtTheCounter } from "./here";
import type { OrderState } from "./transitions";

const at = (minutes: number, seconds = 0) => new Date(Date.UTC(2027, 3, 21, 15, 12 + minutes, seconds));
const rang: ArrivalNow = {
  kind: "counter",
  rangAt: at(0),
  seenAt: null,
  opensAt: null,
  endedAt: null,
  endedHow: null,
};

describe("I am here", () => {
  it("says what the shop knows, and nothing more", () => {
    expect(hereState(null, true, at(0))).toBe("quiet");
    expect(hereState(rang, true, at(1))).toBe("told");
    expect(hereState({ ...rang, seenAt: at(1) }, true, at(2))).toBe("seen");
    expect(hereState({ ...rang, seenAt: at(1), endedAt: at(3), endedHow: "done" }, true, at(300))).toBe(
      "done",
    );
  });

  it("asks for the name when nobody taps, when nobody comes, and when no screen can ring", () => {
    expect(hereState(rang, false, at(0, 5))).toBe("say_name");
    expect(hereState(rang, true, at(3, 1))).toBe("say_name");
    expect(hereState({ ...rang, seenAt: at(1) }, true, at(4))).toBe("seen");
    expect(hereState({ ...rang, seenAt: at(1) }, true, at(4, 1))).toBe("say_name");
  });

  it("counts at a closed door from the moment that the shop has named", () => {
    const door = { ...rang, kind: "door", seenAt: at(1), opensAt: at(6) } as const;
    expect(hereState(door, true, at(5))).toBe("opens_soon");
    expect(hereState(door, true, at(9))).toBe("opens_soon");
    expect(hereState(door, true, at(9, 1))).toBe("say_name");
  });

  it("is forgotten after twenty minutes", () => {
    expect(hereState(rang, true, at(20, 1))).toBe("quiet");
    const early = { ...rang, endedAt: at(2), endedHow: "not_here" } as const;
    expect(hereState(early, true, at(10))).toBe("not_here");
    expect(hereState(early, true, at(2 + HERE.overAfter / 60_000, 1))).toBe("quiet");
    expect(hereState({ ...rang, endedAt: at(3), endedHow: "closed" }, true, at(4))).toBe("closed");
  });

  it("is for a bag that is there: on the shelf, just bought, or kept after its seven days", () => {
    const order = (o: Partial<OrderState>): OrderState => ({
      status: "ready",
      fulfillment: "pickup",
      changeUntil: at(-3000),
      statusSince: at(-60),
      ...o,
    });
    expect(isAtTheCounter(order({}), at(0))).toBe(true);
    expect(isAtTheCounter(order({ status: "placed", changeUntil: null }), at(0))).toBe(true);
    // Nobody can find it, and she is choosing what she wants instead.
    const missing = order({ status: "placed", changeUntil: null, isMissing: true });
    expect(isAtTheCounter(missing, at(0))).toBe(false);
    expect(isAtTheCounter(order({ status: "placed" }), at(0))).toBe(false);
    expect(isAtTheCounter(order({ status: "roasted" }), at(0))).toBe(false);
    expect(isAtTheCounter(order({ status: "expired" }), at(6 * 1440))).toBe(true);
    expect(isAtTheCounter(order({ status: "expired" }), at(7 * 1440))).toBe(false);
    expect(isAtTheCounter(order({ fulfillment: "shipping" }), at(0))).toBe(false);
  });
});
