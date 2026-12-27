import * as w from "@eightblocks/words";
import type { Mail } from "./render";

// Emails that somebody asked for: "Tell me when" (Web 5.24 and its neighbors).

/** 5.24. Says only that it worked. The button takes it back. */
export function tellMeWhen(d: { readonly shop: string; readonly forgetUrl: string }): Mail {
  return {
    subject: `We will tell you when ${w.shortShop(d.shop)} opens`,
    blocks: [
      { title: "You are on the list." },
      {
        text: `One email, on the day ${d.shop} opens on Eight Blocks. Changed your mind? Use the button and we forget you asked.`,
      },
      { button: "Do not tell me", to: d.forgetUrl, quiet: true },
    ],
  };
}

/** 5.9 with the words of a shop that was away: "You can order from Blue Door again". */
export function roasterIsBack(d: {
  readonly shop: string;
  readonly next: { readonly roastOn: string; readonly orderBy: string } | null;
  readonly timeZone: string;
  readonly today: string;
  readonly url: string;
}): Mail {
  return {
    subject: `You can order from ${d.shop} again`,
    blocks: [
      { title: `${w.shortShop(d.shop)} is back.` },
      {
        text: d.next
          ? `Their next roast is ${w.day(d.next.roastOn, d.today)}. Order by ${w.dayAndTime(d.next.orderBy, d.timeZone, d.today)}.`
          : "They take orders again, and the bags on their shelf are ready.",
      },
      { button: "See their coffees", to: d.url },
    ],
    why: "You asked us to tell you. This is the only email about them, unless you follow them.",
  };
}

/** 5.9. Once, on the first day of a shop somebody asked about. `near`: they want to hear about every new one. */
export function roasteryOpened(d: {
  readonly shop: string;
  readonly near?: boolean;
  readonly next: { readonly roastOn: string; readonly orderBy: string } | null;
  readonly discountCents: number | null;
  readonly timeZone: string;
  readonly today: string;
  readonly url: string;
}): Mail {
  return {
    subject: d.near ? `New near you: ${d.shop}` : `You can order from ${d.shop} now`,
    blocks: [
      { title: `${d.shop} is on Eight Blocks.` },
      ...(d.next
        ? [
            {
              text: `Their first roast here is ${w.day(d.next.roastOn, d.today)}. Order by ${w.dayAndTime(d.next.orderBy, d.timeZone, d.today)}.`,
            },
          ]
        : [{ text: "Their first coffees are ready now." }]),
      ...(d.discountCents
        ? [
            {
              panel: `${w.usd(d.discountCents)} off your first order`,
              text: "Taken off in your bag. No code.",
            },
          ]
        : []),
      { button: "See their coffees", to: d.url },
    ],
    why: d.near
      ? "You want to hear about new roasters near you. This is the only email about this one, unless you follow them."
      : "You asked us to tell you. This is the only email about them, unless you follow them.",
  };
}

/** 5.9. Somebody was too far away, and now we open where they are. Once. */
export const cityOpens = (d: {
  readonly city: string;
  readonly roasters: number;
  readonly open: number;
  readonly url: string;
}): Mail => ({
  subject: `We are in ${d.city} now`,
  blocks: [
    { title: `You can look at ${w.count(d.roasters, "roaster")} near you.` },
    {
      text:
        d.open === 0
          ? "Nobody takes orders here yet. Each page says how to reach them, and you can ask to hear when they start."
          : `${w.sentence(w.numberWord(d.open))} of them ${d.open === 1 ? "takes" : "take"} orders here, roasted after you order.`,
    },
    { button: `See ${d.city}`, to: d.url },
  ],
  why: "You asked us to tell you when we open where you are. This is the only email about it.",
});
