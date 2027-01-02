/**
 * Every answer that is not a success carries one of these. A page shows words of its own for it, never `message`, which is for us. A code
 * keeps its meaning for good, because old apps read it. New ones may come, so an app that does not know a code shows "Something did not
 * load".
 */
export const ERROR_STATUS = {
  invalid_request: 400,
  sign_in: 401,
  card_declined: 402,
  bank_check: 402,
  not_yours: 403,
  /** One of us has to prove it with a passkey first (Web 10.18). */
  passkey_needed: 403,
  /** A tablet of the shop: somebody has to say "It is me" on their own phone first (roasters 12.8). */
  its_me_needed: 403,
  not_found: 404,
  /** The step is not possible (anymore). The answer carries `allowedActions` as they are now. */
  too_late: 409,
  /** Somebody else was faster. Load it again. */
  changed_meanwhile: 409,
  roast_closed: 409,
  roast_full: 409,
  sold_out: 409,
  shop_paused: 409,
  /** The new total is higher than the one on the button. The answer carries it, and why. */
  total_changed: 409,
  code_ended: 410,
  address_unclear: 422,
  does_not_ship_there: 422,
  code_wrong: 422,
  update_needed: 426,
  too_often: 429,
  /** The customer went to the bank with this payment, and it has the money or is about to decide. */
  with_the_bank: 409,
  /** A bill of a business is late by weeks. Nothing new before it is paid. The answer carries its number. */
  unpaid_bill: 409,
  /** A number that looks like a slip. The page asks once, and the same call with `sure` is saved. */
  are_you_sure: 409,
  pricing_config: 500,
  internal: 500,
  /** Another service does not answer. Nothing has happened, or we do not know yet: the answer says which. */
  helper_silent: 503,
  closed_for_a_moment: 503,
} as const satisfies Record<string, number>;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** For an error that knows only its HTTP status, such as one of the web server's own. */
export function codeForStatus(status: number): ErrorCode {
  if (status === 401) return "sign_in";
  if (status === 403) return "not_yours";
  if (status === 404) return "not_found";
  if (status === 429) return "too_often";
  return status >= 500 ? "internal" : "invalid_request";
}
