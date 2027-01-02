/** Why the answer is no. The API gives each code its HTTP status, and a page shows its own words for it. */
export type RefusedCode =
  | "invalid_request"
  | "sign_in"
  | "card_declined"
  | "not_yours"
  /** One of us has to show a passkey first. */
  | "passkey_needed"
  /** A tablet of the shop: somebody has to say "It is me" on their own phone first. */
  | "its_me_needed"
  | "not_found"
  /** The app is older than the one that may order. */
  | "update_needed"
  | "too_late"
  | "changed_meanwhile"
  | "roast_closed"
  | "roast_full"
  | "sold_out"
  | "shop_paused"
  | "total_changed"
  | "code_ended"
  | "address_unclear"
  | "does_not_ship_there"
  | "code_wrong"
  | "too_often"
  /** The customer went to the bank with this payment. It has the money, or is about to decide. */
  | "with_the_bank"
  /** A bill is late by weeks. Nothing new before it is paid. */
  | "unpaid_bill"
  /** A number that looks like a slip. The same again with `sure` is saved. */
  | "are_you_sure"
  | "helper_silent"
  | "closed_for_a_moment";

/** Something a person can do something about. Everything else that goes wrong is our mistake. */
export class Refused extends Error {
  override readonly name: string = "Refused";
  constructor(
    readonly code: RefusedCode,
    /** What the page needs to go on: the new total, the next roast, `allowedActions`. */
    readonly details: Readonly<Record<string, unknown>> = {},
    options?: ErrorOptions,
  ) {
    super(code, options);
  }
}

/** Not there, or it belongs to somebody else. Both look the same, so nobody learns what exists. */
export class NotFound extends Refused {
  override readonly name = "NotFound";
  constructor(readonly what: string) {
    super("not_found");
    this.message = `No such ${what}`;
  }
}

/** Two people pressed in the same moment, and the other one was first. */
export class ChangedMeanwhile extends Refused {
  override readonly name = "ChangedMeanwhile";
  constructor(what: string, options?: ErrorOptions) {
    super("changed_meanwhile", {}, options);
    this.message = `${what} has changed meanwhile`;
  }
}
