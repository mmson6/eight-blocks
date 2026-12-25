import { describe, expect, it } from "vitest";
import { atLocal, localTime } from "../shared/local-time";
import { plainDate } from "../shared/plain-date";
import { answerBy, lookedAtBy } from "./answer-by";

const CHICAGO = "America/Chicago";
const at = (iso: string) => new Date(iso);

describe("answerBy", () => {
  it.each([
    ["in the morning", "2027-04-15T11:05:00-05:00", "2027-04-15T15:05:00-05:00"],
    ["before nine", "2027-04-15T07:58:00-05:00", "2027-04-15T13:00:00-05:00"],
    ["in the evening, as on App 5.38", "2027-04-19T18:22:00-05:00", "2027-04-20T13:00:00-05:00"],
    ["on Friday at four", "2027-04-16T16:00:00-05:00", "2027-04-19T12:00:00-05:00"],
    ["on Saturday", "2027-04-17T10:00:00-05:00", "2027-04-19T13:00:00-05:00"],
  ])("%s", (_, asked, promised) => {
    expect(answerBy(at(asked), CHICAGO, 4)).toEqual(at(promised));
  });
  it("does not count a holiday", () => {
    const memorialDay = [plainDate("2027-05-31")];
    expect(answerBy(at("2027-05-28T16:30:00-05:00"), CHICAGO, 4, memorialDay)).toEqual(
      at("2027-06-01T12:30:00-05:00"),
    );
  });
});

describe("local time", () => {
  it("knows summer and winter time", () => {
    expect(atLocal(plainDate("2027-01-15"), 9 * 60, CHICAGO)).toEqual(at("2027-01-15T15:00:00Z"));
    expect(atLocal(plainDate("2027-07-15"), 9 * 60, CHICAGO)).toEqual(at("2027-07-15T14:00:00Z"));
    // The night the clocks change: 6:00 pm is still 6:00 pm.
    expect(atLocal(plainDate("2027-03-14"), 18 * 60, CHICAGO)).toEqual(at("2027-03-14T23:00:00Z"));
  });
  it("reads the wall clock back", () => {
    expect(localTime(at("2027-04-20T03:30:00Z"), CHICAGO)).toEqual({
      day: "2027-04-19",
      minutes: 22 * 60 + 30,
    });
  });
});

describe("lookedAtBy", () => {
  it.each([
    // Web 6.10: sent on Thursday morning, checked by Friday, 6:00 pm.
    ["on a Thursday", "2027-04-15T08:04:00-05:00", "2027-04-16T18:00:00-05:00"],
    ["on a Friday", "2027-04-16T08:04:00-05:00", "2027-04-19T18:00:00-05:00"],
    ["on a Sunday", "2027-04-18T20:00:00-05:00", "2027-04-19T18:00:00-05:00"],
  ])("is the evening of the next working day %s", (_, sent, by) => {
    expect(lookedAtBy(at(sent), CHICAGO)).toEqual(at(by));
  });
});
