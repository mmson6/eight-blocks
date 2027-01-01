import { localTime } from "../shared/local-time";
import { addDays, type PlainDate } from "../shared/plain-date";
import { answerBy, SECOND_LOOK_HOURS } from "./answer-by";
import type { Payer } from "./handling";

// How a report of a problem stands right now (docs/FLOWS.md, part 4). It is decided here and nowhere else, for whoever told us, for the shop, and for
// us. Each of the three has a function of its own, because a customer never learns that the shop does not agree, and a shop never hears of a tip.

/** What they have for it so far. `nothing`: one of us has answered, or they chose two more days or a box. */
export type Given = "new_bag" | "refund" | "nothing";

/** For whoever told us. */
export type ReportNow<Moment = Date> =
  /** They try a tip first. Nobody works on it. */
  | { readonly is: "tries_tip" }
  | { readonly is: "needs_photo" }
  /** Only the shop can know it, and it has until then. */
  | { readonly is: "asks_shop"; readonly answerBy: Moment }
  /** One of us reads it, and answers until then. `isSecond`: once more, with what they have added. */
  | { readonly is: "with_us"; readonly answerBy: Moment; readonly isSecond: boolean }
  /** Somebody could get hurt, so one of us calls today. */
  | { readonly is: "we_call" }
  /** The door was closed, or nothing was ready. They have not said yet what they want instead. */
  | { readonly is: "they_choose" }
  /** `at` null: a rule has done it in the same minute. */
  | { readonly is: "solved"; readonly given: Given; readonly at: Moment | null }
  /** `mayAskAgain`: nobody has read it a second time. */
  | { readonly is: "said_no"; readonly at: Moment | null; readonly mayAskAgain: boolean }
  /** It turned up, nothing was wrong, or nobody went on with it. */
  | { readonly is: "closed" };

/** For the shop. */
export type ReportAtShop<Moment = Date> =
  | { readonly is: "asks_shop"; readonly answerBy: Moment }
  | { readonly is: "with_us" }
  /** The money can have gone back before anybody has called. */
  | { readonly is: "we_call"; readonly given: Given }
  | { readonly is: "they_choose" }
  | { readonly is: "solved"; readonly given: Given }
  /** The shop does not agree, and one of us reads both sides. */
  | { readonly is: "disagreed"; readonly given: Given }
  | { readonly is: "settled"; readonly given: Given; readonly shopWasRight: boolean }
  | { readonly is: "nothing" };

/** For us: the same as for whoever told us, and whether the shop agrees. */
export type ReportForUs<Moment = Date> =
  ReportNow<Moment> | { readonly is: "disagreed"; readonly given: Given };

/** What is written down. */
export type ReportStatus =
  | "tip_given"
  | "waits_for_photo"
  | "waits_for_shop"
  | "calling"
  | "open"
  | "approved"
  | "declined"
  | "second_look"
  | "closed";
export interface ReportFacts {
  readonly status: ReportStatus;
  readonly createdAt: Date;
  readonly decidedAt: Date | null;
  readonly isByRule: boolean;
  readonly secondLookAt: Date | null;
  /** We have asked the shop, and it has until then. */
  readonly shopAnswersBy: Date | null;
  /** Another bag comes for it or came, and nobody has taken the money instead. */
  readonly hasNewBag: boolean;
  /** They were handed another bag for it, even if that one went wrong as well and its money went back. */
  readonly gotNewBag: boolean;
  readonly hasRefund: boolean;
  /** We have asked them what they want instead, and they have not said it. */
  readonly isChoosing: boolean;
  readonly pays: Payer | "carrier" | null;
  readonly agreedAt: Date | null;
  readonly disagreedAt: Date | null;
  /** Both sides were read. null: not yet. */
  readonly shopWasRight: boolean | null;
  /** Of the shop. */
  readonly timeZone: string;
  /** What the city promises. */
  readonly answerHours: number;
}

const hasGot = (r: ReportFacts): Given => (r.hasNewBag ? "new_bag" : r.hasRefund ? "refund" : "nothing");
/** What the shop gave for it. Another bag that went wrong, too, is gone for the customer, and the shop has given it all the same. */
const wasGiven = (r: ReportFacts): Given => (r.gotNewBag ? "new_bag" : hasGot(r));

export function reportNow(r: ReportFacts): ReportNow {
  const until = (since: Date, hours: number) => answerBy(since, r.timeZone, hours);
  const at = r.isByRule ? null : r.decidedAt;
  switch (r.status) {
    case "tip_given":
      return { is: "tries_tip" };
    case "waits_for_photo":
      return { is: "needs_photo" };
    case "waits_for_shop":
      if (!r.shopAnswersBy) throw new Error("The shop was not asked");
      return { is: "asks_shop", answerBy: r.shopAnswersBy };
    case "open":
      return { is: "with_us", answerBy: until(r.createdAt, r.answerHours), isSecond: false };
    case "second_look":
      return {
        is: "with_us",
        answerBy: until(r.secondLookAt ?? r.createdAt, SECOND_LOOK_HOURS),
        isSecond: true,
      };
    case "calling":
      return { is: "we_call" };
    case "approved":
      return r.isChoosing ? { is: "they_choose" } : { is: "solved", given: hasGot(r), at };
    case "declined":
      return { is: "said_no", at: r.decidedAt, mayAskAgain: r.secondLookAt === null };
    case "closed":
      return { is: "closed" };
  }
}

/** The shop does not agree, and nobody has read both sides yet. */
const isDisagreed = (r: ReportFacts): boolean => r.disagreedAt !== null && r.shopWasRight === null;

/** The customer comes first: both sides are read once they have their answer. */
export function reportForUs(r: ReportFacts): ReportForUs {
  const now = reportNow(r);
  if (now.is !== "solved") return now;
  return isDisagreed(r) ? { is: "disagreed", given: wasGiven(r) } : { ...now, given: wasGiven(r) };
}

/** Of a tip and of a missing photo it hears nothing: the customer is not done telling it. What it has said itself it always sees. */
export function reportAtShop(r: ReportFacts): ReportAtShop {
  const now = reportNow(r);
  if (isDisagreed(r) && ["solved", "we_call", "with_us"].includes(now.is))
    return { is: "disagreed", given: wasGiven(r) };
  switch (now.is) {
    case "asks_shop":
    case "they_choose":
      return now;
    case "we_call":
      return { is: "we_call", given: wasGiven(r) };
    case "solved":
      return r.shopWasRight === null
        ? { is: "solved", given: wasGiven(r) }
        : { is: "settled", given: wasGiven(r), shopWasRight: r.shopWasRight };
    case "said_no":
    case "closed":
      return { is: "nothing" };
    default:
      return { is: "with_us" };
  }
}

/** Somebody still has to do something about it: one of us, the shop, or they with a photo. `REPORT_IS_OPEN` in packages/adapters says the same. */
export const isReportOpen = (r: ReportForUs<unknown>): boolean =>
  ["needs_photo", "asks_shop", "with_us", "we_call"].includes(r.is);
/** It has an answer, so we can ask them whether everything was right in the end. */
export const mayAskIfRight = (r: ReportNow<unknown>): boolean => r.is === "solved" || r.is === "closed";
/** One of us has to decide it. */
export const needsUs = (r: ReportForUs<unknown>): boolean => r.is === "with_us" || r.is === "we_call";

/** What they have for it, for a page that says it whatever else is up with it. */
export const givenFrom = (r: ReportForUs<unknown> | ReportAtShop<unknown>): Given =>
  "given" in r ? r.given : "nothing";
/** What it costs the shop is known: somebody has decided it, or the money went back before anybody has called. */
export const isCostKnown = (r: ReportAtShop<unknown>): boolean =>
  "given" in r && (r.is !== "we_call" || r.given !== "nothing");

/** So long after the decision a shop can say that it was different. */
export const DISAGREE_DAYS = 14;
/** The last day on which the shop can say that it was different. null: it costs the shop nothing, or it has said so already. */
export const disagreeUntil = (r: ReportFacts): PlainDate | null =>
  r.pays === "roastery" && !r.disagreedAt
    ? addDays(localTime(r.decidedAt ?? r.createdAt, r.timeZone).day, DISAGREE_DAYS)
    : null;
/** The shop pays for it, and has not said yet whether that is right. */
export const mayShopAnswer = (r: ReportFacts): boolean =>
  r.pays === "roastery" && !r.agreedAt && !r.disagreedAt && isCostKnown(reportAtShop(r));
