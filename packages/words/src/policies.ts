import {
  COPY_DAYS,
  FORGET_AFTER_DAYS,
  KEEP_AFTER_HOLD_DAYS,
  KEEP_RECEIPTS_YEARS,
  NOTICE_DAYS,
  STOP_LATE_DAYS,
} from "@eightblocks/core/live";
import { BANK_TAKES, count, daysLong, list, sentence, span, stateName } from "./base";
import { GIFT_DAYS_IN_WORDS } from "./gifts";
import { moreDays, type Promises, workingHours } from "./help";

// The four policies (Web 11.3, 11.9 to 11.11). The numbers are promises: how long we keep something is KEEP_DAYS in core
// (use-cases/care/tidy.ts), and packages/backend/src/policies.test.ts compares the two. What a city decides by itself comes
// from its rules (Web 10.16). A change is written to everybody with
// an account 30 days before (docs/FLOWS.md, part 7). The lawyer reads these pages before the opening.

/** The day from which these texts count. */
export const POLICIES_FROM = "2027-01-04";

export type PolicyId = "refunds" | "terms" | "privacy" | "shipping-and-pickup";
export const POLICIES: readonly { readonly id: PolicyId; readonly title: string }[] = [
  { id: "refunds", title: "Refunds" },
  { id: "terms", title: "Terms" },
  { id: "privacy", title: "Privacy" },
  { id: "shipping-and-pickup", title: "Shipping and pickup" },
];

export interface PolicyPart {
  readonly title: string;
  readonly text: readonly string[];
  /** What, and for how long. */
  readonly rows?: readonly (readonly [what: string, rest: string])[];
}

/** What happened, and what somebody gets. The rule behind each line is `decideProblem` and docs/FLOWS.md, part 4. */
export const refunds = (p: Promises): readonly (readonly [what: string, get: string])[] => [
  ["You cancel before the order-by time", "Full refund"],
  ["You cancel after it", "No refund"],
  ["You cancel a bag that was ready when you bought it", "Full refund, until the roastery has set it aside"],
  ["Wrong coffee or grind, a bag missing or torn", "New bag or refund, your choice"],
  ["Roasted earlier than promised, burnt, or stale", "New bag or refund, your choice"],
  [`${sentence(daysLong(p.lateDays))} late, lost, or damaged in the mail`, "New bag or refund, your choice"],
  [
    "The roast moves to another day",
    "The new day, or a full refund. If it moves twice, we need your yes, or your money goes back",
  ],
  ["The roaster cannot make it, or is a day late", "Full refund"],
  [
    "The shop was closed during its own hours, or your bag was not ready",
    `${sentence(moreDays(p.closedDays))}, free shipping, or your money back`,
  ],
  ["Nobody can find your bag, or somebody else took it", "New bag or refund, your choice"],
  [
    "The box came back",
    "We send it again, or you pick it up. If it was a mistake by USPS, also your money back",
  ],
  ["It could make someone ill", "Full refund at once, and we stop that roast"],
  ["You do not like the taste", "Refund of the bag, once per customer"],
  [
    `Not picked up within ${count(p.holdDays, "day")}`,
    `No refund. It is yours for ${KEEP_AFTER_HOLD_DAYS} more days: come by, or we ship it once at your cost`,
  ],
];
export const REFUNDS_FIRST =
  "Coffee is food roasted for you, so we do not take it back. When something goes wrong we fix it first and work out whose fault it was later.";
export const refundsLast = (p: Promises): string =>
  `Report a problem from your order page within ${count(p.reportDays, "day")} of getting your coffee. If it could make someone ill, there is no deadline. Money back is what you paid for that bag, tax included. If nothing in the box was good, the postage comes back too. It goes to the card you paid with, in ${BANK_TAKES}.`;

export const terms = (p: Promises): readonly PolicyPart[] => [
  {
    title: "Who sells the coffee",
    text: [
      "Each roastery sells its own coffee. Eight Blocks takes the order and the payment, and passes both on. Your receipt names the roastery.",
    ],
  },
  {
    title: "Your order",
    text: [
      "You can cancel until the order-by time shown on the order. After that the coffee is roasted for you.",
    ],
  },
  {
    title: "Regular orders",
    text: [
      "One begins when you start it and pay for the first one. From then on we charge the card you picked every week, every two weeks or every four weeks, when orders for that roast close. The amount stands beside the button, and in an email the day before each charge.",
      "It goes on until you stop. There is no smallest number and no fee for stopping. Until orders for a roast close you can skip it, change it, pause it or stop it on its own page, without writing to us.",
      "If a price goes up, that email says so one turn before it counts, so you have time to change it or stop. A lower price counts at once.",
      "If the coffee is sold out, the roast is called off, or your card does not work, nothing is charged for that turn, and we tell you.",
    ],
  },
  {
    title: "Points, and bringing a friend",
    text: [
      "With an account your coffee brings points. The page “Your points” says how many, what one is worth, and when they end. They take money off coffee here. They are no money: they cannot be sold, passed on or paid out. When your money goes back for a bag, its points go back too.",
      `If they become worth less, or end sooner, we write to you ${NOTICE_DAYS} days before.`,
      "If somebody who has never ordered here comes through your link and has their first coffee, you both get points. How many stands on the page with your link. Points that somebody got by inviting themselves go back.",
    ],
  },
  {
    title: "Gifts",
    text: [
      "A gift is your order. You pay for it, you can cancel it until the order-by time, and you decide if something goes wrong. No price goes in the box.",
      `If we ask your friend where it goes and hear nothing, the bag waits for the next roast. After ${GIFT_DAYS_IN_WORDS} days your money goes back by itself.`,
      "Please give us the email or the address of somebody only if they are glad to get your coffee. We write to them about this gift and about nothing else.",
    ],
  },
  {
    title: "Cafés and offices",
    text: [
      "Whoever opens an account for a business says that they may order and pay for it. A roastery looks at a new business once and may say no. After that an order counts when you place it, and you can change it or call it off until orders for its roast close.",
      `What goes out stands on an invoice. If the invoice comes from us, it is due on the first of the next month, for all roasteries together. If it comes from a roastery, you pay the roastery, and its days count. When an invoice of ours is ${span(STOP_LATE_DAYS)} late, new orders wait until it is paid.`,
      "If something is wrong with a delivery, tell the roastery. It takes the money off your invoice. The refunds on the page “Refunds” are for people who buy for themselves.",
      "If you say that you sell the coffee on, the resale certificate you send has to be true. Without one, sales tax is on your invoice.",
    ],
  },
  {
    title: "Your account",
    text: [
      "You can buy without one. A regular order needs one. If you have one, you can close it at any time from your account page.",
    ],
  },
  {
    title: "Who can buy",
    text: ["You are 18 or older, or a parent lets you use their account."],
  },
  {
    title: "If your coffee takes longer",
    text: [
      "We write to you with the new day, and you can take your money back instead. If the day moves a second time, we need your yes. Without it your money goes back by itself.",
    ],
  },
  {
    title: "When things go wrong",
    text: [
      `Tell us within ${count(p.reportDays, "day")}. We decide within ${workingHours(p.answerHours)} for most reports, and you can ask us to look again.`,
    ],
  },
  {
    title: "Pictures and words",
    text: [
      "Roasteries put up their own. If something here is yours and should not be, write to us, and we look the same day.",
    ],
  },
  {
    title: "What others gave us",
    text: [
      "Our list of ZIP codes and their towns comes from GeoNames (geonames.org), under the license CC BY 4.0. Whoever drew the map stands on the map.",
    ],
  },
  {
    title: "If we change these terms",
    text: [
      `We write to everybody with an account ${NOTICE_DAYS} days before, and say what is different. What you ordered before keeps the old terms.`,
    ],
  },
];

export const PRIVACY: readonly PolicyPart[] = [
  {
    title: "In one sentence",
    text: ["We keep what it takes to get coffee to you, and we sell nothing about you."],
  },
  {
    title: "What we keep",
    text: [
      "To sell you coffee: your name, your email, your orders, and the address you ship to.",
      "If you have an account: your addresses, the roasters you follow, your taste, your shelf, and your notes.",
      "If a friend brought you: that your first order came through their link. They see how many came, never who. You see their first name.",
      "If you send a gift: the name of your friend, your note, and their email or their address. The roastery that packs it sees the names and the note.",
      "If somebody sends you a gift: your name, your email, and the address you give us. We use them for this one box. Whoever sent it sees your city, not your street.",
      "If something goes wrong: what you write to us or to a roastery here, and your photos. A phone number only if we have to call you about something unsafe, and only until we have.",
      "To keep your account safe: when you signed in, on which device, and in which city.",
    ],
  },
  {
    title: "Your card",
    text: [
      "The number goes straight to Stripe, the company that takes the payment. We never see it. We keep the last four digits, and a code made from the card and your address, so that the discount on a first order works once at each roaster. Nobody can turn the code back into them.",
      "If you let us remember a card for next time, Stripe keeps it, and you can remove it in your account.",
      "If you order something regularly, Stripe keeps the card you picked for it, and we charge it only on the days you agreed to.",
    ],
  },
  {
    title: "What roasteries see",
    text: [
      "Your name and your order. They see your address only when they ship to you. They do not see your email unless you were their customer first.",
      "If you press “I am here”: that you are at their counter. We send no position, and in the evening it is gone.",
      "If you send a friend: nothing about the friend. Whoever has the link that you gave them sees your name, your bag and the code, until it is picked up.",
    ],
  },
  {
    title: "Who else works with it",
    text: [
      "Stripe for the payment. USPS, and the service that prints its labels, for the address on the box. The company that sends our emails, and the ones that run our servers. Apple or Google, if you sign in with them. Each gets only its part, and only for this.",
      "The pictures of the map come from another company. When you open it, that company sees your address on the network, as every website does, and which part of the city you look at.",
    ],
  },
  {
    title: "What we never do",
    text: [
      "We do not sell or rent anything about you, and nobody pays us to show you an ad.",
      "While you look around, nobody else watches. On the payment page Stripe looks at your device and at how the page is used, to find fraud, not for ads. We do not follow you to other sites, so a “Do Not Track” setting has nothing to stop here.",
    ],
  },
  {
    title: "What stays in your browser",
    text: [
      "That you are signed in, what is in your bag, your neighborhood, and which roastery’s card or link brought you here, or which friend. While you send a gift, also what you typed about it, until you have paid or closed the page. That is all.",
      "We count how often a page is opened, with a code that changes every day. It does not say who you are. Against misuse we count in the same way how often something is asked for.",
    ],
  },
  {
    title: "Location",
    text: [
      "If you allow it, your browser finds the closest neighborhood by itself. Your exact position never reaches us.",
    ],
  },
  {
    title: "If you use our app",
    text: [
      "Your phone keeps your orders with their codes, your shelf and your guides, so that a pickup works without a signal. When you sign out, they go.",
      "If you let it show notices, Apple or Google brings them to your phone. For that we keep the address that your phone has there. The same way an order comes onto your lock screen, and into our widgets.",
      "If you save a passkey, your phone keeps the key, or Apple or Google for all your devices. We only get its other half. It opens nothing, and it says nothing about your face or your finger.",
      "What the camera reads, the code on a card or the name on a bag, it reads on the phone. That picture never leaves it. A photo of a problem comes to us only when you send it.",
      "On an Android phone a part made by Google does the reading. It tells Google how well that went and on what kind of phone, and nothing of the picture.",
      "If you let the app ask for your face or your finger, your phone looks at it by itself. We only hear yes or no. We never see or keep a picture of your face or finger, and no numbers made from it.",
      "When the app starts, it asks Expo, the company that builds it for us, whether there is a small repair for it. Expo sees a number for this one copy of the app, and not who you are.",
    ],
  },
  {
    title: "If you put an order into your wallet",
    text: [
      "The card says your name, the roastery, the day and the code. On an iPhone it lies on your phone, and we keep the address at which it hears that something has changed. On an Android phone Google keeps the card for you. You can throw it away at any time.",
    ],
  },
  {
    title: "If a roastery knows you already",
    text: [
      "It can give us the emails of its own customers, so that it pays us nothing for their orders. We use that list for nothing else, and we write to you for the roastery only if you told it that it may.",
      "It can also let us read the orders of its own store, so that it sees who comes back. Then your name, your email and what you bought there stand in its numbers, which only the roastery opens. Ask the roastery what is there, or to delete it, and it goes from our side at once.",
    ],
  },
  {
    title: "If you order for a café or an office",
    text: [
      "The business has an account of its own: its name, address and phone number, what it orders, its invoices, and its resale certificate if it sells the coffee on. Everybody who orders for it sees all of that, and each roastery that it buys from sees its own part, with the email for orders and invoices.",
      "If you leave, or delete your account, the business stays with its orders and invoices, because the roasteries need them for their taxes.",
      "If a roastery has written you down as its customer, we use your address for your orders and invoices, and for nothing else.",
    ],
  },
  {
    title: "If you run a roastery",
    text: [
      "Your costs, your sales elsewhere and your taxes are closed to us. We see them only while you let us look, and you see what we opened.",
      "If you connect your store, your register or your bank, we read there once an hour what you have allowed, and change nothing. You sign in on their page, so your password never reaches us, and what your bank shows comes through Stripe. You can stop it at any time. What came in stays yours.",
      "Stripe checks who you are and pays you. When you send a photo of a bag or of a receipt, a computer at Anthropic reads it for us, and nothing counts before you say that it is right.",
      "If you work there: beside what somebody taps stands their name, so that the team knows who has handed out a bag. It stays there as long as the order. Whoever deletes their account stands there as “somebody who has left”.",
      "A phone or a tablet with our app for roasteries keeps the open orders, so that the shop goes on without a signal. It forgets them after three days without us, and at once when somebody signs it out.",
    ],
  },
  {
    title: "Emails",
    text: [
      "News about something you ordered always comes. Everything else stops with one tap in the email itself, without signing in, and stays stopped.",
    ],
  },
  {
    title: "How long we keep it",
    text: ["This long, and then it goes. What is not on this list stays until you delete it."],
    rows: [
      ["Orders and payments", "7 years, because of tax law. Then without your name"],
      ["A checkout that you did not finish", "30 days"],
      ["A regular order that you stopped, and what you agreed to", "3 years. It is the proof for both of us"],
      ["That you want to hear when something is back or opens", "Until we have told you, 2 years at most"],
      ["What we have told you, so you do not hear it twice", "2 years, with a code instead of your address"],
      [
        "Where a gift went, and the email of your friend",
        "90 days after it has arrived. Then only the state and the ZIP stay",
      ],
      ["Emails that we sent", "90 days"],
      ["What you wrote to us, and our answers", "2 years"],
      ["Photos of a problem", "1 year after it is solved. 7 years if it was about food safety"],
      ["What we told you in the app", "90 days"],
      ["The phone that shows our notices", "Until you sign out there, or 60 days without the app"],
      ["That you stood at a counter", "1 day. Then only how many people came"],
      ["An order in your wallet, and the phone that has it", "30 days after it is over"],
      ["When and where you signed in", "While it lasts, and 90 days more"],
      ["The code made from a card and an address", "2 years"],
      ["Who opened a page of a roastery", "13 months, without saying who"],
      ["How often something was asked for, against misuse", "2 days"],
      [
        "What our servers write down, also when a page of ours breaks",
        "30 days, without your name, email or address",
      ],
      [
        "Safety copies of our database, in case something breaks",
        "7 days. What you delete is gone from them after that",
      ],
      [
        "That you said “Stop these emails”",
        "For good, with a code instead of your address. Otherwise we would forget it",
      ],
      ["For cafés and offices: orders and invoices", "7 years after the last one, because of tax law"],
      ["For cafés and offices: an account that never got a bag", "2 years"],
      ["For roasteries: license, agreement, yearly answers", "While you sell here, and 3 years more"],
      ["For roasteries: receipts", `${KEEP_RECEIPTS_YEARS} years, or until you delete them`],
      ["For roasteries: the list of your own customers", "While you sell here, or until you delete it"],
    ],
  },
  {
    title: "See it, change it, take it along",
    text: [
      `You see and change your details in your account. Ask there for a copy of everything, too. It comes by email, usually within an hour, and the link works for ${COPY_DAYS} days.`,
    ],
  },
  {
    title: "Deleting",
    text: [
      `Delete your account and we remove your details. If an order is still on its way, its name and address go ${FORGET_AFTER_DAYS} days after it arrives. Order amounts stay in our books without your name, because tax law requires it.`,
    ],
  },
  {
    title: "Children",
    text: [
      "The shop is for adults. We do not knowingly keep anything about a child under 13. If we do, tell us, and it is gone.",
    ],
  },
  {
    title: "If we change this page",
    text: [
      `We write to you ${NOTICE_DAYS} days before. If we ever want to use what we already have for something new, we ask you first.`,
    ],
  },
];

export const shippingAndPickup = (p: Promises, states: readonly string[]): readonly PolicyPart[] => [
  {
    title: "Pickup",
    text: [
      `Free at every roastery that offers it. Give your name at the counter. We hold your coffee for ${count(p.holdDays, "day")} from the day it is ready.`,
    ],
  },
  {
    title: "If you miss it",
    text: [
      `After ${count(p.holdDays, "day")} there is no refund. The roastery keeps the bag for ${KEEP_AFTER_HOLD_DAYS} more days: come by, or have it shipped to you once if you pay the postage.`,
    ],
  },
  {
    title: "Shipping",
    text: [
      `${states.length > 0 ? `Within ${list(states.map(stateName))}, by USPS` : "By USPS"}, at the carrier’s price. What you see before you type an address is the most you pay. Some roasteries ship free over an amount they choose.`,
    ],
  },
  {
    title: "Late, lost, or damaged",
    text: [
      `A box that is ${daysLong(p.lateDays)} late counts as lost. You choose: a new bag, or your money back with the postage.`,
    ],
  },
  {
    title: "If the box comes back",
    text: [
      "We send it again, or you pick it up for free. You pay new postage only if the address was wrong. If USPS made the mistake, you can also have your money back.",
    ],
  },
];
