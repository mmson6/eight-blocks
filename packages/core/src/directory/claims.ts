import { atLocal, localTime } from "../shared/local-time";
import { addDays, nextWorkday, type PlainDate } from "../shared/plain-date";

/** Who may take over a page. The screens are Web 6.3 to 6.24; docs/OWNERS.md explains each path. */
export type Proof =
  | "email_code" // to the address on the roastery's own website
  | "phone_code" // a call to the public number
  | "email_link" // the button in an email we sent to that address
  | "in_person" // we met them at the shop
  | "website_word" // our word stands on their website
  | "instagram" // a message from the shop's own account
  | "license"; // the paper, compared by a person

/** Proofs a machine can settle on the spot. The others wait for a person. */
export const INSTANT: readonly Proof[] = [
  "email_code",
  "phone_code",
  "email_link",
  "in_person",
  "website_word",
];

export interface ClaimRules {
  readonly codeMinutes: number;
  readonly maxTries: number;
  /** Days the present owner has to answer somebody who asks. */
  readonly ownerAnswerDays: number;
  /** Days after a claim in which name, address and phone wait for our look. */
  readonly protectedDays: number;
}

export interface ClaimNow {
  readonly proof: Proof;
  /** Set once a machine or a person has settled the proof. */
  readonly proofHolds: boolean | null;
  readonly hasOwner: boolean;
  readonly says: "owner" | "works_there";
  readonly ownerAnswer: "yes" | "no" | null;
  readonly daysSinceAsked: number;
}

export type ClaimStep =
  "wait_for_proof" | "person_checks" | "ask_owner" | "wait_for_owner" | "yours" | "on_the_team" | "refused";

/** The next step of a claim. Pure, so every path can be tested. */
export function nextClaimStep(claim: ClaimNow, rules: ClaimRules): ClaimStep {
  if (claim.hasOwner && claim.says === "works_there") {
    if (claim.ownerAnswer === "yes") return "on_the_team";
    if (claim.ownerAnswer === "no" || claim.daysSinceAsked >= rules.ownerAnswerDays) return "refused";
    return claim.daysSinceAsked === 0 ? "ask_owner" : "wait_for_owner";
  }

  if (claim.proofHolds === false) return "refused";
  if (claim.proofHolds === null) return INSTANT.includes(claim.proof) ? "wait_for_proof" : "person_checks";
  if (!claim.hasOwner) return "yours";

  // Somebody already holds the page. They always hear about it first.
  if (claim.ownerAnswer === "yes") return "yours";
  if (claim.ownerAnswer === null && claim.daysSinceAsked < rules.ownerAnswerDays) {
    return claim.daysSinceAsked === 0 ? "ask_owner" : "wait_for_owner";
  }
  // They said no, or nothing: only the license settles who owns a business.
  return claim.proof === "license" ? "yours" : "person_checks";
}

export type PageField = "name" | "address" | "phone" | "hours" | "story" | "photos" | "prices" | "roast_days";
const PROTECTED: readonly PageField[] = ["name", "address", "phone"];

/** Hours go live at once. A new name or address right after a claim is looked at first. */
export function waitsForUs(field: PageField, daysSinceClaim: number, rules: ClaimRules): boolean {
  return PROTECTED.includes(field) && daysSinceClaim < rules.protectedDays;
}

/**
 * "We come by" (Web 6.17): at ten in the morning and at two in the afternoon on five working days, from the day after
 * tomorrow on, because somebody has to plan the way (proposed).
 */
export function visitTimes(now: Date, timeZone: string, holidays: readonly PlainDate[] = []): Date[] {
  const times: Date[] = [];
  let day = addDays(localTime(now, timeZone).day, 2);
  for (let n = 0; n < 5; n++) {
    day = nextWorkday(day, holidays);
    times.push(atLocal(day, 10 * 60, timeZone), atLocal(day, 14 * 60, timeZone));
    day = addDays(day, 1);
  }
  return times;
}
