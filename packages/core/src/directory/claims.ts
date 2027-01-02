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

export interface ClaimNow {
  readonly proof: Proof;
  /** Set once a machine or a person has settled the proof. */
  readonly proofHolds: boolean | null;
  readonly hasOwner: boolean;
  readonly says: "owner" | "works_there";
  /** What the present owner lets them be. */
  readonly ownerAnswer: "owner" | "staff" | "no" | null;
  readonly daysSinceAsked: number;
}

export type ClaimStep =
  "wait_for_proof" | "person_checks" | "ask_owner" | "wait_for_owner" | "yours" | "on_the_team" | "refused";

/** The next step of a claim. `ownerAnswerDays`: so long the present owner has to answer. */
export function nextClaimStep(claim: ClaimNow, ownerAnswerDays: number): ClaimStep {
  // The owner knows them, and says what they are. Whatever they had said themselves, "as staff" makes nobody an owner. Only a license is stronger than
  // the word of whoever has the page, also while we still compare it.
  const hasLicense = claim.says === "owner" && claim.proof === "license" && claim.proofHolds !== false;
  if (claim.hasOwner && claim.ownerAnswer === "staff" && !hasLicense) return "on_the_team";
  if (claim.hasOwner && claim.says === "works_there") {
    if (claim.ownerAnswer === "owner") return "on_the_team";
    if (claim.ownerAnswer === "no" || claim.daysSinceAsked >= ownerAnswerDays) return "refused";
    return claim.daysSinceAsked === 0 ? "ask_owner" : "wait_for_owner";
  }

  if (claim.proofHolds === false) return "refused";
  if (claim.proofHolds === null) return INSTANT.includes(claim.proof) ? "wait_for_proof" : "person_checks";
  if (!claim.hasOwner) return "yours";

  // Somebody already holds the page. They always hear about it first.
  if (claim.ownerAnswer === "owner") return "yours";
  if (claim.ownerAnswer === null && claim.daysSinceAsked < ownerAnswerDays) {
    return claim.daysSinceAsked === 0 ? "ask_owner" : "wait_for_owner";
  }
  // They said no, or nothing: only the license settles who owns a business.
  return claim.proof === "license" ? "yours" : "person_checks";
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
