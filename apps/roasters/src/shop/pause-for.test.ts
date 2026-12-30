import { expect, it } from "vitest";
import { shapeOf } from "../kit/shape-of";
import { pauseFor } from "./pause-for";

const HOUR = 3_600_000;

it("asks often while somebody works, and hardly at night", () => {
  const night = { isTablet: true, isOpen: false, untouched: HOUR, sinceNews: HOUR };
  expect(pauseFor(night)).toBe(300_000);
  // A tap, or something new from another device: somebody works behind a closed door.
  expect(pauseFor({ ...night, untouched: 60_000 })).toBe(10_000);
  expect(pauseFor({ ...night, sinceNews: 60_000 })).toBe(10_000);
  expect(pauseFor({ ...night, isOpen: true })).toBe(10_000);
  expect(pauseFor({ ...night, isTablet: false })).toBe(20_000);
});

it("goes by the room that there is, and not by the device", () => {
  expect(shapeOf(402, 874)).toBe("phone");
  // A phone that lies is wide, and has no room for two columns below each other.
  expect(shapeOf(874, 402)).toBe("phone");
  expect(shapeOf(1180, 820)).toBe("wide");
  expect(shapeOf(820, 1180)).toBe("upright");
  // Half an iPad beside the cash register.
  expect(shapeOf(375, 820)).toBe("phone");
});
