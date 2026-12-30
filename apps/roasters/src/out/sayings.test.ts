import { describe, expect, it } from "vitest";
import { roastSpoken, waitsSpoken } from "./sayings";
import type { CountSays, RoastSays } from "./turns";

const roast = (more: Partial<RoastSays> = {}): RoastSays => ({
  shop: "Blue Door",
  asOf: "8:05",
  title: "Roast today",
  opens: "",
  big: "32.2",
  unit: "lb",
  line: "0 of 7 batches",
  isMoney: false,
  done: 0,
  of: 7,
  few: ["7", "batches"],
  coffees: [
    { name: "Honduras Marcala", color: "#fff", says: "4 × 4.9 lb" },
    { name: "Ethiopia Guji Hambela", color: "#fff", says: "2 × 4.7 lb" },
    { name: "Rwanda Nyamasheke", color: "#fff", says: "1 × 3.4 lb" },
  ],
  ...more,
});
const shelf = (big: string, line: string): CountSays => ({
  shop: "Blue Door",
  asOf: "8:05",
  title: "On the shelf",
  opens: "",
  big,
  unit: "",
  line,
  isMoney: false,
});

describe("what Siri says to somebody with hands full of beans", () => {
  it("the roast of today, and where to begin", () => {
    expect(roastSpoken(roast())).toBe(
      "Three coffees, 32.2 pounds of green. Start with Honduras Marcala: 4 times 4.9.",
    );
    expect(roastSpoken(roast({ done: 2 }))).toContain("2 of 7 batches are done.");
    expect(
      roastSpoken(roast({ title: "Roasted", big: "1", unit: "bag", line: "to pack", coffees: [] })),
    ).toBe("It is roasted. 1 bag waits to be packed.");
    expect(
      roastSpoken(
        roast({ title: "Roast Thursday", big: "2", unit: "bags", line: "Orders are closed", coffees: [] }),
      ),
    ).toBe("Roast Thursday: 2 bags so far. Orders are closed.");
    expect(roastSpoken(roast({ big: "–", line: "Open the app once", coffees: [] }))).toBe(
      "Please open the app once.",
    );
  });
  it("who has a bag on the shelf", () => {
    expect(waitsSpoken(shelf("2", "Marcus and Nina"))).toBe(
      "Two people have a bag on the shelf: Marcus and Nina.",
    );
    expect(waitsSpoken(shelf("1", "Marcus"))).toBe("One person has a bag on the shelf: Marcus.");
    expect(waitsSpoken(shelf("0", "Nobody waits"))).toBe("Nobody waits. The shelf is empty.");
  });
});
