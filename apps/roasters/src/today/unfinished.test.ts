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

it("knows the sheets, too", () => {
  const to = (key: string) => unfinishedOf([key])?.to;
  expect(to("cannot-make/EB-1042")).toBe("/cannot-make?number=EB-1042");
  expect(to("cannot-roast/2027-04-20/c1")).toBe("/cannot-roast?on=2027-04-20&coffee=c1");
  expect(to("stop/c1/2027-04-20")).toBe("/stop-batch?coffee=c1&on=2027-04-20");
  expect(to("other-hours/2027-04-20")).toBe("/other-hours?day=2027-04-20&as=note");
  expect(to("disagree/p1")).toBe("/disagree?id=p1");
  expect([to("arrived"), to("came-in"), to("new-coffee")]).toEqual(["/arrived", "/arrived", "/new-coffee"]);
});
