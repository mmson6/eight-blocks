import type { DeclineReason } from "./payment-gateway";

/** A card as its owner knows it. We never see more of it. */
export interface SavedCard {
  readonly id: string;
  readonly brand: string;
  readonly last4: string;
  readonly endsMonth: number;
  readonly endsYear: number;
}

export type CardAdded =
  | { readonly status: "kept"; readonly card: string; readonly browserSecret: string | null }
  | { readonly status: "bank_asks"; readonly browserSecret: string }
  | { readonly status: "declined"; readonly because: DeclineReason };

/**
 * The cards that somebody keeps for next time. They lie with the payment company, under a holder who has a number
 * there and no name. A card is only ever kept when its owner says so: with the box next to the card fields, or with a regular
 * order, whose page says it.
 */
export interface SavedCards {
  /** The same `key` again gives the same holder. */
  newHolder(key: string): Promise<string>;
  /**
   * Lets the card fields of the page show the cards of this holder. `offerToKeep`: they may tick that a new one is kept. For a
   * regular order the page says itself that it is.
   */
  openFields(
    holder: string,
    o: {
      readonly offerToKeep: boolean;
      /** The card sheet of the app, and not the fields of the page. */
      readonly forApp?: boolean;
    },
  ): Promise<{ readonly browserSecret: string }>;
  /** Keeps a card that somebody has just typed, without charging anything. */
  add(o: {
    readonly key: string;
    readonly holder: string;
    readonly cardToken: string;
    /** Where the bank sends the browser after its question. */
    readonly returnUrl: string;
  }): Promise<CardAdded>;
  list(holder: string): Promise<readonly SavedCard[]>;
  /** False: this holder has no such card. */
  remove(holder: string, card: string): Promise<boolean>;
  /** The holder goes, with every card. */
  forget(holder: string): Promise<void>;
}
