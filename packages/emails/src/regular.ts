import { isNotSo, type NotSo } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Mail } from "./render";

// The same coffee again and again (version 1.1): it begins, it is about to be charged, a card did not work, one is skipped, it
// waits, it goes on, it ends. Each says what is charged and how to stop, because people forget what they said yes to.

export interface RegularInMail {
  readonly coffee: string;
  readonly grind: string;
  readonly shop: string;
  readonly quantity: number;
  readonly everyWeeks: number;
  readonly get: "pickup" | "shipping";
  readonly unitCents: number;
  readonly shippingCents: number;
  /** "Visa ending 6411" */
  readonly card: string;
  readonly timeZone: string;
  readonly today: string;
  readonly photo: string | null;
  /** Its page, with "Skip", "Change" and "Stop". */
  readonly url: string;
}

const why = "You get this coffee regularly.";
const bags = (r: RegularInMail): string =>
  r.quantity === 1
    ? `A bag of ${r.coffee} goes`
    : `${w.sentence(w.count(r.quantity, "bag"))} of ${r.coffee} go`;
const picture = (r: RegularInMail) => (r.photo ? [{ photo: r.photo, alt: `Bag of ${r.coffee}` }] : []);

/** 5.49. The law wants what somebody said yes to in a form they can keep, and how to end it. */
export function regularStarted(
  r: RegularInMail,
  d: { readonly next: readonly string[]; readonly terms: string },
): Mail {
  return {
    subject: `${r.coffee}, ${w.everyWeeks(r.everyWeeks)}`,
    blocks: [
      ...picture(r),
      { title: `${w.sentence(w.everyWeeks(r.everyWeeks))}, until you stop.` },
      {
        facts: [
          ["Coffee", `${r.quantity > 1 ? `${r.quantity} × ` : ""}${r.coffee}, ${w.grind(r.grind)}`],
          ["Each time", `${w.usd(w.eachCents(r))} plus tax`],
          ["Charged to", `${r.card}, when orders for that roast close`],
          ...(d.next.length > 0 ? [["Next roasts", w.nextDays(d.next, r.today)] as const] : []),
        ],
      },
      {
        text: "We write the day before each charge. Skip, change or stop with one tap, no call and no email.",
      },
      { button: "Change or stop", to: r.url, quiet: true },
      { small: `What you said yes to: ${d.terms}` },
    ],
    why,
  };
}

/** 5.50. Eight in the morning of the day before. */
export function regularSoon(
  r: RegularInMail,
  d: {
    readonly roastOn: string;
    readonly chargeAt: string;
    readonly totalCents: number;
    /** A higher price, from the next one on. */
    readonly laterCents: number | null;
    /** The shop leaves, and there is no turn after this one until its last day. */
    readonly lastDay: string | null;
  },
): Mail {
  const at = w.until(d.chargeAt, r.timeZone, r.today).replace(/, (?=\d+:)/, " at ");
  return {
    subject: `Your ${r.coffee} roasts on ${w.nearDay(d.roastOn, r.today)}`,
    blocks: [
      ...picture(r),
      { title: `${w.usd(d.totalCents)} on ${w.partOfDay(d.chargeAt, r.timeZone)}.` },
      {
        text: `${bags(r)} into ${w.roastOf(d.roastOn, r.today)} at ${w.shortShop(r.shop)}. We charge ${r.card} on ${at}. Your bank may show it as pending until then.`,
      },
      ...(d.lastDay === null
        ? []
        : [
            {
              panel: "This is the last one",
              text: `${w.shortShop(r.shop)} sells here until ${w.day(d.lastDay, r.today)}. After that this stops by itself, and nothing more is charged.`,
            },
          ]),
      ...(d.laterCents === null || d.lastDay !== null
        ? []
        : [
            {
              panel: `From the next one on it is ${w.usd(d.laterCents)} plus tax`,
              text: `The price went up from ${w.usd(w.eachCents(r))}. This one still costs what it did.`,
            },
          ]),
      { button: "Skip this one", to: `${r.url}?look=skip`, quiet: true },
      { button: "Change something", to: r.url, quiet: true },
      { small: "Is it right? Then there is nothing to do." },
    ],
    why,
  };
}

/** 5.51 */
export function regularNoCard(
  r: RegularInMail,
  d: {
    readonly roastOn: string;
    readonly until: string;
    readonly totalCents: number;
    readonly because: string;
  },
): Mail {
  const reason =
    d.because === "ran_out"
      ? `${r.card} has ended. `
      : d.because === "not_enough"
        ? `There is not enough on ${r.card}. `
        : "";
  return {
    subject: "Your card did not work",
    blocks: [
      { title: `Your bank said no to ${w.usd(d.totalCents)}.` },
      {
        text: `${reason}Your coffee keeps its place in ${w.roastOf(d.roastOn, r.today)} until ${w.until(d.until, r.timeZone, r.today)}. Use another card before then, or skip this one.`,
      },
      { button: "Use another card", to: `${r.url}?look=card` },
    ],
    why,
  };
}

/** Nothing was charged this time, and why. */
export function regularSkipped(
  r: RegularInMail,
  d: {
    readonly because: "card" | "sold_out" | "no_roast" | "roast_full" | "shop_away" | "too_late";
    readonly on: string;
    /** `ifThere`: it is sold out, and nobody knows whether they have it by then. */
    readonly next: { readonly on: string; readonly ifThere: boolean } | null;
    /** Too many turns without a card that works. */
    readonly waits: boolean;
  },
): Mail {
  const shop = w.shortShop(r.shop);
  const on = w.day(d.on, r.today);
  const [title, text] = {
    card: [
      "No card worked, so we skipped one.",
      `Orders for the roast on ${on} have closed. Nothing was charged.`,
    ],
    sold_out: [
      `${r.coffee} is sold out this time.`,
      `${shop} has none for ${on}. We never swap a coffee without asking, so we skip this one. Nothing was charged.`,
    ],
    no_roast: [`${shop} has no roast around ${on}.`, "So we skip this one. Nothing was charged."],
    roast_full: [
      `The roast around ${on} is full.`,
      "So we skip this one. Nothing was charged. Sorry about that.",
    ],
    shop_away: [`${shop} takes a break.`, `There is no coffee from them around ${on}. Nothing was charged.`],
    too_late: [
      "We skipped one, and that was our mistake.",
      `We were too late for the roast on ${on}. Nothing was charged. Sorry about that.`,
    ],
  }[d.because] as [string, string];
  const next = d.waits
    ? " It was the third time, so your regular order waits until you pick a card that works."
    : d.next
      ? ` The next one roasts ${w.day(d.next.on, r.today)}${d.next.ifThere ? ", if they have it by then" : ""}.`
      : d.because === "shop_away"
        ? " It goes on by itself when they are back."
        : "";
  return {
    subject: d.waits ? `${r.coffee} waits for a card` : `No ${r.coffee} this time`,
    blocks: [
      { title },
      { text: `${text}${next}` },
      d.because === "card"
        ? { button: "Use another card", to: `${r.url}?look=card` }
        : { button: "See my regular order", to: r.url, quiet: true },
    ],
    why,
  };
}

/** It cannot go on by itself. Nothing is charged while it waits. */
export function regularWaits(
  r: RegularInMail,
  d: { readonly because: "card" | "coffee_gone" | NotSo },
): Mail {
  if (isNotSo(d.because)) {
    const { title, does, button } = w.wayIsOver(d.because, r.shop, r.get);
    return {
      subject: title,
      blocks: [
        { title: `${does}, or leave it.` },
        {
          text: `${title}, so your regular order for ${r.coffee} waits. Nothing is charged while it does.`,
        },
        { button, to: `${r.url}/change` },
      ],
      why,
    };
  }
  return d.because === "coffee_gone"
    ? {
        subject: `${r.coffee} is over`,
        blocks: [
          { title: "Pick another coffee, or leave it." },
          {
            text: `${r.shop} does not sell ${r.coffee} anymore. We never swap a coffee without asking, so your regular order waits. Nothing is charged while it does.`,
          },
          { button: "Pick another coffee", to: `${r.url}/change` },
        ],
        why,
      }
    : {
        subject: `${r.coffee} waits for a card`,
        blocks: [
          { title: "We need a card or an address." },
          {
            text: "One of them is gone from your account, so your regular order waits. Nothing is charged while it does.",
          },
          { button: "Set it right", to: r.url },
        ],
        why,
      };
}

/** A pause ends in a few days, as they said when they pressed it. */
export const regularGoesOn = (r: RegularInMail, d: { readonly on: string }): Mail => ({
  subject: `Your ${r.coffee} starts again`,
  blocks: [
    { title: `It goes on with the roast on ${w.day(d.on, r.today)}.` },
    {
      text: `You paused it until then. It is ${w.usd(w.eachCents(r))} plus tax each time, on ${r.card}. We write once more the day before the charge.`,
    },
    { button: "Pause it longer, or stop", to: r.url, quiet: true },
  ],
  why,
});

/** It is over. Also when somebody else pressed it: then this is how they notice. */
export function regularStopped(
  r: RegularInMail,
  d: {
    readonly because: "customer" | "us" | "shop_left" | "coffee_gone";
    readonly onItsWay: string | null;
    readonly coffeeUrl: string;
  },
): Mail {
  const text = {
    customer: "You can start again any time.",
    us: "We stopped it. If that surprises you, answer this email.",
    shop_left: `${r.shop} does not sell here anymore. Sorry about that.`,
    coffee_gone: `${r.shop} does not sell this coffee anymore.`,
  }[d.because];
  return {
    subject: `Stopped: ${r.coffee}, ${w.everyWeeks(r.everyWeeks)}`,
    blocks: [
      { title: "Stopped. No more charges." },
      { text: `${text}${d.onItsWay ? ` The one you paid for already still comes: ${d.onItsWay}.` : ""}` },
      { button: "See coffee near you", to: d.coffeeUrl, quiet: true },
    ],
    why: "You got this coffee regularly.",
  };
}
