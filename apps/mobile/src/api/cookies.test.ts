import { describe, expect, it, vi } from "vitest";

vi.mock("../platform/secret", () => ({ secret: { get: () => null, set: () => undefined } }));
const { jarAfter, lineOf } = await import("./cookies");

const NOW = Date.parse("2027-04-15T14:12:00Z");
const TWO =
  "eb.session_token=abc.def%3D; Max-Age=2592000; Path=/; Expires=Sat, 15 May 2027 14:12:00 GMT; HttpOnly; Secure; SameSite=Lax, " +
  "eb_guest=c1.c2.sig; Path=/; Expires=Thu, 14 Oct 2027 14:12:00 GMT; HttpOnly";

describe("the cookies of the app", () => {
  it("takes two out of one line, although there is a comma in each date", () => {
    const jar = jarAfter({}, TWO, NOW);
    expect(Object.keys(jar)).toEqual(["eb.session_token", "eb_guest"]);
    expect(lineOf(jar, NOW)).toBe("eb.session_token=abc.def%3D; eb_guest=c1.c2.sig");
  });

  it("sends one no longer when its time is over, and forgets one that is taken back", () => {
    const jar = jarAfter({}, TWO, NOW);
    expect(lineOf(jar, Date.parse("2027-06-01T00:00:00Z"))).toBe("eb_guest=c1.c2.sig");
    expect(Object.keys(jarAfter(jar, "eb.session_token=; Max-Age=0; Path=/", NOW))).toEqual(["eb_guest"]);
    expect(Object.keys(jarAfter(jar, "eb_guest=x; Expires=Thu, 01 Jan 1970 00:00:00 GMT", NOW))).toEqual([
      "eb.session_token",
    ]);
  });

  it("keeps one without a date, and a value with a = in it", () => {
    expect(lineOf(jarAfter({}, "a=b=c; Path=/", NOW), NOW + 1e12)).toBe("a=b=c");
  });

  it("does not stumble over what it cannot read", () => {
    expect(jarAfter({}, "nonsense; Path=/", NOW)).toEqual({});
    expect(jarAfter({}, "=x", NOW)).toEqual({});
  });
});
