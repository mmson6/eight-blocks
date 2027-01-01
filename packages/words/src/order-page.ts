import { dayAt, monthDay, usd, withDot } from "./base";
import { friendOf } from "./orders";

// What the page of an order says on the website and in the app alike.

/** A roast was stopped, and we have not written to them yet. */
export const LOOKS_FIRST = "We look at this roast first. Please wait for our email.";

/**
 * Nobody should drink it, and we have not written to them yet. The page has no stop to show then, so this goes before everything else on it: also
 * when the money went back, or when we have asked something.
 */
export const untoldDanger = (o: {
  readonly state: { readonly is: string };
  readonly stops: readonly { readonly kind: string; readonly fineAgain: boolean }[];
  readonly gift: { readonly to: string } | null;
}): { readonly title: string; readonly text: string } | null =>
  o.state.is === "do_not_drink" && !o.stops.some((s) => s.kind === "safety" && !s.fineAgain)
    ? {
        title: o.gift ? `Please tell ${friendOf(o.gift)} not to drink it` : "Please do not drink this one",
        text: LOOKS_FIRST,
      }
    : null;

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
