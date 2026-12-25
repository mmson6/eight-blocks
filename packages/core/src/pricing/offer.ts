import { addDays, addMonths, type PlainDate } from "../shared/plain-date";

/** What a shop reads about fees before it signs (Web 6.7, 6.20). `months` is null when it does not end. */
export interface Offer {
  /** The name of a plan, or the code of one of its versions once it is known which one stood on the page. */
  readonly planCode: string;
  readonly months: number | null;
}

/** Two columns of `market`: `partner_places` and `partner_months`. */
export interface OfferRules {
  readonly partnerPlaces: number;
  readonly partnerMonths: number;
}

/**
 * The first shops of a market are early partners: less for a first order, for some months from the day
 * they open, then the standard plan. What stood on the page is kept with the signature
 * (`roastery_agreement`), so a shop keeps what it signed, also when the tenth one signed a minute earlier.
 */
export function planToOffer(partnersSoFar: number, rules: OfferRules): Offer {
  return partnersSoFar < rules.partnerPlaces
    ? { planCode: "partner", months: rules.partnerMonths }
    : { planCode: "standard", months: null };
}

/** The last day on that plan. Six months from Apr 19 end on Oct 18. null: it does not end. */
export function lastDayOf(offer: Offer, opensOn: PlainDate): PlainDate | null {
  return offer.months === null ? null : addDays(addMonths(opensOn, offer.months), -1);
}
