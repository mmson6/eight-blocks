import { CERTIFICATE_YEARS } from "./limits";
import { addDays, addMonths, type PlainDate } from "./plain-date";

// The paper with which a café says: I sell this coffee on, so my customers pay the sales tax (docs/WHOLESALE.md, part 10).

/** It is renewed every three years. */
/** So long before its end the café and the roaster hear about it. */
export const CERTIFICATE_WARNING_DAYS = 30;

/** The first day on which it does not count anymore. */
export const certificateUntil = (from: PlainDate): PlainDate => addMonths(from, CERTIFICATE_YEARS * 12);

/** How it stands at one roaster. `waits`: there is none yet, or the roaster has not looked at it. */
export type CertificateNow =
  { readonly is: "waits" } | { readonly is: "counts" | "ends_soon" | "ran_out"; readonly until: string };

export function certificateNow(
  o: {
    readonly from: PlainDate | null;
    /** They have sent a newer one that this roaster has not looked at. */
    readonly hasNewer: boolean;
  },
  on: PlainDate,
): CertificateNow {
  if (o.from === null || on < o.from) return { is: "waits" };
  const until = certificateUntil(o.from);
  if (on >= until) return o.hasNewer ? { is: "waits" } : { is: "ran_out", until };
  const isEnding = !o.hasNewer && on >= addDays(until, -CERTIFICATE_WARNING_DAYS);
  return { is: isEnding ? "ends_soon" : "counts", until };
}
