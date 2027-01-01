import { REPORTS_COUNT_DAYS } from "@eightblocks/core/live";
import { clock, count, daysLong, numberWord, ordinal, percent, price, sentence } from "./base";
import { moreDays, workingHours } from "./help";

// The rules of a city as its page says them (Web 10.16). Two rows hold two numbers.

export type CityRuleName =
  | "nearbyMiles"
  | "readySaleDays"
  | "holdDays"
  | "closedExtraDays"
  | "parcelLateDays"
  | "reportDays"
  | "autoApproveCents"
  | "personFromReports"
  | "answerHours"
  | "noticeFrom"
  | "noticeUntil"
  | "partnerPlaces"
  | "partnerMonths"
  | "claimOwnerDays"
  | "claimProtectedDays"
  | "bankDays"
  | "shopAnswerHours"
  | "batchFromReports"
  | "wholesaleFirstBps"
  | "wholesaleLaterBps"
  | "wholesaleFirstMonths";
type Rules = Readonly<Record<CityRuleName, number>>;

export interface CityRuleLine {
  readonly rules: readonly CityRuleName[];
  readonly name: string;
  readonly says: (r: Rules) => string;
  /** What each field of the form asks for. */
  readonly asks: readonly string[];
  /** What follows from it, where that is not plain. */
  readonly help?: string;
  /** It stands in our terms. Less than before needs a letter to everybody first. */
  readonly inTerms?: boolean;
}

const hour = (h: number): string => clock(h * 60).replace(":00", "");

export const CITY_RULES_FOR_CUSTOMERS: readonly CityRuleLine[] = [
  {
    rules: ["nearbyMiles"],
    name: "“Near you”",
    says: (r) => count(r.nearbyMiles, "mile"),
    asks: ["Miles"],
    help: "Whoever lives farther away reads that we are not near them yet.",
  },
  {
    rules: ["readySaleDays"],
    name: "A ready bag is sold",
    says: (r) => `Up to ${count(r.readySaleDays, "day")} after its roast`,
    asks: ["Days after the roast"],
  },
  {
    rules: ["holdDays"],
    name: "A bag waits for pickup",
    says: (r) => count(r.holdDays, "day"),
    asks: ["Days"],
    inTerms: true,
  },
  {
    rules: ["closedExtraDays"],
    name: "The shop was closed, or not ready",
    says: (r) => sentence(moreDays(r.closedExtraDays)),
    asks: ["More days on which it is open"],
    inTerms: true,
  },
  {
    rules: ["parcelLateDays"],
    name: "A box counts as lost",
    says: (r) => sentence(`${daysLong(r.parcelLateDays)} late`),
    asks: ["Days after the last day we had promised"],
    help: "Then the customer chooses: a new bag, or the money back.",
    inTerms: true,
  },
  {
    rules: ["reportDays"],
    name: "Report a problem",
    says: (r) => `Within ${count(r.reportDays, "day")}`,
    asks: ["Days after getting the coffee"],
    help: "The last payout of a shop that leaves waits as long.",
    inTerms: true,
  },
  {
    rules: ["autoApproveCents"],
    name: "Solved at once, without a person",
    says: (r) => (r.autoApproveCents === 0 ? "Never" : `Up to ${price(r.autoApproveCents)}`),
    asks: ["Dollars"],
    help: "Above it one of us reads the report first.",
  },
  {
    rules: ["personFromReports"],
    name: "A person looks first",
    says: (r) => `From the ${ordinal(r.personFromReports)} report in ${REPORTS_COUNT_DAYS} days`,
    asks: ["From which report of one person"],
  },
  {
    rules: ["answerHours"],
    name: "We answer",
    says: (r) => `Within ${workingHours(r.answerHours)}`,
    asks: ["Working hours, Monday to Friday, 9 to 5"],
    help: "Every page says it, and an alarm rings when we are late.",
    inTerms: true,
  },
  {
    rules: ["noticeFrom", "noticeUntil"],
    name: "Notices that can wait",
    says: (r) => `${hour(r.noticeFrom)} to ${hour(r.noticeUntil)}`,
    asks: ["From, as an hour of 24", "Until"],
    help: "Cities in the same time zone share these hours.",
  },
];
export const CITY_RULES_FOR_SHOPS: readonly CityRuleLine[] = [
  {
    rules: ["partnerPlaces", "partnerMonths"],
    name: "Early partners",
    says: (r) =>
      r.partnerPlaces === 0
        ? "None"
        : `The first ${numberWord(r.partnerPlaces)}, for ${count(r.partnerMonths, "month")} each`,
    asks: ["Places", "Months from the day they open"],
    help: "Whoever has signed keeps what stood on the agreement.",
  },
  {
    rules: ["claimOwnerDays"],
    name: "Somebody else asks for a page",
    says: (r) => `The owner has ${daysLong(r.claimOwnerDays)} to answer`,
    asks: ["Days"],
  },
  {
    rules: ["claimProtectedDays"],
    name: "We look at a new name, address or phone",
    says: (r) => `For ${count(r.claimProtectedDays, "day")} after a claim`,
    asks: ["Days after the claim"],
  },
  {
    rules: ["bankDays"],
    name: "Selling without a bank",
    says: (r) => `${count(r.bankDays, "day")} after the first order`,
    asks: ["Days after the first order"],
    help: "Then new orders wait until the bank is connected.",
  },
  {
    rules: ["shopAnswerHours"],
    name: "A question to a shop",
    says: (r) => count(r.shopAnswerHours, "hour"),
    asks: ["Hours"],
    help: "No answer means the customer is right.",
  },
  {
    rules: ["batchFromReports"],
    name: "Burnt or stale is the shop’s mistake",
    says: (r) => `From the ${ordinal(r.batchFromReports)} report about a roast`,
    asks: ["From which report about one roast"],
    help: "Until then we pay for it.",
  },
  {
    rules: ["wholesaleFirstBps", "wholesaleLaterBps", "wholesaleFirstMonths"],
    name: "A café or office that found the shop here",
    says: (r) =>
      r.wholesaleFirstMonths === 0 || r.wholesaleFirstBps === r.wholesaleLaterBps
        ? `${percent(r.wholesaleLaterBps)} of its coffee`
        : `${percent(r.wholesaleFirstBps)} in the first ${count(r.wholesaleFirstMonths, "month")}, then ${percent(r.wholesaleLaterBps)}`,
    asks: ["Percent at first", "Percent later", "Months at first"],
    help: "It counts for accounts that open from now on, once the shop has said yes to it. One that a shop brings costs nothing.",
  },
];

/** Only one number of the line is known in the log. */
const oneOfSeveral = (rule: string, value: number): string => {
  switch (rule) {
    case "noticeFrom":
      return `from ${hour(value)}`;
    case "noticeUntil":
      return `until ${hour(value)}`;
    case "partnerPlaces":
      return count(value, "place");
    case "wholesaleFirstBps":
      return `${percent(value)} at first`;
    case "wholesaleLaterBps":
      return `${percent(value)} later`;
    default:
      return count(value, "month");
  }
};
/** "Report a problem: within 14 days", for the log. */
export function cityRuleSays(rule: string, value: number): { readonly name: string; readonly says: string } {
  const line = [...CITY_RULES_FOR_CUSTOMERS, ...CITY_RULES_FOR_SHOPS].find((l) =>
    (l.rules as readonly string[]).includes(rule),
  );
  if (!line) return { name: rule, says: String(value) };
  const says = line.rules.length === 1 ? line.says({ [rule]: value } as Rules) : oneOfSeveral(rule, value);
  return { name: line.name, says: says.charAt(0).toLowerCase() + says.slice(1) };
}

export const CITY_LACKS: Readonly<Record<string, string>> = {
  middle: "The address of its middle, for the postage",
  tax_rules: "The sales tax rules of its state, with a source",
  listings: "Roasteries in the directory",
  holidays: "The days without mail of this year",
};
