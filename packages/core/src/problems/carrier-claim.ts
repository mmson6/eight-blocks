import { type Cents, cents } from "../shared/money";
import { addDays, type PlainDate } from "../shared/plain-date";

// The mail pays for a box it lost or damaged (docs/PROBLEMS.md, part 6; USPS manual 609, 1.4). The customer never
// waits for this.

/** A lost box can be claimed from the 15th day after it was mailed, a damaged one at once. */
const LOST_FROM_DAYS = 15;
const UNTIL_DAYS = 60;
/** What a label of Ground Advantage covers. */
const MOST: Cents = cents(100_00);

export interface CarrierClaim {
  readonly kind: "lost" | "damaged";
  readonly worth: Cents;
  readonly from: PlainDate;
  readonly until: PlainDate;
}

/** `worth`: what stood in the box, with its postage. */
export const carrierClaim = (
  kind: CarrierClaim["kind"],
  worth: Cents,
  mailedOn: PlainDate,
  today: PlainDate,
): CarrierClaim => {
  const until = addDays(mailedOn, UNTIL_DAYS);
  const first = kind === "lost" ? addDays(mailedOn, LOST_FROM_DAYS) : today;
  const from = first < until ? first : until;
  return { kind, worth: cents(Math.min(worth, MOST)), from, until };
};
