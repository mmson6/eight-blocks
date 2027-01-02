import { describe, expect, it } from "vitest";
import { isOlder } from "./version";

describe("isOlder", () => {
  it.each([
    ["1.0", "1.1", true],
    ["1.9.9", "1.10", true],
    ["1.10", "1.9.9", false],
    ["1.4", "1.4.0", false],
    ["2", "1.99", false],
    ["", "1.0", true],
  ])("%s before %s: %s", (version, than, older) => expect(isOlder(version, than)).toBe(older));
});
