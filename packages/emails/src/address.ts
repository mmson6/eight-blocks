import * as w from "@eightblocks/words";
import { whyYou } from "./gifts";
import type { OrderInMail } from "./orders";
import type { Mail } from "./render";

/** What the mail says about an address, in one line and in one more (docs/WORDS.md, part 1). */
const PROBLEM: Readonly<Record<string, readonly [string, string]>> = {
  unit_missing: [
    "Is the apartment missing?",
    "USPS knows this address, but it has several apartments. Without the number the box may come back.",
  ],
  number_unknown: [
    "USPS does not know this number.",
    "Please look at the street and the number once more. A box sent there may come back.",
  ],
  did_you_mean: [
    "The street and the ZIP code do not fit.",
    "USPS knows it with another town or ZIP code. Please look at it once more.",
  ],
};
const UNKNOWN = [
  "USPS does not know this address.",
  "A box sent there may come back, and sending it again costs the postage.",
] as const;

/** The question of 2.10, when the mail was silent while somebody typed the address. Looks like 5.45. */
export function addressQuestion(
  o: OrderInMail,
  d: {
    readonly says: string;
    readonly address: string;
    /** Where it can be changed. Orders have closed: where they can write to us, and a friend cannot. */
    readonly url: string | null;
    readonly changeUntil: string | null;
    /** Their friend has typed it, so the friend is asked. */
    readonly giftFrom: string | null;
  },
): Mail {
  const [title, why] = PROBLEM[d.says] ?? UNKNOWN;
  const names = w.eachCoffee(o.bags).map((b) => b.name);
  const what = o.gift && !d.giftFrom ? `Your gift for ${o.gift.to}` : `Your ${w.list(names)}`;
  const goes = names.length === 1 || what.startsWith("Your gift") ? "goes" : "go";
  const closed = d.giftFrom
    ? `If it is not right, please tell ${d.giftFrom}, who can write to us.`
    : "Please tell us what is right.";
  return {
    subject: "Is this address right?",
    blocks: [
      { title },
      { text: `${what} ${goes} to ${d.address}. ${why}` },
      ...(d.url ? [{ button: d.changeUntil ? "Look at the address" : "Write to us", to: d.url }] : []),
      {
        small: d.changeUntil
          ? `You can change it until ${w.dayAndTime(d.changeUntil, o.timeZone, o.today)}. It is right? Then there is nothing to do.`
          : `Orders for this roast have closed. ${closed} It is right as it is? Then there is nothing to do.`,
      },
    ],
    ...(d.giftFrom ? { foot: whyYou(d.giftFrom) } : {}),
  };
}
