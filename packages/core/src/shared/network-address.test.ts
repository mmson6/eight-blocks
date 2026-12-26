import { describe, expect, it } from "vitest";
import { oneVisitor } from "./network-address";

describe("one visitor for the limits against misuse", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    [" 203.0.113.7 ", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    // The same home, whatever stands in the second half and however it is written.
    ["2001:db8:85a3:8d3:1319:8a2e:370:7348", "2001:db8:85a3:8d3::"],
    ["2001:DB8:85A3:8D3::1", "2001:db8:85a3:8d3::"],
    ["2001:0db8:85a3:08d3:0000:0000:0000:0001", "2001:db8:85a3:8d3::"],
    ["2001:db8::1", "2001:db8:0:0::"],
    ["2001:db8:0:0:1::", "2001:db8:0:0::"],
    ["fe80::1%eth0", "fe80:0:0:0::"],
    ["::1", "0:0:0:0::"],
    ["unknown", "unknown"],
    ["", ""],
  ])("%s", (address, one) => {
    expect(oneVisitor(address)).toBe(one);
  });
  it("keeps the home next door apart", () => {
    expect(oneVisitor("2001:db8:85a3:8d4::1")).not.toBe(oneVisitor("2001:db8:85a3:8d3::1"));
  });
});
