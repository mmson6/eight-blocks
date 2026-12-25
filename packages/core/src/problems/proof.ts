/**
 * How strong our answer to a bank dispute is (Web 10.5). A person decides whether to send it: an answer
 * costs $15 more, and that comes back only if we win (docs/FLOWS.md, "Who pays").
 */
export type ProofStrength = "strong" | "fair" | "weak";

export interface WhatWeKnow {
  /** How the bag was handed over. Null for a box, or when nobody noted it. */
  readonly handedOverBy: "code" | "qr" | "name" | null;
  /** The email “Picked up. Not you?” went out, and nobody said “not me” within a day. */
  readonly toldAndSilent: boolean;
  /** The carrier marked the box as delivered to the address on the order. */
  readonly delivered: boolean;
  /** The customer reported it to us before the bank did, and we did not solve it. */
  readonly openReport: boolean;
}

export function proofOf(known: WhatWeKnow): ProofStrength {
  if (known.openReport) return "weak";
  if (known.delivered || known.handedOverBy === "code" || known.handedOverBy === "qr") return "strong";
  if (known.handedOverBy === "name" && known.toldAndSilent) return "fair";
  return "weak";
}

/** The three results the page shows. `fee` is what Stripe takes for a dispute, and again for an answer. */
export function disputeCosts(amountCents: number, feeCents = 1500) {
  return {
    accept: amountCents + feeCents,
    win: feeCents,
    lose: amountCents + 2 * feeCents,
    /** Answering pays off when we win at least this share of cases like it. */
    worthItFrom: feeCents / (amountCents + feeCents),
  };
}
