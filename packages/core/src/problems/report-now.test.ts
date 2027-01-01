import { describe, expect, it } from "vitest";
import {
  disagreeUntil,
  isReportOpen,
  mayShopAnswer,
  type ReportFacts,
  reportAtShop,
  reportForUs,
  reportNow,
} from "./report-now";

// What whoever told us, the shop and we ourselves know about a report. It came on Wednesday, April 21, 2027, at ten in Chicago.
const AT = new Date("2027-04-21T15:00:00Z");
const report = (r: Partial<ReportFacts> = {}): ReportFacts => ({
  status: "approved",
  createdAt: AT,
  decidedAt: AT,
  isByRule: false,
  secondLookAt: null,
  shopAnswersBy: null,
  hasNewBag: false,
  gotNewBag: false,
  hasRefund: false,
  isChoosing: false,
  pays: "roastery",
  agreedAt: null,
  disagreedAt: null,
  shopWasRight: null,
  timeZone: "America/Chicago",
  answerHours: 4,
  ...r,
});
const open = (r: Partial<ReportFacts>) => report({ decidedAt: null, ...r });
const by = (answerBy: string) => ({ answerBy: new Date(answerBy) });

describe("how a report stands", () => {
  it.each<[says: string, facts: ReportFacts, theirs: object, atShop: object, isOpen: boolean]>([
    ["a tip to try first", open({ status: "tip_given" }), { is: "tries_tip" }, { is: "with_us" }, false],
    [
      "a photo is missing",
      open({ status: "waits_for_photo" }),
      { is: "needs_photo" },
      { is: "with_us" },
      true,
    ],
    [
      "only the shop can know",
      open({ status: "waits_for_shop", shopAnswersBy: AT }),
      { is: "asks_shop", answerBy: AT },
      { is: "asks_shop", answerBy: AT },
      true,
    ],
    [
      "one of us reads it, within four hours",
      open({ status: "open" }),
      { is: "with_us", ...by("2027-04-21T19:00:00Z"), isSecond: false },
      { is: "with_us" },
      true,
    ],
    [
      "once more, within two days from then",
      report({ status: "second_look", secondLookAt: new Date("2027-04-22T15:00:00Z") }),
      { is: "with_us", ...by("2027-04-26T15:00:00Z"), isSecond: true },
      { is: "with_us" },
      true,
    ],
    [
      "one of us calls, and the money went back at once",
      open({ status: "calling", hasRefund: true }),
      { is: "we_call" },
      { is: "we_call", given: "refund" },
      true,
    ],
    [
      "the door was closed, and they have not chosen",
      report({ isChoosing: true }),
      { is: "they_choose" },
      { is: "they_choose" },
      false,
    ],
    [
      "they wait two more days, or one of us has only answered",
      report(),
      { is: "solved", given: "nothing", at: AT },
      { is: "solved", given: "nothing" },
      false,
    ],
    [
      "a new bag, by the rule",
      report({ hasNewBag: true, isByRule: true }),
      { is: "solved", given: "new_bag", at: null },
      { is: "solved", given: "new_bag" },
      false,
    ],
    [
      "they were handed a new bag, and that one went wrong, too",
      report({ gotNewBag: true }),
      { is: "solved", given: "nothing" },
      { is: "solved", given: "new_bag" },
      false,
    ],
    [
      "we said no",
      report({ status: "declined" }),
      { is: "said_no", at: AT, mayAskAgain: true },
      { is: "nothing" },
      false,
    ],
    [
      "we said no twice",
      report({ status: "declined", secondLookAt: AT }),
      { is: "said_no", mayAskAgain: false },
      { is: "nothing" },
      false,
    ],
    ["it turned up", open({ status: "closed" }), { is: "closed" }, { is: "nothing" }, false],
    // Whoever told us never learns what the shop says to it.
    [
      "the shop does not agree",
      report({ hasRefund: true, disagreedAt: AT }),
      { is: "solved", given: "refund" },
      { is: "disagreed", given: "refund" },
      false,
    ],
    [
      "the shop does not agree, and we have not called yet",
      open({ status: "calling", hasRefund: true, disagreedAt: AT }),
      { is: "we_call" },
      { is: "disagreed", given: "refund" },
      true,
    ],
    [
      "one of us has read both sides",
      report({ hasRefund: true, disagreedAt: AT, shopWasRight: true, pays: "platform" }),
      { is: "solved", given: "refund" },
      { is: "settled", given: "refund", shopWasRight: true },
      false,
    ],
  ])("%s", (_, facts, theirs, atShop, isOpen) => {
    expect(reportNow(facts)).toMatchObject(theirs);
    expect(reportAtShop(facts)).toEqual(atShop);
    expect(isReportOpen(reportForUs(facts))).toBe(isOpen);
  });

  it.each<[says: string, facts: ReportFacts, mayAnswer: boolean, until: string | null]>([
    ["it costs the shop a bag", report({ hasNewBag: true }), true, "2027-05-05"],
    [
      "the money went back before we have called",
      open({ status: "calling", hasRefund: true }),
      true,
      "2027-05-05",
    ],
    ["we pay", report({ hasRefund: true, pays: "platform" }), false, null],
    ["it has agreed", report({ hasRefund: true, agreedAt: AT }), false, "2027-05-05"],
    ["it has disagreed", report({ hasRefund: true, disagreedAt: AT }), false, null],
    ["the customer still chooses", report({ isChoosing: true }), false, "2027-05-05"],
    ["nothing came of it", open({ status: "closed" }), false, "2027-05-05"],
  ])("what the shop can say: %s", (_, facts, mayAnswer, until) => {
    expect(mayShopAnswer(facts)).toBe(mayAnswer);
    expect(disagreeUntil(facts)).toBe(until);
  });
});
