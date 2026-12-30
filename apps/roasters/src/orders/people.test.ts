import { describe, expect, it } from "vitest";
import type { LineHere } from "../taps/after";
import { badgeOf, byPerson, inOrder, sharedNames } from "./people";

const line = (called: string, more: Partial<LineHere> = {}): LineHere =>
  ({
    number: `EB-${called}`,
    called,
    person: called.trim().toLowerCase(),
    name: called,
    status: "ready",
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
    expect(badgeOf(line("Dana", { stopped: true, gift: "waits" } as Partial<LineHere>), today)?.says).toBe(
      "Stopped",
    );
    expect(badgeOf(line("Dana", { gift: "waits" } as Partial<LineHere>), today)?.says).toBe(
      "Waits for an address",
    );
  });
  it("names the last day only when it is near", () => {
    expect(badgeOf(line("Dana", { holdUntil: "2027-04-21" }), today)?.says).toBe("Last day");
    expect(badgeOf(line("Dana", { holdUntil: "2027-04-23" }), today)?.says).toBe("Last day Fri");
    expect(badgeOf(line("Dana", { holdUntil: "2027-04-24" }), today)).toBeNull();
    expect(badgeOf(line("Dana", { status: "expired", holdUntil: "2027-04-18" }), today)?.says).toBe(
      "Since Apr 18",
    );
  });
});
