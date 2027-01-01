import { describe, expect, it } from "vitest";
import { plainDate } from "../shared/plain-date";
import { labelNow, waitsForLabel } from "./label-now";

// It is Thursday, April 22, 2027.
type Box = Parameters<typeof labelNow<string>>[0];
const label = (on: string) => ({ label: { url: "label.png", at: on, on: plainDate(on) } });
const box: Box = {
  today: plainDate("2027-04-22"),
  box: null,
  stays: null,
  leavesOn: plainDate("2027-04-22"),
  again: null,
};
const YESTERDAY = { leavesOn: plainDate("2027-04-21") };

describe("what whoever packs has to know about a box", () => {
  it.each<[says: string, facts: Partial<Box>, now: object, waits: boolean]>([
    ["it leaves today", {}, { is: "to_print" }, true],
    ["it should have left yesterday", YESTERDAY, { is: "late", leavesOn: "2027-04-21" }, true],
    ["it came back, and is late as well", { ...YESTERDAY, again: "send_again" }, { is: "late" }, true],
    ["it came back", { again: "send_again" }, { is: "new_address" }, true],
    ["nobody came for it", { again: "ship_instead" }, { is: "after_all" }, true],
    ["USPS makes its label", { ...YESTERDAY, box: { label: null } }, { is: "is_made" }, true],
    [
      "printed today, for a new address",
      { box: label("2027-04-22"), again: "send_again" },
      { is: "printed" },
      false,
    ],
    ["printed yesterday, and late", { ...YESTERDAY, box: label("2027-04-21") }, { is: "printed" }, false],
    ["printed two days ago", { box: label("2027-04-20") }, { is: "not_scanned" }, false],
    // Coffee that nobody should drink goes before everything else.
    [
      "its roast was stopped",
      { box: label("2027-04-20"), stays: "stopped" },
      { is: "must_stay", url: "label.png" },
      false,
    ],
    [
      "the same, while USPS makes its label",
      { box: { label: null }, stays: "part" },
      { is: "must_stay", url: null },
      false,
    ],
  ])("%s", (_, facts, now, waits) => {
    const is = labelNow({ ...box, ...facts });
    expect(is).toMatchObject(now);
    expect(waitsForLabel(is)).toBe(waits);
  });
});
