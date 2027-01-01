import type { Order } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { starOf } from "./star";
import { linesOfName, stepsOf, waysToPay } from "./words";

describe("a name at the counter", () => {
  it("stands below each other", () => {
    expect(linesOfName("Dana Kim")).toEqual(["Dana", "Kim"]);
    expect(linesOfName("  Al   Bo ")).toEqual(["Al", "Bo"]);
    expect(linesOfName("Dana")).toEqual(["Dana"]);
  });

  it("puts short words beside each other, and goes on after a hyphen", () => {
    expect(linesOfName("Juan Carlos de la Cruz Rodriguez")).toEqual([
      "Juan",
      "Carlos de",
      "la Cruz",
      "Rodriguez",
    ]);
    expect(linesOfName("Maria-Fernanda Konstantinopoulos-Wolfeschlegel")).toEqual([
      "Maria-Fernanda",
      "Konstantinopoulos-",
      "Wolfeschlegel",
    ]);
  });
});

describe("a box that is late", () => {
  const order = (more: object): Order =>
    ({
      number: "EB-1042",
      status: "roasted",
      late: "on_time",
      get: "shipping",
      today: "2027-04-22",
      shop: { name: "Blue Door Roasters", timeZone: "America/Chicago" },
      items: [{ id: "a", name: "Ethiopia Guji Hambela", quantity: 1 }],
      gift: null,
      choice: null,
      stops: [],
      problems: [],
      refunds: [],
      newBags: [],
      placedAt: "2027-04-18T15:00:00Z",
      roastOn: "2027-04-20",
      roastedOn: "2027-04-20",
      roastedAt: "2027-04-20T15:20:00Z",
      arrives: { from: "2027-04-23", until: "2027-04-24" },
      shippedAt: null,
      gotItAt: null,
      box: null,
      promises: { lateDays: 3 },
      ...more,
    }) as unknown as Order;
  const says = (more: object) => {
    const s = starOf(order(more));
    return [s.over, s.day ?? s.title, s.aside?.title, s.aside?.text, s.text];
  };

  it("says no day once it should have left, and nobody has it", () => {
    expect(says({})).toEqual([
      "Roasted Tuesday",
      "23",
      "It is being packed",
      "Arrives Apr 23 to 24",
      undefined,
    ]);
    const missed = { late: "late", arrives: null };
    expect(says(missed)).toEqual([
      "A little late",
      "It has not left yet.",
      undefined,
      undefined,
      "Blue Door should have given it to the mail by now. We asked them, and you get a notice the moment it leaves.",
    ]);
    expect(stepsOf(order(missed)).at(-1)).toMatchObject({ detail: "A few days after that" });
  });

  it("says who was late: the shop, or the mail", () => {
    const left = { status: "shipped", shippedAt: "2027-04-22T22:00:00Z" };
    const box = { status: "late", tracking: "9400", news: null, newsAt: null, expectedOn: "2027-04-26" };
    expect(says({ ...left, box: { ...box, leftLate: true } })).toEqual([
      "Two days late",
      "26",
      "Now Monday",
      "We had said Saturday",
      "Blue Door gave it to the mail later than planned. The coffee is fine. It rests for a week after roasting anyway. If it is not here by Tue, Apr 27, you choose: a new bag or your money back.",
    ]);
    expect(says({ ...left, box: { ...box, leftLate: false } }).slice(3)).toEqual([
      "USPS moved it from Saturday",
      "The coffee is fine. It rests for a week after roasting anyway. If it is not here by Tue, Apr 27, you choose: a new bag or your money back.",
    ]);
  });
});

describe("how to pay", () => {
  it("names the wallet only where somebody has set it up", () => {
    expect(waysToPay("Google Pay")).toBe("Google Pay or a card");
    expect(waysToPay(null)).toBe("A card");
  });
});
