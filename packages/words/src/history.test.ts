import { describe, expect, it } from "vitest";
import { byWhom, handedBy, shopHistory, whoTapped } from "./history";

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
      { status: "fulfilled", get: "pickup", today: "2027-04-21", roastOn: null, history: [h] },
      "America/Chicago",
    );
    expect(step?.detail).toMatch(/, by Ana, by name$/);
  });
});
