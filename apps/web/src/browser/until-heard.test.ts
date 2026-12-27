import { ApiError } from "@eightblocks/contracts";
import { describe, expect, it } from "vitest";
import { untilHeard } from "./until-heard";

const SOON = [0, 0.001, 0.001, 0.001];
/** Fails like this, one after the other, then works. */
const line = (...failures: Error[]) => {
  let asked = 0;
  return {
    say: async () => {
      const failure = failures[asked++];
      if (failure) throw failure;
    },
    asked: () => asked,
  };
};
const offline = () => new ApiError("no_answer", 0);

describe("until it is heard", () => {
  it("says it once when all is well", async () => {
    const l = line();
    await untilHeard(l.say, SOON);
    expect(l.asked()).toBe(1);
  });
  it("says it again when nobody answered, or we were down", async () => {
    const l = line(offline(), new ApiError("closed_for_a_moment", 503));
    await untilHeard(l.say, SOON);
    expect(l.asked()).toBe(3);
  });
  it("takes a no for an answer", async () => {
    const l = line(new ApiError("not_found", 404));
    await untilHeard(l.say, SOON);
    expect(l.asked()).toBe(1);
  });
  it("gives up without a word after the last time", async () => {
    const l = line(offline(), offline(), offline(), offline(), offline());
    await expect(untilHeard(l.say, SOON)).resolves.toBeUndefined();
    expect(l.asked()).toBe(4);
  });
});
