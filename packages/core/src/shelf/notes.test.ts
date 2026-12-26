import { describe, expect, it } from "vitest";
import { opinionOf } from "./notes";

describe("what somebody thinks of a coffee", () => {
  const once = { said: null, tasteRefund: false, times: 1 };
  it("is what they said, whatever they did", () => {
    expect(opinionOf({ said: false, tasteRefund: false, times: 5 })).toEqual({ again: false, from: "said" });
    expect(opinionOf({ said: true, tasteRefund: true, times: 1 })).toEqual({ again: true, from: "said" });
  });
  it("is what they did, as long as they say nothing", () => {
    expect(opinionOf({ ...once, tasteRefund: true, times: 2 })).toEqual({
      again: false,
      from: "taste_refund",
    });
    expect(opinionOf({ ...once, times: 2 })).toEqual({ again: true, from: "came_back" });
  });
  it("is not known after one bag without a word", () => {
    expect(opinionOf(once)).toBeNull();
  });
});
