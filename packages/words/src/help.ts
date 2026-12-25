import { list, stateName } from "./base";

// What the help pages say (Web 11.1, 11.2). Short questions, answers that somebody can act on.

export interface Answer {
  readonly ask: string;
  readonly say: string;
}

export const HELP: readonly { readonly title: string; readonly answers: readonly Answer[] }[] = [
  {
    title: "Freshness",
    answers: [
      {
        ask: "When is coffee at its best?",
        say: "For most coffees, one to four weeks after the roast date. Every coffee page and every order shows the exact dates.",
      },
      {
        ask: "What does “Ready” mean?",
        say: "It was roasted within the last 7 days and is in the shop now.",
      },
    ],
  },
  {
    title: "Pickup",
    answers: [
      {
        ask: "Do I need a code?",
        say: "Usually not. Say the name on the order. Your order page has a code if they ask, or if a friend is picking up.",
      },
      {
        ask: "What if I cannot come in time?",
        say: "The roaster holds it for 7 days. After that the order closes without a refund, but the bag waits 7 more days. Come by, or have it shipped once for the postage.",
      },
      {
        ask: "The shop was closed, or it was not ready",
        say: "Open the order and tell us. You choose: two more days, free shipping, or your money back.",
      },
    ],
  },
  {
    title: "Changes and refunds",
    answers: [
      {
        ask: "Can I cancel?",
        say: "Yes, until the order-by time on your order. After that the coffee is being roasted for you.",
      },
      {
        ask: "Something is wrong with my coffee",
        say: "Open the order and tap “Something is wrong” within 14 days. Wrong, missing, damaged, or late: we send a new bag or refund you.",
      },
      {
        ask: "I bought without an account",
        say: "Your receipt email opens the order. If you cannot find it, we send you a new link.",
      },
    ],
  },
];

/** "Illinois only for now." */
export const shipsOnlyTo = (states: readonly string[]): string =>
  states.length === 0 ? "Pickup only for now." : `${list(states.map(stateName))} only for now.`;
