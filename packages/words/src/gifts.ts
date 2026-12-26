import { day, dayAndTime, days, type GRINDS, grind, monthDay, sentence, weekdayName } from "./base";

type Day = string;

// Coffee for somebody else (Web 12.9 and 12.12).

/** "How do you make coffee?" Whoever gets a gift thinks of their machine, not of a grind. */
export const HOW_THEY_BREW: Readonly<Record<keyof typeof GRINDS, string>> = {
  whole_bean: "I grind it myself: whole bean",
  drip: "Pour-over or drip machine: drip grind",
  espresso: "Espresso machine: espresso grind",
  french_press: "French press: coarse grind",
};
export const howTheyBrew = (key: string): string =>
  HOW_THEY_BREW[key as keyof typeof HOW_THEY_BREW] ?? sentence(grind(key));

/** So many days a friend has. The rule itself is `GIFT_DAYS` in core, and a test compares both. */
export const GIFT_DAYS_IN_WORDS = 14;

/** What happens without an answer. It stands where the gift is made, and where it is paid. */
export const withoutAnswer = (to: string): string =>
  `If ${to} does not answer in time, the bag waits for the next roast. After ${GIFT_DAYS_IN_WORDS} days you get your money back.`;

/** "Please answer by Mon, Apr 19, 6:00 pm, so it makes Tuesday’s roast." */
export function pleaseAnswer(g: {
  readonly answerBy: string;
  readonly timeZone: string;
  readonly today: Day;
  readonly roastOn: Day | null;
}): string {
  const by = dayAndTime(g.answerBy, g.timeZone, g.today);
  return g.roastOn
    ? `Please answer by ${by}, so it makes ${weekdayName(g.roastOn)}’s roast. Later is fine too, then it goes in the next one.`
    : `Please answer by ${by}.`;
}

/** "It roasts Tue, Apr 20 and arrives Apr 22 to 23." */
export function giftComes(g: {
  readonly roastOn: Day | null;
  readonly arrives: { readonly from: Day; readonly until: Day } | null;
  readonly today: Day;
}): string {
  const arrives = g.arrives ? `arrives ${days(g.arrives.from, g.arrives.until)}` : null;
  if (g.roastOn && g.roastOn >= g.today)
    return `It roasts ${day(g.roastOn, g.today)}${arrives ? ` and ${arrives}` : ""}.`;
  return arrives ? `It ${arrives}.` : "We write to you when it is on its way.";
}

/** What an event of an order says when it is about a gift. */
export const GIFT_NOTES: Readonly<Record<string, string>> = {
  gift_answered: "The friend said where it goes",
  gift_changed: "The friend changed where it goes",
  gift_waits: "No address yet, so it waits for the next roast",
  gift_unanswered: "Nobody said where it goes, so the money went back",
};

/** "Best from Apr 27 to May 20" */
export const bestSays = (best: { readonly from: Day; readonly until: Day }): string =>
  `${monthDay(best.from)} to ${monthDay(best.until)}`;
