import { describe, expect, it } from "vitest";
import type { LineHere } from "../taps/after";
import { badgeOf, byPerson, foundPeople, inOrder, sharedNames, withTheirOthers } from "./people";

const WAITS = { is: "in_a_roast", on: "2027-04-22", isOver: false, isOpen: true } as const;
const line = (called: string, more: Partial<LineHere> = {}): LineHere =>
  ({
    number: `EB-${called}`,
    called,
    person: called.trim().toLowerCase(),
    name: called,
    state: { is: "ready", isLastDay: false },
    holdUntil: null,
    ...more,
  }) as LineHere;

describe("who stands on the shelf", () => {
  it("puts two orders of one person on one card", () => {
    const people = byPerson([
      line("Owen Lund", { number: "1" }),
      line("owen lund ", { number: "2" }),
      line("Sam Ortiz"),
    ]);
    expect(people.map((p) => p.lines.length)).toEqual([2, 1]);
  });
  it("keeps two people with the same name apart, and two names of one person", () => {
    const people = byPerson([
      line("Ana Adler", { number: "1", person: "a" }),
      line("Ana Adler", { number: "2", person: "b" }),
      line("Theo Adler", { number: "3", person: "a" }),
    ]);
    expect(people.map((p) => [p.called, p.lines.length])).toEqual([
      ["Ana Adler", 1],
      ["Ana Adler", 1],
      ["Theo Adler", 1],
    ]);
    expect([...sharedNames(people)]).toEqual(["ana"]);
  });
  it("finds the two bags of one person at once, and an order that waits for its roast by itself", () => {
    const found = foundPeople([
      line("Owen Lund", { number: "1" }),
      line("Owen Lund", { number: "2", state: WAITS }),
      line("Owen Lund", { number: "3" }),
      line("Owen Reed", { number: "4", state: WAITS }),
    ]);
    expect(found.map((p) => p.lines.map((l) => l.number))).toEqual([["1", "3"], ["2"], ["4"]]);
    expect(new Set(found.map((p) => p.key)).size).toBe(3);
  });
  it("whoever shows the code of one bag takes their others along, and a friend does not", () => {
    const [one, two] = [line("Dana Kim", { number: "1" }), line("Dana Kim", { number: "2" })];
    const more = [
      line("Dana Kim", { number: "3", state: { is: "roasted" } }),
      line("Dana Kim", { number: "4", person: "another" }),
      line("Dana Kim", { number: "5", friend: true }),
      line("Dana Kim", { number: "6", here: { what: "handed", at: "", isSent: false } }),
    ];
    expect(withTheirOthers([one, two, ...more], "1")).toEqual(["1", "2"]);
    expect(withTheirOthers([one, two, ...more], "5")).toEqual(["5"]);
    expect(withTheirOthers([one], "9")).toEqual(["9"]);
  });
  it("knows which first names more than one of them has", () => {
    const names = sharedNames([{ called: "Dana Kim" }, { called: "dana Webb" }, { called: "Owen Lund" }]);
    expect([...names]).toEqual(["dana"]);
    expect(sharedNames([{ called: "Dana Kim" }]).size).toBe(0);
  });
  it("stands from A to Z", () => {
    expect(
      [{ name: "Priya N." }, { name: "élodie B." }, { name: "Dana W." }].sort(inOrder).map((x) => x.name),
    ).toEqual(["Dana W.", "élodie B.", "Priya N."]);
  });
});

describe("the one word about a bag", () => {
  const today = "2027-04-21";
  it("says what matters most", () => {
    expect(badgeOf(line("Dana"), today)).toBeNull();
    expect(
      badgeOf(
        line("Dana", { stopped: true, isGift: true, state: { is: "stays_in_shop", isTold: true } }),
        today,
      )?.says,
    ).toBe("Stopped");
    // One of two coffees was stopped, and the other one goes over the counter.
    expect(badgeOf(line("Dana", { stopped: true }), today)?.says).toBe("Not all of it");
    expect(badgeOf(line("Dana", { isGift: true, state: { is: "waits_for_address" } }), today)?.says).toBe(
      "Waits for an address",
    );
  });
  it("names the last day only when it is near", () => {
    expect(badgeOf(line("Dana", { holdUntil: "2027-04-21" }), today)?.says).toBe("Last day");
    expect(badgeOf(line("Dana", { holdUntil: "2027-04-23" }), today)?.says).toBe("Last day Fri");
    expect(badgeOf(line("Dana", { holdUntil: "2027-04-24" }), today)).toBeNull();
    expect(
      badgeOf(
        line("Dana", { state: { is: "still_there", until: "2027-04-25" }, holdUntil: "2027-04-18" }),
        today,
      )?.says,
    ).toBe("Since Apr 18");
  });
});
