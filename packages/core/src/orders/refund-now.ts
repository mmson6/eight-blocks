import type { PlainDate } from "../shared/plain-date";

// Where money is that goes back to a customer (docs/FLOWS.md, part 4). It is decided here and nowhere else.

export type RefundNow<Moment = Date> =
  /** We are sending it. `by`: on the statement at the latest. */
  | { readonly is: "waiting"; readonly by: string }
  /** The bank of the card has it. */
  | { readonly is: "on_its_way"; readonly by: string }
  /** That day is over. Nobody tells us when it really stood there. */
  | { readonly is: "there"; readonly by: string }
  /** They went to their bank, and it gave them the money. We have sent nothing. */
  | { readonly is: "by_their_bank" }
  /** The card is closed, and the money lies with us. */
  | { readonly is: "came_back" }
  /** And one of us has paid it like this: "Check 1042, mailed today". */
  | { readonly is: "paid_otherwise"; readonly at: Moment; readonly how: string };

export function refundNow(
  r: {
    /** `arrived`: Stripe says that the bank has it. */
    readonly status: "waiting" | "sent" | "arrived" | "failed" | "by_their_bank";
    readonly statementBy: PlainDate;
    readonly otherWay: { readonly at: Date; readonly how: string } | null;
  },
  today: PlainDate,
): RefundNow {
  const by = r.statementBy;
  if (r.status === "by_their_bank") return { is: "by_their_bank" };
  if (r.status === "failed")
    return r.otherWay ? { is: "paid_otherwise", ...r.otherWay } : { is: "came_back" };
  if (r.status === "waiting") return { is: "waiting", by };
  return { is: by < today ? "there" : "on_its_way", by };
}

/** It goes to the card, or is there. Otherwise the card is closed. */
export const goesToCard = <R extends RefundNow<unknown>>(r: R): r is Extract<R, { readonly by: string }> =>
  "by" in r;
