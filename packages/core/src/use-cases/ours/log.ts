// Who of us changed what (Web 10.17). A line is written in the transaction of the change, and nobody can edit or delete it:
// the database gives no right to. It holds ids and numbers. The page makes the sentence (packages/words).

export type OurAct =
  // A shop
  | "opening_yes"
  | "opening_no"
  | "license_yes"
  | "license_no"
  | "plan_set"
  | "orders_held"
  | "orders_released"
  | "shop_closed"
  | "shop_stays"
  | "shop_back"
  | "page_freed"
  | "looked_at_numbers"
  | "prepared"
  | "prepared_sent"
  | "prepared_deleted"
  // The directory
  | "listing_added"
  | "listing_changed"
  | "listing_removed"
  | "claim_yes"
  | "claim_no"
  | "change_yes"
  | "change_no"
  | "contacted"
  | "report_done"
  | "suggestion_yes"
  | "suggestion_no"
  | "concern_done"
  // Orders and people
  | "refunded"
  | "refund_other_way"
  | "report_decided"
  | "disagreement_settled"
  | "called"
  | "batch_told"
  | "batch_reopened"
  | "batch_closed"
  | "dispute_answered"
  | "dispute_accepted"
  | "dispute_cost"
  | "box_claimed"
  | "box_answered"
  | "points"
  | "accounts_joined"
  | "signed_out"
  | "data_sent"
  | "account_deleted"
  | "account_stopped"
  | "account_resumed"
  // Rules
  | "plan_added"
  | "plan_changed"
  | "discount"
  | "points_rules"
  | "agreement_added"
  | "city_added"
  | "city_changed"
  | "city_announced"
  | "city_opened"
  | "tax_rate"
  | "holidays"
  | "day_excused"
  | "day_counts"
  | "switch"
  | "books_settled"
  | "terms_change"
  | "staff_added"
  | "staff_changed"
  | "staff_removed"
  | "passkey"
  | "answer_saved";

export type LogKind =
  | "roastery"
  | "listing"
  | "order"
  | "customer"
  | "batch"
  | "dispute"
  | "box"
  | "plan"
  | "discount"
  | "agreement"
  | "market"
  | "tax_rate"
  | "switch"
  | "books"
  | "terms"
  | "staff"
  | "answer";

export interface LogLine {
  /** One of us, by the address they sign in with. */
  readonly by: string;
  readonly what: OurAct;
  readonly about: { readonly kind: LogKind; readonly id: string };
  readonly before?: Readonly<Record<string, unknown>> | null;
  readonly after?: Readonly<Record<string, unknown>> | null;
  readonly because?: string | null;
  readonly at: Date;
}

export interface OurLog {
  write(line: LogLine): Promise<void>;
}

/** One of us, behind our own door. */
export interface Us {
  readonly email: string;
}

/** Only what has changed, for the line in the log. */
export function changedOnly<T extends Readonly<Record<string, unknown>>>(
  before: T,
  after: Partial<T>,
): { readonly before: Partial<T>; readonly after: Partial<T> } | null {
  const names = (Object.keys(after) as (keyof T)[]).filter(
    (k) => after[k] !== undefined && JSON.stringify(after[k]) !== JSON.stringify(before[k]),
  );
  if (names.length === 0) return null;
  const only = (of: Partial<T>) => Object.fromEntries(names.map((k) => [k, of[k]])) as Partial<T>;
  return { before: only(before), after: only(after) };
}
