import { KEEP_AFTER_HOLD_DAYS } from "@eightblocks/core/live";
import { count, list, numberWord, stateName } from "./base";
import { withoutAnswer } from "./gifts";

// What the help pages say (Web 11.1, 11.2). Short questions, answers that somebody can act on.

export interface Answer {
  readonly ask: string;
  readonly say: string;
}

/** The rules of the city that stand on pages (Web 10.16, `CityPromises` in the contracts). */
export interface Promises {
  readonly holdDays: number;
  readonly closedDays: number;
  readonly readyDays: number;
  readonly lateDays: number;
  readonly reportDays: number;
  readonly shopHours: number;
  readonly answerHours: number;
}
/** "4 working hours" */
export const workingHours = (n: number): string => count(n, "working hour");
/** "two more days" */
export const moreDays = (n: number): string => (n === 1 ? "one more day" : `${numberWord(n)} more days`);

export const help = (
  p: Promises,
): readonly { readonly title: string; readonly answers: readonly Answer[] }[] => [
  {
    title: "Freshness",
    answers: [
      {
        ask: "When is coffee at its best?",
        say: "For most coffees, one to four weeks after the roast date. Every coffee page and every order shows the exact dates.",
      },
      {
        ask: "What does “Ready” mean?",
        say: `It was roasted within the last ${count(p.readyDays, "day")} and is in the shop now.`,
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
        say: `The roaster holds it for ${count(p.holdDays, "day")}. After that the order closes without a refund, but the bag waits ${KEEP_AFTER_HOLD_DAYS} more days. Come by, or have it shipped once for the postage.`,
      },
      {
        ask: "The shop was closed, or it was not ready",
        say: `Open the order and tell us. You choose: ${moreDays(p.closedDays)}, free shipping, or your money back.`,
      },
    ],
  },
  {
    title: "Regular orders",
    answers: [
      {
        ask: "Can I get the same coffee every two weeks?",
        say: "Yes. Tap “Send it regularly” on the page of a coffee, and pick every week, every two weeks or every four weeks. You pay for each one when orders for its roast close, and we write to you the day before.",
      },
      {
        ask: "How do I skip one, or stop?",
        say: "Open “Orders” and tap your regular order. Skip, change, pause and stop are all on that page. Stopping takes one more tap, no call and no email.",
      },
    ],
  },
  {
    title: "Gifts",
    answers: [
      {
        ask: "Can I send coffee to somebody else?",
        say: "Yes. Tap “Send it as a gift” on the page of a coffee. It is roasted for them, and your note goes in the box on a card. No price does.",
      },
      {
        ask: "I do not know their address, or how they make coffee",
        say: `Pick “Let them say”. We write to your friend, who tells us both. ${withoutAnswer("your friend")}`,
      },
    ],
  },
  {
    title: "Points and friends",
    answers: [
      {
        ask: "What are points good for?",
        say: "They take money off your next coffee. You get some with every order, and they are yours when you have the coffee. “Your points” in your account says what they are worth.",
      },
      {
        ask: "How do I bring a friend?",
        say: "Open “Bring a friend” in your account and send your link. When a friend who has never ordered here has the first coffee, you both get points.",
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
        say: `Open the order and tap “Something is wrong” within ${count(p.reportDays, "day")}. Wrong, missing, damaged, or late: we send a new bag or refund you.`,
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
