// How a payment stands that a customer took to their bank (Web 10.5). It is decided here and nowhere else.

type CarriedBy = "roastery" | "platform" | null;
export type DisputeNow<Moment = Date> =
  /** It waits for us. `answerBy` null: this bank takes no answer, so we can only accept it. */
  | { readonly is: "open"; readonly answerBy: Moment | null }
  /** One of us has answered, and Stripe gets it within seconds. */
  | { readonly is: "answered" }
  /** The bank has our answer, and decides. */
  | { readonly is: "sent" }
  | { readonly is: "won" }
  /** `carriedBy` null: nobody has said yet who was at fault. */
  | { readonly is: "lost"; readonly carriedBy: CarriedBy }
  | { readonly is: "accepted"; readonly carriedBy: CarriedBy };

export function disputeNow(d: {
  readonly status: "open" | "sent" | "won" | "lost" | "accepted";
  readonly answeredAt: Date | null;
  readonly respondBy: Date | null;
  readonly costOn: CarriedBy;
}): DisputeNow {
  switch (d.status) {
    case "open":
      return d.answeredAt ? { is: "answered" } : { is: "open", answerBy: d.respondBy };
    case "lost":
    case "accepted":
      return { is: d.status, carriedBy: d.costOn };
    default:
      return { is: d.status };
  }
}
