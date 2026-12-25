import type { PlainDate } from "../shared/plain-date";

/** The seven steps from a page to a shop, in any order (Web 6.5, 5.39). */
export const SETUP_STEPS = [
  "business",
  "coffees",
  "roast_days",
  "ways",
  "page",
  "agreement",
  "bank",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export interface SetupFacts {
  readonly legalNameGiven: boolean;
  readonly addressGiven: boolean;
  /** Or it does not need one here. */
  readonly taxAccountGiven: boolean;
  /** Of the newest paper about food. null: none was sent. */
  readonly license: "pending" | "approved" | "rejected" | null;
  readonly coffeesOnSale: number;
  readonly roastDays: number;
  readonly pickup: boolean;
  readonly ships: boolean;
  readonly hoursGiven: boolean;
  readonly photos: number;
  readonly storyWritten: boolean;
  readonly agreementSigned: boolean;
  readonly bankReady: boolean;
}

/** What the owner still has to do. What waits for one of us is not in it. */
export function stepsLeft(f: SetupFacts): SetupStep[] {
  const done: Readonly<Record<SetupStep, boolean>> = {
    business:
      f.legalNameGiven &&
      f.addressGiven &&
      f.taxAccountGiven &&
      f.license !== null &&
      f.license !== "rejected",
    coffees: f.coffeesOnSale > 0,
    roast_days: f.roastDays > 0,
    ways: (f.pickup || f.ships) && (f.hoursGiven || !f.pickup),
    page: f.photos > 0 && f.storyWritten,
    agreement: f.agreementSigned,
    bank: f.bankReady,
  };
  return SETUP_STEPS.filter((s) => !done[s]);
}

/** Days without a change before we write, and from that letter to the second one. There is no third (Web 5.39). */
export const QUIET_SETUP_DAYS = { first: 3, second: 10 } as const;

export interface QuietSetup {
  /** Changes with everything that somebody types, sends or signs. */
  readonly seen: string;
  readonly since: PlainDate;
  readonly letters: number;
  readonly lastLetterOn: PlainDate | null;
}
