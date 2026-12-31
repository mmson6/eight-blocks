import { describe, expect, it } from "vitest";
import { cafesBefore, keepHere, keepItHere, missingNow, stopServing, whyEnded } from "./wholesale";

// A coffee for a café does not come, or nobody should serve it (docs/WHOLESALE.md, parts 5 and 6). Today is Friday, April 23, 2027.

const today = "2027-04-23";
const house = { kind: "safety" as const, coffee: "House Espresso", roastedOn: "2027-04-22" };

describe("a stopped roast at a café", () => {
  it("tells them what to do with it, and how they find it", () => {
    expect(stopServing(house, today)).toEqual({
      title: "Do not serve the House Espresso",
      text: "It is about the one roasted Thu, Apr 22. The date is on the bag.",
    });
    expect(stopServing({ ...house, kind: "quality" }, today).title).toBe(
      "Please put the House Espresso aside",
    );
  });

  it("tells the shop why it stays here, and what happens with the rest", () => {
    const says = (more: object) =>
      keepItHere({ stopped: [house], company: "Café Luz", hasRest: false, today, ...more }).text;
    expect(says({})).toBe(
      "The House Espresso roasted Thu, Apr 22 was stopped. Nobody should drink it. We tell Café Luz, and take it out of this order.",
    );
    expect(says({ hasRest: true })).toContain("Then the rest can go.");
    expect(says({ stopped: [house, { ...house, coffee: "Brazil" }] })).toContain(
      "The House Espresso roasted Thu, Apr 22 and the Brazil roasted Thu, Apr 22 were stopped.",
    );
    expect(keepHere(["House Espresso", "Brazil"])).toBe(
      "Keep it here. House Espresso and Brazil were stopped",
    );
  });

  it("says before the stop who has it, and who still waits for it", () => {
    expect(cafesBefore({ has: ["Café Luz"], all: ["Café Luz", "Oak Table"] })).toEqual({
      title: "Café Luz has it",
      text: "Call them first: they pour it all day. It comes off their invoice by itself. What Oak Table has ordered stays here, and we tell them.",
    });
    expect(cafesBefore({ has: [], all: ["Café Luz", "Oak Table"] }).title).toBe(
      "Café Luz and Oak Table wait for it",
    );
  });
});

describe("a regular order without its coffee", () => {
  it("names what is sold out, and what does not come back", () => {
    expect(missingNow({ soldOut: [], over: [] })).toBeNull();
    expect(missingNow({ soldOut: ["Brazil"], over: ["Guji", "Rwanda"] })).toBe(
      "Brazil is sold out at the moment, and left out until it comes back. Guji and Rwanda are not for sale anymore.",
    );
  });

  it("says why an order ended, in our words or in theirs", () => {
    expect(whyEnded("gone")).toBe("The coffee is not for sale anymore.");
    expect(whyEnded("Our grinder is broken.")).toBe("“Our grinder is broken.”");
    expect(whyEnded(null)).toBeNull();
  });
});
