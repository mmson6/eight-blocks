// Coffee for somebody else (Web 12.9 and 12.12; docs/FLOWS.md, situation 38).

/** So long the friend can say where it goes. After that the giver has the money back. */
export const GIFT_DAYS = 14;
/** On a card in the box. */
export const LONGEST_GIFT_NOTE = 200;

/** Orders for its roast close, and that is the last moment for this one. Never later than the day the money goes back. */
export const giftAnswerBy = (orderBy: Date, giveUpAt: Date): Date =>
  orderBy < giveUpAt ? orderBy : giveUpAt;

export interface GiftThatWaits {
  readonly now: Date;
  readonly giveUpAt: Date;
  /** Another roast of this coffee still takes orders, and has room. */
  readonly hasNextRoast: boolean;
}
/** Orders for its roast close, and nobody has said where it goes. */
export const whenGiftWaits = (g: GiftThatWaits): "next_roast" | "money_back" =>
  g.now >= g.giveUpAt || !g.hasNextRoast ? "money_back" : "next_roast";
