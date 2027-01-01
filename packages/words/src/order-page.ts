import { dayAt, monthDay, usd, withDot } from "./base";

// What the page of an order says on the website and in the app alike.

/** A roast that nobody should drink, and this bag of it did not stay in the shop. It goes before everything else that stands on the page. */
export const isUnsafe = (o: {
  readonly stops: readonly { readonly kind: string; readonly fineAgain: boolean; readonly stayed: boolean }[];
}): boolean => o.stops.some((s) => s.kind === "safety" && !s.fineAgain && !s.stayed);

/** "Visa ending 6411", or without a name when the card is not known. */
export const cardOf = (card: string | null): string => card ?? "your card";
export const toCard = (card: string | null): string => `to ${cardOf(card)}`;

interface ClosedCard {
  readonly status?: string;
  readonly amountCents: number;
  /** How one of us paid it instead. */
  readonly otherWay: { readonly at: string; readonly how: string } | null;
}
/** A refund that the bank sent back, because the card is closed, and how it still gets to them. */
export const refundCameBack = (r: ClosedCard, timeZone: string): string =>
  r.otherWay
    ? `The card is closed, so we paid ${usd(r.amountCents)} another way on ${monthDay(dayAt(r.otherWay.at, timeZone))}: ${withDot(r.otherWay.how)}`
    : `The card is closed, so ${usd(r.amountCents)} came back to us. It is still yours: answer our email and tell us how you want it.`;
/** All of them, a sentence or two for each. */
export const closedCard = (o: {
  readonly refunds: readonly ClosedCard[];
  readonly shop: { readonly timeZone: string };
}): string[] => o.refunds.filter((r) => r.status === "failed").map((r) => refundCameBack(r, o.shop.timeZone));
