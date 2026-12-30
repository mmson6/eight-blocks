import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("../look/os", () => ({ isBrowser: false }));
const { holdStill, isStill } = await import("./still");

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-04-20T12:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
});

it("takes no tap for half a second, and not longer when somebody changes the clock", () => {
  expect(isStill()).toBe(false);
  holdStill();
  expect(isStill()).toBe(true);
  vi.advanceTimersByTime(499);
  expect(isStill()).toBe(true);
  vi.advanceTimersByTime(1);
  expect(isStill()).toBe(false);
  holdStill();
  vi.setSystemTime(new Date("2027-04-20T11:00:00Z"));
  expect(isStill()).toBe(false);
});
