import { addDays, type PlainDate } from "../shared/plain-date";

/** What a shop needs before customers can order (Web 6.5 to 6.9, 6.21, 10.8). See docs/OWNERS.md, part 3. */
export interface ShopSetup {
  /** Both from `licenseOf`: only a license for retail counts. */
  readonly licenseApproved: boolean;
  /** null: the paper names no end. */
  readonly licenseValidUntil: PlainDate | null;
  /** While the shops file the sales tax on orders from here, each needs its own account at the state. */
  readonly shopFilesTax: boolean;
  readonly taxAccountGiven: boolean;
  /** One of us looked up what this town takes on coffee, and on mugs or drinks if there are any (`taxRateOn`). */
  readonly taxRateKnown: boolean;
  /** Customers see it next to every coffee: the law wants a contact for whoever sells (15 U.S.C. 45f). */
  readonly phoneGiven: boolean;
  readonly agreementSigned: boolean;
  readonly coffeesOnSale: number;
  readonly pickupOffered: boolean;
  readonly shippingOffered: boolean;
  /** Somebody of us looked at the page once and said yes. */
  readonly weSaidYes: boolean;
}

export type NotReady =
  | "license"
  | "tax_account"
  | "tax_rate"
  | "phone"
  | "agreement"
  | "coffee"
  | "pickup_or_shipping"
  | "our_look";

const licenseHolds = (approved: boolean, until: PlainDate | null, day: PlainDate): boolean =>
  approved && (until === null || until >= day);

/**
 * Empty means that the clock may open the shop on the day the owner chose. The bank is missing from
 * the list on purpose: it can wait (see `mayTakeOrders`).
 */
export function missingToOpen(shop: ShopSetup, opensOn: PlainDate): NotReady[] {
  const missing: NotReady[] = [];
  if (!licenseHolds(shop.licenseApproved, shop.licenseValidUntil, opensOn)) missing.push("license");
  if (shop.shopFilesTax && !shop.taxAccountGiven) missing.push("tax_account");
  if (!shop.taxRateKnown) missing.push("tax_rate");
  if (!shop.phoneGiven) missing.push("phone");
  if (!shop.agreementSigned) missing.push("agreement");
  if (shop.coffeesOnSale < 1) missing.push("coffee");
  if (!shop.pickupOffered && !shop.shippingOffered) missing.push("pickup_or_shipping");
  if (!shop.weSaidYes) missing.push("our_look");
  return missing;
}

export interface OpenShop {
  readonly licenseApproved: boolean;
  readonly licenseValidUntil: PlainDate | null;
  readonly bankConnected: boolean;
  /** null: nobody has ordered yet. */
  readonly daysSinceFirstOrder: number | null;
  /** The yearly question that is still open (Web 9.9). null: answered, or not asked yet. */
  readonly detailsAsked: DetailsAsked | null;
  /** The first day of an agreement this shop has not signed. null: it has signed the newest one. */
  readonly newAgreementFrom: PlainDate | null;
}

export type TakesOrders =
  | "yes"
  | "license_ran_out"
  | "agreement_missing"
  | "details_unconfirmed"
  | "bank_missing";

/**
 * Once a year each shop says that its name, address, contact, tax number and bank are still right. The
 * law asks marketplaces for this (15 U.S.C. 45f): ten days to answer, one more letter with ten more days,
 * and then no new orders until the answer is there.
 */
export interface DetailsAsked {
  readonly on: PlainDate;
  /** null: the second letter has not gone out. */
  readonly againOn: PlainDate | null;
}

export const DETAILS_ANSWER_DAYS = 10;

export function detailsStep(asked: DetailsAsked, today: PlainDate): "wait" | "ask_again" | "hold" {
  if (asked.againOn === null) return today > addDays(asked.on, DETAILS_ANSWER_DAYS) ? "ask_again" : "wait";
  return today > addDays(asked.againOn, DETAILS_ANSWER_DAYS) ? "hold" : "wait";
}

/**
 * Asked every night for every open shop. The answer is kept in `roastery.held_because`, which the
 * owner cannot change. Orders that are already paid always go on.
 */
export function mayTakeOrders(shop: OpenShop, today: PlainDate, bankDays: number): TakesOrders {
  if (!licenseHolds(shop.licenseApproved, shop.licenseValidUntil, today)) return "license_ran_out";
  if (shop.newAgreementFrom !== null && today >= shop.newAgreementFrom) return "agreement_missing";
  if (shop.detailsAsked !== null && detailsStep(shop.detailsAsked, today) === "hold") {
    return "details_unconfirmed";
  }
  // A test order is not a first order, and neither is a cancelled one.
  if (!shop.bankConnected && shop.daysSinceFirstOrder !== null && shop.daysSinceFirstOrder > bankDays) {
    return "bank_missing";
  }
  return "yes";
}
