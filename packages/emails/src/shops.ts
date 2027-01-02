import { SCORE_DAYS } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Mail } from "./render";

// To the team of a shop: their page, their team, their money.

/** 5.29. To all owners. `again`: three days later, when the pause has no last day. */
export function ordersPaused(d: {
  readonly shop: string;
  readonly at: string;
  readonly until: string | null;
  readonly timeZone: string;
  readonly today: string;
  readonly open: number;
  readonly again: boolean;
  /** It was on, and ends on another day now. */
  readonly changed: boolean;
  readonly url: string;
}): Mail {
  const when =
    w.dayAt(d.at, d.timeZone) === d.today
      ? `today at ${w.time(d.at, d.timeZone)}`
      : `on ${w.dayAndTime(d.at, d.timeZone, d.today)}`;
  const waiting =
    d.open === 0
      ? "Nothing is left to roast."
      : d.open === 1
        ? "The order you already have still needs roasting."
        : `The ${d.open} orders you already have still need roasting.`;
  if (d.changed)
    return {
      subject: d.until ? `Your break ends on ${w.day(d.until, d.today)} now` : "Your break has no end now",
      blocks: [
        { title: "Your break has another end." },
        {
          text: `${
            d.until
              ? `We turn orders on again on ${w.day(d.until, d.today)} at 8:00 am.`
              : "New orders stay paused until you turn them on."
          } You paused ${d.shop} ${when}. ${waiting}`,
        },
        { button: "Open my page", to: d.url },
      ],
    };
  return {
    subject: d.again ? "Your orders are still paused" : "New orders are paused",
    blocks: [
      { title: d.again ? "Still paused?" : "New orders are paused." },
      {
        text: `You paused ${d.shop} ${when}. ${waiting} ${
          d.until
            ? `We turn orders on again on ${w.day(d.until, d.today)} at 8:00 am.`
            : d.again
              ? "If that is how you want it, you do not have to do anything. We do not ask again."
              : "Turn it back on whenever you like."
        }`,
      },
      { button: "Open my page", to: d.url },
    ],
  };
}

/** 5.69. The morning after a night in which something was new in their own store. */
export function storeChanged(d: {
  readonly prices: readonly string[];
  readonly soldOut: readonly string[];
  readonly back: readonly string[];
  readonly gone: readonly string[];
  readonly fresh: number;
  readonly url: string;
}): Mail {
  const all = d.prices.length + d.soldOut.length + d.back.length + d.gone.length + d.fresh;
  const seen = [
    d.prices.length > 0
      ? `${d.prices.length === 1 ? "a new price" : "new prices"} for ${w.list(d.prices)}`
      : "",
    d.soldOut.length > 0 ? `${w.list(d.soldOut)} sold out` : "",
    d.back.length > 0 ? `${w.list(d.back)} back on sale` : "",
    d.gone.length > 0 ? `${w.list(d.gone)} taken away` : "",
    d.fresh > 0 ? w.count(d.fresh, "new coffee").replace(/^1 /, "one ") : "",
  ].filter(Boolean);
  return {
    subject: `${w.count(all, "change")} in your own store`,
    blocks: [
      { title: all === 1 ? "Take it over?" : "Take them over?" },
      { text: `Last night we saw ${w.list(seen)} in your own store. Nothing changed here yet.` },
      { button: all === 1 ? "Look at it" : `Look at the ${all} changes`, to: d.url },
    ],
  };
}

/** 5.12 for whoever wants one email a day. */
export function ordersOfTheDay(d: {
  readonly orders: readonly {
    readonly name: string;
    readonly bags: number;
    /** null: from the shelf. */
    readonly roastOn: string | null;
    readonly get: "pickup" | "shipping";
  }[];
  readonly receivesCents: number;
  readonly today: string;
  readonly todayUrl: string;
  readonly settingsUrl: string;
}): Mail {
  const n = d.orders.length;
  const many = `${w.sentence(w.numberWord(n))} new ${n === 1 ? "order" : "orders"}`;
  const shown = d.orders.slice(0, 12);
  return {
    subject: `${many} today`,
    blocks: [
      { title: `${many} today.` },
      {
        facts: [
          ...shown.map(
            (o) =>
              [
                w.shortName(o.name),
                `${w.count(o.bags, "bag")} ${o.roastOn ? `for ${w.roastOf(o.roastOn, d.today)}` : "from your shelf"}, ${o.get === "pickup" ? "pickup" : "by mail"}`,
              ] as const,
          ),
          ...(n > shown.length ? [["And", w.count(n - shown.length, "more order")] as const] : []),
          ["You receive", w.usd(d.receivesCents)] as const,
        ],
      },
      { button: "Open today", to: d.todayUrl },
    ],
    foot: `Rather an email for each order? [Change it](${d.settingsUrl})`,
  };
}

/** Bags that nobody has picked up, on the third morning. No amounts, so that staff can read it, too. */
export function pickupsWait(d: {
  readonly orders: readonly {
    readonly name: string;
    readonly bags: number;
    readonly until: string;
    readonly url: string;
  }[];
  readonly readyOn: string;
  /** When we write to the customers ourselves, before the last day. */
  readonly remindOn: string;
  readonly today: string;
  readonly listUrl: string;
  readonly settingsUrl: string;
}): Mail {
  const [first] = d.orders;
  const one = d.orders.length === 1 ? first : undefined;
  const ours = d.orders.some((o) => d.remindOn < o.until)
    ? `We remind ${one ? "them" : "everybody"} on ${w.day(d.remindOn, d.today)} and on the last day.`
    : `We remind ${one ? "them" : "everybody"} on the last day.`;
  return {
    subject: one
      ? `${w.shortName(one.name)} has not picked up yet`
      : `${w.sentence(w.numberWord(d.orders.length))} pickups are still waiting`,
    blocks: [
      { title: "Still on your shelf." },
      { text: `Ready since ${w.day(d.readyOn, d.today)}, and nobody has come.` },
      {
        facts: d.orders
          .slice(0, 12)
          .map((o) => [w.shortName(o.name), `${w.count(o.bags, "bag")}, until ${w.day(o.until, d.today)}`]),
      },
      { text: `${ours} You can write to them, too: open the order and press “Send a message”.` },
      one ? { button: "Open the order", to: one.url } : { button: "Open the list", to: d.listUrl },
    ],
    foot: `You do not need this email? [Change it](${d.settingsUrl})`,
  };
}

/** 5.39. Two of them at most, and only when nothing happened for some days. */
export function stepsLeft(d: {
  readonly left: readonly w.SetupStepWord[];
  readonly asked: number;
  readonly url: string;
}): Mail {
  const asked =
    d.asked > 0
      ? [{ text: `${w.count(d.asked, "person", "people")} already asked to be told when you open.` }]
      : [];
  if (d.left.length === 0) {
    return {
      subject: "Only the day is missing",
      blocks: [
        { title: "Everything is there." },
        { text: "Choose the day you open. We look at your page once, and then people can order." },
        ...asked,
        { button: "Choose a day", to: d.url },
      ],
    };
  }
  const title = `${w.sentence(w.numberWord(d.left.length))} ${d.left.length === 1 ? "step" : "steps"} left`;
  return {
    subject: title,
    blocks: [
      { title: `${title}.` },
      { facts: d.left.map((s) => [w.SETUP_STEPS[s].name, w.setupMinutes(s)] as const) },
      ...asked,
      { button: "Finish", to: d.url },
    ],
  };
}

/** 5.27. Thirty days before a trial or the time as an early partner ends, or a fee goes up. */
export function feeChanges(d: {
  readonly plan: "trial" | "partner" | "other";
  /** One of us gave it a cheaper one. That needs no notice. */
  readonly goesDown: boolean;
  /** The last day on today's rates, and the first one on the new ones. */
  readonly lastDay: string;
  readonly firstDay: string;
  readonly rates: { readonly first: number; readonly repeat: number; readonly own: number };
  /** The new plan ends too, on this day, and then a first order costs this. */
  readonly after: { readonly lastDay: string; readonly first: number } | null;
  readonly today: string;
  readonly calculatorUrl: string;
  /** null: the shop has signed and not opened yet. */
  readonly noticeUrl: string | null;
  /** A notice is running. It keeps today's rates until its last order, and hears of the change in case it stays. */
  readonly leaves: boolean;
}): Mail {
  const last = w.monthDay(d.lastDay);
  const title = d.goesDown
    ? `Your fees ${d.firstDay < d.today ? "went" : "go"} down ${d.firstDay === d.today ? "today" : `on ${w.monthDay(d.firstDay)}`}`
    : {
        trial: `Your free trial ends on ${last}`,
        partner: `Your time as an early partner ends on ${last}`,
        other: `Your fees change on ${w.monthDay(d.firstDay)}`,
      }[d.plan];
  return {
    subject: title,
    blocks: [
      { title: `${title}.` },
      {
        text: `From ${w.monthDay(d.firstDay)}: ${w.feesSay(d.rates, d.after)}. Orders before that day keep the rate of their day.`,
      },
      { button: "See what you would keep", to: d.calculatorUrl, quiet: true },
      ...(d.goesDown
        ? []
        : [
            {
              small: d.leaves
                ? "You have given notice, so this is only for you if you stay."
                : d.noticeUrl
                  ? `Not for you? [Give notice](${d.noticeUrl}) before ${w.monthDay(d.firstDay)}, and today’s rate stays until your last order.`
                  : "Not for you? You have not opened yet, so you owe us nothing. Answer this email, and we take your shop back.",
            },
          ]),
    ],
  };
}

/** 5.27 once more: what we had written about does not happen. */
export function feesStay(d: {
  readonly firstDay: string;
  /** A notice still counts, and maybe they gave it because of this. `url`: where they take it back. null: it is one of ours. */
  readonly leaves: { readonly lastDay: string; readonly url: string | null } | null;
  /** Another change is on its way already. */
  readonly anotherComes: boolean;
}): Mail {
  const { anotherComes, leaves } = d;
  const subject = anotherComes ? "That change of your fees does not come" : "Your fees stay as they are";
  const title = anotherComes || leaves ? subject : "Nothing changes after all";
  const then = anotherComes
    ? " Another one comes instead, and it has a letter of its own."
    : leaves
      ? ""
      : " What you pay today goes on, and you do not have to do anything.";
  const whose = leaves?.url
    ? "But you have given notice, and that still counts"
    : "The notice that we gave you still counts";
  const back = leaves?.url ? " You can take it back until that day." : "";
  return {
    subject,
    blocks: [
      { title: `${title}.` },
      { text: `We wrote to you that your fees change on ${w.monthDay(d.firstDay)}. They do not.${then}` },
      ...(leaves ? [{ text: `${whose}: new orders end after ${w.monthDay(leaves.lastDay)}.${back}` }] : []),
      ...(leaves?.url ? [{ button: "Take it back", to: leaves.url }] : []),
    ],
  };
}

/** 5.27 with other words: a new agreement, thirty days before it counts. */
export const agreementChanges = (d: {
  readonly startsOn: string;
  readonly changes: readonly string[];
  readonly url: string;
  /** null: the shop has signed and not opened yet. */
  readonly noticeUrl: string | null;
}): Mail => ({
  subject: `Our agreement changes on ${w.monthDay(d.startsOn)}`,
  blocks: [
    { title: `Please read and sign by ${w.monthDay(d.startsOn)}.` },
    { text: d.changes.length === 1 ? "One thing is different:" : "This is different:" },
    ...d.changes.map((text) => ({ text: `• ${text}` })),
    { button: "Read it and sign", to: d.url },
    {
      small: `Without a signature new orders wait from that day on, and paid ones go on.${
        d.noticeUrl
          ? ` Not for you? [Give notice](${d.noticeUrl}) before, and the old one stays until your last order.`
          : ""
      }`,
    },
  ],
});

/** We found a mistake in the new text, and took it back before its first day. */
export const agreementStays = (d: { readonly startsOn: string }): Mail => ({
  subject: "Our agreement stays as it is",
  blocks: [
    { title: "You do not have to sign anything." },
    {
      text: `We wrote to you about a new agreement from ${w.monthDay(d.startsOn)}. We took it back. The one that you have signed goes on.`,
    },
  ],
});

/** 5.32. The bank asks us, and the shop has nothing to do. */
export function cardDispute(d: {
  readonly number: string;
  /** What the bank wants to know: did they get it, or something else. */
  readonly asksIfTheyGotIt: boolean;
  readonly get: "pickup" | "shipping";
  /** It has not left the shop, so there is nothing that proves anything. */
  readonly isInShop: boolean;
  /** All of it went back before the bank asked. */
  readonly isPaidBack: boolean;
  readonly url: string;
}): Mail {
  const isPickup = d.get === "pickup";
  const we = d.isPaidBack
    ? "All of the money had gone back before, and that is what we show them. You do not need to do anything, and your payout does not change."
    : d.isInShop
      ? `It is still with you. We answer the bank. You can ${isPickup ? "hand it over" : "mail it"} like every other one, and your payout does not change.`
      : `We send them ${isPickup ? "the time and the name of the pickup" : "what the mail says about the box"}. You do not need to do anything, and your payout does not change.`;
  return {
    subject: "A customer disputed a payment with their bank",
    blocks: [
      { title: "A payment is disputed." },
      {
        text: `${
          d.asksIfTheyGotIt && !d.isPaidBack
            ? `The bank asks for proof that order ${d.number} ${isPickup ? "was picked up" : "arrived"}.`
            : `The bank asks about the payment for order ${d.number}.`
        } ${we}`,
      },
      { button: "See the order", to: d.url, quiet: true },
    ],
  };
}

/** 5.31 */
export function taxFormReady(d: { readonly year: number; readonly url: string }): Mail {
  return {
    subject: `Your 1099-K for ${d.year} is ready`,
    blocks: [
      { title: "Your 1099-K is ready." },
      {
        text: `Stripe made it and sent it to you. It shows the total customers paid you in ${d.year} before fees. The yearly statement next to it shows the fees, so your accountant can match the two.`,
      },
      { button: "Open the yearly statement", to: d.url },
    ],
  };
}

/** 5.14. To the public address of a page without orders, once a month. */
export function howManyLooked(d: {
  readonly shop: string;
  /** "2027-03-01" */
  readonly month: string;
  readonly looked: number;
  readonly website: number;
  readonly asked: number;
  readonly pageUrl: string;
  /** Claimed: nobody has to claim it anymore. */
  readonly next: { readonly label: "Claim it" | "Take orders here"; readonly url: string };
  readonly removeUrl: string;
}): Mail {
  const month = w.monthName(d.month);
  return {
    subject: `${w.count(d.looked, "person", "people")} looked at your page in ${month}`,
    blocks: [
      { title: `${d.shop}, ${month} ${d.month.slice(0, 4)}` },
      {
        facts: [
          ["People who viewed your page", String(d.looked)],
          ["Went to your website", String(d.website)],
          ["Asked to be told when they can order here", String(d.asked)],
        ],
      },
      {
        text:
          d.next.label === "Claim it"
            ? "Your page on Eight Blocks is free. Claim it to fix the hours or add photos. Turn on orders when you want to."
            : "Your page on Eight Blocks is free. Turn on orders when you want to.",
      },
      { button: "See your page", to: d.pageUrl },
      { button: d.next.label, to: d.next.url, quiet: true },
    ],
    why: "We send this once a month to the address on your website.",
    foot: `Do you not want a page here? [Remove my page](${d.removeUrl})`,
  };
}

/** 5.40 */
export function pageRemoved(d: { readonly shop: string }): Mail {
  return {
    subject: "We removed your page",
    blocks: [
      { title: "Your page is removed." },
      {
        text: `${d.shop} no longer appears on Eight Blocks. We keep the name on a private list so we do not add it again by mistake.`,
      },
    ],
  };
}

/** How a shop stands has changed (Web 13.3). `missed`: "Orders you cancelled: 4.1%, the goal is 2.5% or less". */
export function scorecard(d: {
  readonly what: "warned" | "behind" | "hidden" | "back";
  readonly missed: readonly { readonly name: string; readonly you: string; readonly goal: string }[];
  readonly url: string;
}): Mail {
  const numbers = d.missed.map((m) => `${m.name}: ${m.you}. The goal is ${m.goal}.`);
  const several = d.missed.length > 1 ? `${w.sentence(w.numberWord(d.missed.length))} goals` : null;
  const says = {
    warned: {
      subject: several ? `${several} of your scorecard are missed` : "One goal of your scorecard is missed",
      title: several ? `${several} are missed.` : "One goal is missed.",
      text: "Nothing changes now. If it is still so in a month, your coffees stand behind the others in our lists until the number is back.",
    },
    behind: {
      subject: "Your coffees stand behind the others for now",
      title: "Your coffees stand behind the others for now.",
      text: `Two months in a row a goal was missed. Everybody can still find and buy your coffees. As soon as the last ${SCORE_DAYS} days meet every goal, they stand where they were, by themselves.`,
    },
    hidden: {
      subject: "New customers do not see your coffees for now",
      title: "New customers do not see your coffees for now.",
      text: `Three months in a row a goal was missed. Whoever has bought from you or follows you still sees everything, and your own page and your code work as always. As soon as the last ${SCORE_DAYS} days meet every goal, everybody sees them again, by themselves.`,
    },
    back: {
      subject: "Your coffees stand with the others again",
      title: "Your coffees stand with the others again.",
      text: `The last ${SCORE_DAYS} days are fine. You have nothing to do.`,
    },
  }[d.what];
  return {
    subject: says.subject,
    blocks: [
      { title: says.title },
      ...(d.what === "back" ? [] : numbers.map((text) => ({ text }))),
      { text: says.text },
      { button: "See your scorecard", to: d.url },
      ...(d.what === "back"
        ? []
        : [
            {
              small:
                "Did something happen that these numbers do not know? Answer this email, and one of us looks.",
            },
          ]),
    ],
  };
}
