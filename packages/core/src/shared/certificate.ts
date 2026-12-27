import { addDays, addMonths, type PlainDate } from "./plain-date";

// The paper with which a café says: I sell this coffee on, so my customers pay the sales tax (docs/WHOLESALE.md, part 10).

/** It is renewed every three years. */
export const CERTIFICATE_MONTHS = 36;
/** So long before its end the café and the roaster hear about it. */
export const CERTIFICATE_WARNING_DAYS = 30;

/** The first day on which it does not count any more. */
export const certificateUntil = (from: PlainDate): PlainDate => addMonths(from, CERTIFICATE_MONTHS);

/** How it stands at one roaster. `waits`: there is none yet, or the roaster has not looked at it. */
export type CertificateState = "waits" | "counts" | "ends_soon" | "ran_out";

export function certificateState(
  o: {
    readonly from: PlainDate | null;
    /** They have sent a newer one that this roaster has not looked at. */
    readonly hasNewer: boolean;
  },
  on: PlainDate,
): CertificateState {
  if (o.from === null || on < o.from) return "waits";
  const until = certificateUntil(o.from);
  if (on >= until) return o.hasNewer ? "waits" : "ran_out";
  return !o.hasNewer && on >= addDays(until, -CERTIFICATE_WARNING_DAYS) ? "ends_soon" : "counts";
}
