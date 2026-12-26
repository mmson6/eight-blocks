import type { Movement } from "../books/movement";
import type { Cents } from "../shared/money";

/** We wait three times 30 seconds for an answer. After that it got lost, and we have to ask how the payment stands. */
export const AT_THE_BANK_MS = 100_000;

/** The company that takes card payments, holds the money and pays the shops (Stripe). */
export interface PaymentGateway {
  /** For the card fields on the page. Not a secret. */
  readonly browserKey: string;
  /** The script that draws the card fields. It comes from them, so no card number ever touches our pages. */
  readonly scriptUrl: string;

  /**
   * Looks at the card before anything is charged. `fingerprint` is the same for the same card, whoever
   * holds it, so the $3.00 of a first order cannot be had twice with one card.
   */
  look(cardToken: string): Promise<CardSeen>;

  /**
   * The payment for one thing, before any card is asked. Its id is written down first, so there is never a charge that we do not know
   * of. `one` names the thing: the same words again are the same payment, from however many windows somebody presses, and nobody can be
   * charged twice for it. When it is owed once more, the words are others.
   */
  begin(payment: {
    readonly one: string;
    readonly amount: Cents;
    readonly currency: string;
    /** Ties the payment to our row, so its news finds the way back. */
    readonly about: PaymentAbout;
    readonly description: string;
    /** The payment of an earlier try. It is used again, with the amount of today. If it has ended, another one takes its place. */
    readonly again?: string;
    /** The customer at the payment company who keeps this card. */
    readonly customer?: string;
    /** Keep the card whatever they ticked, for payments while they are not here. They said yes to that on the page. */
    readonly keepForLater?: boolean;
    /** A transfer from their bank is fine, too. It takes some days, and until then the answer is `working`. */
    readonly withBank?: boolean;
  }): Promise<string>;
  /** Charges it to this card. The same `key` again gives the first answer. If it is paid or over already, the answer says so. */
  charge(
    paymentId: string,
    card: {
      readonly key: string;
      readonly cardToken: string;
      /** Where the bank sends the browser after its question. */
      readonly returnUrl: string;
    },
  ): Promise<PaymentState>;

  /**
   * Asks the bank of a kept card to keep this amount ready. Its owner is not here, so a bank that wants to ask them says no.
   * Nothing is charged before `take`, and nothing at all after `giveUp`. A bank keeps it for almost five days at least. The
   * same `key` again gives the first answer. Null: the card, or the number of its owner, is not there any more.
   */
  setAside(payment: {
    readonly key: string;
    readonly amount: Cents;
    readonly currency: string;
    readonly customer: string;
    /** The id of the card, from `SavedCards`. */
    readonly card: string;
    readonly about: PaymentAbout;
    readonly description: string;
  }): Promise<PaymentState | null>;
  /** Now it is charged. Asked twice it is charged once. */
  take(paymentId: string): Promise<PaymentState>;

  /** So much news for us that is older than this moment has not arrived. Of the last day, and a hundred at most. */
  undelivered(before: Date): Promise<number>;

  /** How a payment stands now. We ask instead of trusting the order in which news arrives. */
  state(paymentId: string): Promise<PaymentState>;

  /** Every time somebody tried to charge the card for this payment, the first one first (Web 3.33). */
  tries(paymentId: string): Promise<readonly PaymentTry[]>;

  /**
   * Nobody finished it, or nobody wants it any more. `was_paid`: it was paid after all, a moment ago. `working`: the bank is at it and
   * cannot be stopped, so it is not over. Ask again later.
   */
  giveUp(paymentId: string): Promise<"done" | "was_paid" | "working">;

  /** Money back to the card. The key is the id of our row in `refund`. */
  refund(refund: {
    readonly key: string;
    readonly paymentId: string;
    readonly amount: Cents;
  }): Promise<{ readonly id: string; readonly status: "sent" | "failed" }>;

  /** Checks the signature of a message and says what it is about. Throws `NotSigned` if it is not theirs. */
  readNews(body: string, signature: string): Promise<PaymentNews>;

  /** How a dispute at the customer's bank stands now. */
  dispute(disputeId: string): Promise<DisputeState>;
  /** Our answer. The bank takes one, and then it decides. */
  answerDispute(disputeId: string, proof: DisputeProof): Promise<void>;
  /** We do not answer, and the customer keeps the money. */
  acceptDispute(disputeId: string): Promise<void>;

  /** Every line of our account there between two moments, also the ones we did not ask for. */
  movements(from: Date, until: Date): Promise<readonly Movement[]>;
}

export interface DisputeState {
  readonly disputeId: string;
  readonly paymentId: string;
  readonly amount: Cents;
  /** Their word for it: "product_not_received". */
  readonly reason: string;
  /** null: this bank takes no answer. */
  readonly respondBy: Date | null;
  /** `sent`: the bank has our answer and decides. */
  readonly status: "open" | "sent" | "won" | "lost";
  /** What moved in our account because of it, with their fee: below zero while they hold the money. */
  readonly moved: number;
}

export interface DisputeProof {
  readonly customerName: string | null;
  readonly customerEmail: string | null;
  /** "Ethiopia Guji Hambela, 12 oz, whole bean" */
  readonly product: string;
  readonly shipped: {
    readonly to: string;
    readonly carrier: string;
    readonly trackingNumber: string;
    readonly on: string | null;
  } | null;
  /** Everything else we know, in sentences. */
  readonly text: string;
}

export interface CardSeen {
  readonly fingerprint: string | null;
  readonly brand: string;
  readonly last4: string;
}

/** Our row that a payment belongs to. */
export type PaymentAbout =
  | { readonly checkoutId: string }
  | { readonly postagePaymentId: string }
  /** The bill of a business (docs/WHOLESALE.md). */
  | { readonly billId: string };

export interface PaymentState {
  readonly paymentId: string;
  /** What we tied to it when it was made. News can arrive before our own row knows the payment. */
  readonly about: PaymentAbout;
  /** `working`: the other side is not done. We say so, and never "it failed". `set_aside`: the bank keeps it ready. */
  readonly status: "paid" | "bank_asks" | "declined" | "working" | "set_aside";
  /** Opens the bank's question in the browser. */
  readonly browserSecret?: string;
  /** Only a reason that we may show: too little money, ran out, wrong numbers. */
  readonly declinedBecause?: DeclineReason;
  readonly card?: CardSeen;
  /** Only for a payment that could be made with a bank. */
  readonly paidWith?: "card" | "bank";
  /** The id of the card in `SavedCards`, when it is kept for later payments. */
  readonly keptCard?: string;
}

export interface PaymentTry {
  readonly at: Date;
  readonly amount: Cents;
  readonly paid: boolean;
}

export type DeclineReason = "not_enough" | "ran_out" | "wrong_numbers" | "ask_the_bank";

/** The news that matter to us. `about` is what we tied to the payment. */
export type PaymentNews = { readonly eventId: string } & (
  | { readonly kind: "payment"; readonly paymentId: string }
  | {
      readonly kind: "refund";
      readonly refundId: string;
      /** Our row. The news can be here before the answer to our own question. */
      readonly ourId: string | null;
      readonly status: "arrived" | "failed";
    }
  /** Something about a dispute is new. We ask how it stands now. */
  | { readonly kind: "dispute"; readonly disputeId: string }
  /** Something about the account of a shop is new. We ask how it stands now. */
  | { readonly kind: "account"; readonly accountId: string }
  | {
      readonly kind: "payout";
      readonly accountId: string;
      readonly payoutId: string;
      /** Our row, and which of its tries. Null: a payout that we did not make. */
      readonly ourId: string | null;
      readonly attempt: number;
      readonly status: "paid" | "failed";
      readonly note: string | null;
    }
  | { readonly kind: "other" }
);

export class NotSigned extends Error {
  override readonly name = "NotSigned";
}
