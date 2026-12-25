/** One line of our account at the payment company. */
export interface Movement {
  readonly id: string;
  readonly at: Date;
  readonly kind: MovementKind;
  /** The payment, our refund, our payout, or the dispute. null: something of their own. */
  readonly ref: string | null;
  /** Above zero when money comes in. Their fee is not in it. */
  readonly amount: number;
  readonly fee: number;
}
export type MovementKind =
  | "payment"
  | "refund"
  | "refund_came_back"
  | "transfer"
  | "transfer_back"
  | "dispute"
  | "fee"
  | "to_our_bank"
  | "other";
