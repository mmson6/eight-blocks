/** A card as its owner knows it. We never see more of it. */
export interface SavedCard {
  readonly id: string;
  readonly brand: string;
  readonly last4: string;
  readonly endsMonth: number;
  readonly endsYear: number;
}

/**
 * The cards that somebody keeps for next time. They lie with the payment company, under a holder who has a number
 * there and no name. A card is only ever kept when its owner ticks the box next to the card fields.
 */
export interface SavedCards {
  /** The same `key` again gives the same holder. */
  newHolder(key: string): Promise<string>;
  /** Lets the card fields of the page show the cards of this holder, and offer to keep a new one. */
  openFields(holder: string): Promise<{ readonly browserSecret: string }>;
  list(holder: string): Promise<readonly SavedCard[]>;
  /** False: this holder has no such card. */
  remove(holder: string, card: string): Promise<boolean>;
  /** The holder goes, with every card. */
  forget(holder: string): Promise<void>;
}
