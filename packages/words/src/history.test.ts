import type { OrderNow } from "@eightblocks/core/live";
import { describe, expect, it } from "vitest";
import { byWhom, handedBy, shopHistory, whoTapped } from "./history";

const THEIRS: OrderNow = { is: "with_them", at: new Date("2027-04-21T15:14:00Z") };
const LATER: OrderNow = { is: "in_a_roast", on: "2027-04-22", isOver: false, isOpen: true };
const OVER: OrderNow = { is: "refunded", bag: null };
const READY: OrderNow = { is: "ready", isLastDay: false };

describe("who did it", () => {
  it("a first name stays a name, and a tablet of the shop is a place", () => {
    expect(byWhom("Jamie")).toBe("by Jamie");
    expect(byWhom("Counter")).toBe("at the counter");
    expect(byWhom("Counter 2")).toBe("at the counter");
    expect(byWhom("Packing table")).toBe("at the packing table");
    expect(whoTapped("Roaster")).toBe("Somebody beside the roaster");
    expect(whoTapped("Ana")).toBe("Ana");
  });

  it("says it alone, and in the middle of a line", () => {
    const h = {
      what: "handed_over",
      at: "2027-04-21T15:14:00Z",
      by: "Ana",
      proof: "name",
      note: null,
    } as const;
    expect(handedBy(h)).toBe("By Ana, by name");
    expect(handedBy({ ...h, by: "Counter", proof: "qr" })).toBe("At the counter, by QR code");
    const [step] = shopHistory(
      { state: THEIRS, get: "pickup", today: "2027-04-21", roastOn: null, history: [h] },
      "America/Chicago",
    );
    expect(step?.detail).toMatch(/, by Ana, by name$/);
  });
});

describe("what happened, as the shop reads it", () => {
  const zone = "America/Chicago";
  const today = "2027-04-21";
  type Story = Parameters<typeof shopHistory>[0];
  const h = (what: string, at: string, more: object = {}) =>
    ({
      what,
      at: `2027-04-${at}:00Z`,
      by: null,
      proof: null,
      note: null,
      ...more,
    }) as Story["history"][number];
  const names = (o: Partial<Story>) =>
    shopHistory({ state: LATER, get: "pickup", today, roastOn: null, history: [], ...o }, zone).map(
      (s) => `${s.name}${s.state === "done" ? "" : s.state === "next" ? " …" : " (later)"}`,
    );

  it("says once what two lines of the same moment mean", () => {
    // Nobody could find the bag: the shop said it, and with it that it cannot make it.
    const none = h("counter", "21T15:20", { note: "none_left:not_found", by: "Ana" });
    const cannot = h("shop_answered", "21T15:20", { note: "cannot_make", by: "Ana" });
    expect(names({ state: OVER, history: [none, cannot] })).toEqual(["Nobody could find the bag"]);
    expect(names({ state: OVER, history: [cannot] })).toEqual(["You could not make it"]);
    // A report that ends with money, and the money itself.
    const story = [
      h("problem_reported", "21T15:00", { note: "stale" }),
      h("problem_decided", "21T15:00", { note: "refund" }),
      h("refunded", "21T15:00"),
      h("refunded", "21T15:00"),
    ];
    expect(names({ state: THEIRS, history: story }).slice(1)).toEqual(["Money went back"]);
  });

  it("names whoever did something, and says so when nobody did", () => {
    const changed = (by: string | null) => h("changed", "21T15:00", { note: "pickup_instead", by });
    expect(names({ state: OVER, history: [changed("customer")] })).toEqual(["They pick it up instead"]);
    expect(names({ state: OVER, history: [changed(null)] })).toEqual([
      "Nobody answered, so it waits for them here",
    ]);
  });

  it("the rest of an order goes on, and another coffee is no other roast", () => {
    expect(names({ state: THEIRS, history: [h("roasted", "20T18:00", { note: "the_rest" })] })).toEqual([
      "The rest of it is here already",
    ]);
    expect(names({ state: THEIRS, history: [h("moved", "20T18:00", { note: "swap" })] })).toEqual([
      "They chose another coffee",
    ]);
  });

  it("names nothing that nobody knows yet", () => {
    const roastOn = "2027-04-22";
    expect(names({ roastOn })).toEqual(["Roast …", "Ready (later)", "Handed over (later)"]);
    const asks = { kind: "cannot_make", answerBy: "2027-04-22T23:00:00Z" };
    expect(names({ roastOn, asks })).toEqual(["They choose …"]);
    const gift = { state: { is: "waits_for_address" }, get: "shipping", gift: { to: "Min Park" } } as const;
    expect(names({ roastOn, ...gift })).toEqual(["Min says where it goes …"]);
    const stays = { is: "stays_in_shop", isTold: true } as const;
    expect(names({ state: stays, items: [{ stopped: true }] })).toEqual(["They choose …"]);
    expect(names({ state: READY, items: [{ stopped: true }, { stopped: false }] })).toEqual([
      "Handed over …",
    ]);
  });

  it("the last label counts", () => {
    const [printed, back] = [h("label_printed", "20T19:00"), h("returned", "21T15:00")];
    const box = { get: "shipping", state: { is: "roasted" } } as const;
    expect(names({ ...box, history: [printed] })).toEqual([
      "Label printed",
      "USPS has it …",
      "Delivered (later)",
    ]);
    expect(names({ ...box, history: [printed, back] }).slice(2)[0]).toBe("Label …");
  });
});
