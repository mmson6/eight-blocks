import { goesToCard, type RefundNow } from "@eightblocks/core/live";
import { day, dayAt, monthDay, usd, withDot } from "./base";
import { friendOf } from "./orders";
import { type Says, say } from "./says";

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

interface RefundInWords {
  readonly state: RefundNow<string>;
  readonly amountCents: number;
}
const REFUND: Says<RefundNow<string>, [cents: string, timeZone: string, today: string], string> = {
  waiting: (_, cents) => `${cents}, we are sending it`,
  on_its_way: ({ by }, cents, _, today) =>
    `${cents}, your bank has it. On your statement by ${day(by, today)}`,
  there: ({ by }, cents, _, today) => `${cents}, your bank has it. On your statement by ${day(by, today)}`,
  by_their_bank: (_, cents) => `You have ${cents} from your bank, because you asked it about this payment.`,
  came_back: (_, cents) =>
    `The card is closed, so ${cents} came back to us. It is still yours: answer our email and tell us how you want it.`,
  paid_otherwise: ({ at, how }, cents, timeZone) =>
    `The card is closed, so we paid ${cents} another way on ${monthDay(dayAt(at, timeZone))}: ${withDot(how)}`,
};
/** Where the money of a refund is. */
export const whereRefundIs = (r: RefundInWords, timeZone: string, today: string): string =>
  say(REFUND, r.state, usd(r.amountCents), timeZone, today);
/** The refunds that came back because the card is closed, and how the money still gets to them. */
export const closedCard = (o: {
  readonly refunds: readonly RefundInWords[];
  readonly shop: { readonly timeZone: string };
  readonly today: string;
}): string[] =>
  o.refunds.filter((r) => !goesToCard(r.state)).map((r) => whereRefundIs(r, o.shop.timeZone, o.today));

/** What goes back to the card, or is there already. `last` null: nothing does. */
export function backOnCard<R extends RefundInWords>(refunds: readonly R[]) {
  const all = refunds.flatMap((r) => (goesToCard(r.state) ? [{ ...r, state: r.state }] : []));
  return { cents: all.reduce((n, r) => n + r.amountCents, 0), last: all.at(-1) ?? null, all };
}
