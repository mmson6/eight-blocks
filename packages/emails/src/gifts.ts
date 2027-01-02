import * as w from "@eightblocks/words";
import type { OrderInMail } from "./orders";
import type { Mail } from "./render";

// Coffee for somebody else (Web 12.9, 12.12). The friend gets one letter with a question, one more if a roast went by, and one when
// the box is on its way. None of them says a price, and none carries the note: it waits on the page and on the card, so nobody can
// send words of their own through our mail.

const picture = (o: OrderInMail) =>
  o.bags[0]?.photo ? [{ photo: o.bags[0].photo, alt: `Bag of ${o.bags[0].name}` }] : [];
const bagsOf = (o: OrderInMail): string => {
  const [b] = o.bags;
  if (!b) return "Coffee";
  return b.quantity === 1
    ? `A bag of ${b.name}`
    : `${w.sentence(w.numberWord(b.quantity))} bags of ${b.name}`;
};

/** 5.53 */
export function giftAsk(
  o: OrderInMail,
  d: {
    readonly from: string;
    readonly to: string;
    readonly url: string;
    readonly answerBy: string;
    /** A roast went by without an answer. */
    readonly again: boolean;
  },
): Mail {
  // With its date, because many read it days later.
  const until = w.dayAndTime(d.answerBy, o.timeZone, o.today);
  const roast = o.roastOn ? w.day(o.roastOn, o.today) : "the next roast day";
  return {
    subject: d.again ? `Your coffee from ${d.from} still waits` : `${d.from} sent you coffee`,
    blocks: [
      ...picture(o),
      { title: d.again ? `It still waits for you, ${d.to}.` : `Coffee from ${d.from}.` },
      {
        text: d.again
          ? `${bagsOf(o)} from ${o.shop}. The last roast went by without an address, so it waits for ${roast}. Tell us where to send it and how you make coffee.`
          : `${bagsOf(o)}, roasted for you by ${o.shop} on ${roast}. Tell us where to send it and how you make coffee.`,
      },
      { button: "Choose", to: d.url },
      {
        small: `Please answer by ${until}, so it makes that roast. Later is fine too, then it goes in the next one. You do not want it? Then there is nothing to do.`,
      },
    ],
    foot: whyYou(d.from),
  };
}

/** Whoever reads this has never given us their email. */
export const whyYou = (from: string): string =>
  `${from} gave us your email for this gift. We write to you about it, and about nothing else.`;

/** 5.7, to the friend. */
export function giftShipped(
  o: OrderInMail,
  d: {
    readonly from: string;
    readonly url: string;
    /** Something was wrong with the first one, so they have had this letter before. */
    readonly isNewBag: boolean;
    /** The day that the mail names. */
    readonly on: string | null;
  },
): Mail {
  const arrives = d.on ? { from: d.on, until: d.on } : o.arrives;
  return {
    subject: `${d.isNewBag ? "Another bag" : "Your coffee"} from ${d.from} is on its way`,
    blocks: [
      ...picture(o),
      { title: arrives ? `Arrives ${w.days(arrives.from, arrives.until)}.` : "On its way." },
      {
        text: `${d.isNewBag ? "It comes for the first one. " : ""}${o.shop} roasted it${o.roastedOn ? ` on ${w.day(o.roastedOn, o.today)}` : ""} and gave it to USPS.${
          o.best ? ` It tastes best from ${w.monthDay(o.best.from)}.` : ""
        }`,
      },
      { button: "See where it is", to: d.url },
    ],
    foot: whyYou(d.from),
  };
}

/** To the giver: nobody said where it goes. Looks like 5.8. */
export function giftOver(
  o: OrderInMail,
  d: {
    readonly to: string;
    readonly amountCents: number;
    readonly card: string | null;
    readonly points: number;
  },
): Mail {
  const points = d.points > 0 ? ` The ${w.points(d.points)} you used are back already.` : "";
  return {
    subject: `${d.to} did not answer, so your money is back`,
    blocks: [
      { title: `${w.usd(d.amountCents)} is on its way back.` },
      {
        text: `We asked ${d.to} where your coffee goes and heard nothing. So nothing was roasted for it. The money goes to ${d.card ?? "your card"} in ${w.BANK_TAKES}.${points}`,
      },
      { button: "See the order", to: o.url, quiet: true },
    ],
  };
}

/** To the giver: the letter to the friend came back. Looks like 5.45. */
export function giftUnreachable(o: OrderInMail, d: { readonly to: string; readonly email: string }): Mail {
  return {
    subject: `Our email to ${d.to} came back`,
    blocks: [
      { title: `${d.to} has not heard about it yet.` },
      {
        text: `The email to ${d.email} did not arrive. Give us another address, or tell us yourself where the coffee goes.`,
      },
      { button: "Fix it", to: o.url },
    ],
  };
}
