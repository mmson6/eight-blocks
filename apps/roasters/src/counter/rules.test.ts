import type { Waiting } from "@eightblocks/contracts";
import { describe, expect, it, vi } from "vitest";
import { isBeingAnswered, keyOf, type RingingDevice, ringFor, soundAt } from "./rules";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
const { nudge, onBlack, WHITE } = await import("./dark");

const NOW = Date.parse("2027-04-21T15:14:00Z");
const waits = (id: string, more: Partial<Waiting> = {}): Waiting => ({
  id,
  kind: "counter",
  name: "Dana K.",
  since: "2027-04-21T15:13:50Z",
  seen: false,
  opensAt: null,
  orders: [],
  ...more,
});
const COUNTER: RingingDevice = { kind: "tablet", place: "counter", whenHere: "until_tap", quietUntil: null };
const ring = (o: Partial<Parameters<typeof ringFor>[0]>) =>
  ringFor({ here: [waits("1")], device: COUNTER, atRest: true, now: NOW, closed: [], ...o });

describe("somebody is at the counter", () => {
  it("takes the whole screen of a tablet at the counter, and rings until somebody taps", () => {
    expect(ring({})).toMatchObject({ shows: "page", sounds: "again" });
    expect(ring({ here: [] })).toMatchObject({ shows: "none", sounds: "none" });
    expect(ring({ here: [waits("1", { seen: true })] }).shows).toBe("none");
  });

  it("is one line for whoever is in the middle of something", () => {
    expect(ring({ atRest: false })).toMatchObject({ shows: "line", sounds: "again" });
    const roaster: RingingDevice = { ...COUNTER, place: "roaster", whenHere: "show" };
    expect(ring({ device: roaster })).toMatchObject({ shows: "line", sounds: "none" });
  });

  it("does what the shop has set: once, only on the screen, nothing, or quiet for an hour", () => {
    expect(ring({ device: { ...COUNTER, whenHere: "once" } }).sounds).toBe("once");
    expect(ring({ device: { ...COUNTER, whenHere: "show" } })).toMatchObject({
      shows: "page",
      sounds: "none",
    });
    expect(ring({ device: { ...COUNTER, whenHere: "nothing" } }).shows).toBe("none");
    const quiet = { ...COUNTER, quietUntil: "2027-04-21T16:00:00Z" };
    expect(ring({ device: quiet })).toMatchObject({ shows: "page", sounds: "none" });
    expect(ring({ device: quiet, now: NOW + 3_600_000 }).sounds).toBe("again");
  });

  it("leaves the sound of a phone to its notice, and shows a line in the middle of work", () => {
    expect(ring({ device: null })).toMatchObject({ shows: "none", sounds: "none" });
    expect(ring({ device: null, atRest: false })).toMatchObject({ shows: "line", sounds: "none" });
  });

  it("shows a line no more after it was closed, and rings again when nobody finds the bag", () => {
    const first = waits("1");
    const closed = [keyOf(first)];
    expect(ring({ here: [first], closed }).shows).toBe("none");
    expect(ring({ here: [waits("1", { kind: "not_found" })], closed }).shows).toBe("page");
  });

  it("says nothing about somebody at the door while somebody types when the shop opens", () => {
    const door = waits("1", { kind: "door" });
    expect(isBeingAnswered(door, "/other-hours", NOW)).toBe(true);
    expect(isBeingAnswered(door, "/orders", NOW)).toBe(false);
    expect(isBeingAnswered(waits("1"), "/other-hours", NOW)).toBe(false);
    expect(isBeingAnswered(door, "/other-hours", Date.parse(door.since) - 1)).toBe(false);
  });

  it("makes four sounds, one every 15 seconds", () => {
    expect([0, 14_000, 15_000, 31_000, 59_999, 60_000].map((ms) => soundAt(ms, "again"))).toEqual([
      0,
      0,
      1,
      2,
      3,
      null,
    ]);
    expect([0, 15_000].map((ms) => soundAt(ms, "once"))).toEqual([0, null]);
    expect(soundAt(0, "none")).toBeNull();
  });
});

describe("a dark screen", () => {
  it("has the color of the coffee where it can be read on black", () => {
    expect(onBlack("honey")).toBe("#EDB64B");
    expect(onBlack("chocolate")).toBe(WHITE);
    expect(onBlack(null)).toBe(WHITE);
  });

  it("never leaves a number at the same place for long", () => {
    const places = Array.from({ length: 45 }, (_, minute) => nudge(minute, 28));
    expect(new Set(places.map((p) => `${p.x} ${p.y}`)).size).toBe(45);
    expect(Math.max(...places.flatMap((p) => [p.x, p.y]))).toBe(28);
  });
});
