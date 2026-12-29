import type { LiveCard } from "@eightblocks/contracts";

/** Orders on the lock screen of the phone: a Live Activity on an iPhone, a notice that stays on Android. */
export interface LiveCards {
  /** Puts it there, or changes the one that is there. */
  show(card: LiveCard): Promise<void>;
  /** Exactly these, and nothing else of ours. */
  keepOnly(cards: readonly LiveCard[]): Promise<void>;
}
