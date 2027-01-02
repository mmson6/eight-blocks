import type { PackBag } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { peopleFor, whoHears, whoMoves } from "./who-hears";

const bag = (number: string, product: string, more: Partial<PackBag> = {}) =>
  ({
    number,
    name: number,
    called: number,
    person: number,
    product,
    roasted: false,
    waitsFor: null,
    alsoFrom: null,
    asked: false,
    ...more,
  }) as PackBag;
const [guji, rwanda] = [{ id: "guji" }, { id: "rwanda" }];

describe("who hears that it is roasted", () => {
  const plan = {
    bagsToPack: [
      bag("Dana", "guji"),
      bag("Owen", "guji"),
      bag("Owen", "rwanda"),
      bag("Elena", "guji", { waitsFor: "2027-04-22" }),
    ],
  };
  const names = (done: { id: string }[]) => whoHears(plan, done).map((p) => p.name);

  it("is everybody who has all of their bags then", () => {
    expect(names([guji, rwanda])).toEqual(["Dana", "Owen"]);
  });
  it("is nobody with a bag that is still missing", () => {
    expect(names([guji])).toEqual(["Dana"]);
    expect(names([rwanda])).toEqual([]);
  });
  it("is nobody whom we have asked what they want instead of another bag", () => {
    const asked = { bagsToPack: [bag("Dana", "guji"), bag("Owen", "guji", { asked: true })] };
    expect(whoHears(asked, [guji]).map((p) => p.name)).toEqual(["Dana"]);
  });
  it("and still each of them waits for a bag of it", () => {
    expect(peopleFor(plan, [guji]).map((p) => p.name)).toEqual(["Dana", "Owen", "Elena"]);
  });
  it("and of another day: not whoever waits for a later roast anyway", () => {
    const moved = (to: string | null) => whoMoves(plan.bagsToPack.slice(2), to).map((b) => b.name);
    expect(moved("2027-04-21")).toEqual(["Owen"]);
    expect(moved("2027-04-22")).toEqual(["Owen"]);
    expect(moved("2027-04-23")).toEqual(["Owen", "Elena"]);
    // Called off: each of them says what they want instead.
    expect(moved(null)).toEqual(["Owen", "Elena"]);
  });
  it("counts a bag that is roasted already", () => {
    const half = { bagsToPack: [bag("Owen", "guji", { roasted: true }), bag("Owen", "rwanda")] };
    expect(whoHears(half, [rwanda]).map((p) => p.name)).toEqual(["Owen"]);
  });
});
