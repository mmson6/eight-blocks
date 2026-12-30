import { expect, it } from "vitest";
import { unfinishedOf } from "./unfinished";

it("leads to what somebody has begun, the newest first", () => {
  expect(unfinishedOf([])).toBeNull();
  expect(unfinishedOf(["weigh/2027-04-20/c1/2/out", "write/EB-1042"])).toEqual({
    says: "The weight of batch 2 is not saved yet",
    to: "/weigh?on=2027-04-20&coffee=c1&batch=2",
  });
  expect(unfinishedOf(["something/else", "write/EB-1042"])?.to).toBe("/write/EB-1042");
});
