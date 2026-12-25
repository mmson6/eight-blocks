import { describe, expect, it } from "vitest";
import { type OrderPlan, overdue } from "./overdue";
import type { OrderStatus } from "./transitions";

// Dana's Guji: roasts Tue, Apr 20, ready Wed, Apr 21, 10:00 am. Chicago is five hours behind UTC then.
const at = (day: number, hour: number) => new Date(Date.UTC(2027, 3, day, hour + 5));
const guji = (status: OrderStatus): OrderPlan => ({
  status,
  askIfRoastedAt: at(20, 18),
  promisedAt: at(21, 10),
});
const when = (status: OrderStatus, now: Date) => overdue(guji(status), 24, now);

describe("when the shop does not press", () => {
  it("nothing happens before six in the evening of the roast day", () => {
    expect(when("scheduled", at(20, 17))).toBe("on_time");
  });
  it("then the shop is asked, and the customer hears nothing yet", () => {
    expect(when("scheduled", at(20, 18))).toBe("ask_shop");
    expect(when("roasted", at(20, 18))).toBe("on_time");
  });
  it("from the promised hour on the page tells the truth", () => {
    expect(when("scheduled", at(21, 10))).toBe("late");
    expect(when("roasted", at(21, 10))).toBe("late");
  });
  it("a day later the customer chooses", () => {
    expect(when("roasted", at(22, 9))).toBe("late");
    expect(when("roasted", at(22, 10))).toBe("customer_chooses");
  });
  it("a bag that was ready when it was sold has no roast to ask about", () => {
    const plan: OrderPlan = { status: "placed", askIfRoastedAt: null, promisedAt: at(21, 10) };
    expect(overdue(plan, 24, at(20, 20))).toBe("on_time");
    expect(overdue(plan, 24, at(21, 11))).toBe("late");
  });
  it("an order that is on its shelf, on its way or over is never late", () => {
    for (const s of ["ready", "shipped", "fulfilled", "expired", "cancelled", "refunded", "draft"] as const) {
      expect(when(s, at(29, 10)), s).toBe("on_time");
    }
  });
});
