import type { GiftNow } from "@eightblocks/core/live";
import {
  day,
  dayAndTime,
  days,
  firstName,
  type GRINDS,
  grind,
  monthDay,
  roastOf,
  sentence,
  shortShop,
} from "./base";
import { type Says, say } from "./says";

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
    ? `Please answer by ${by}, so it makes ${roastOf(g.roastOn, g.today)}. Later is fine too, then it goes in the next one.`
    : `Please answer by ${by}.`;
}

/** "It roasts Tue, Apr 20 and arrives Apr 22 to 23." */
export function giftComes(g: {
  readonly roastOn: Day | null;
  readonly arrives: { readonly from: Day; readonly until: Day } | null;
  readonly today: Day;
}): string {
  // Days that are over say nothing: the roaster needs longer, and it has not left.
  const arrives =
    g.arrives && g.arrives.until >= g.today ? `arrives ${days(g.arrives.from, g.arrives.until)}` : null;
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

/** The page of whoever gets a gift (Web 12.12). */
export interface GiftInWords {
  readonly state: GiftNow;
  readonly from: string;
  readonly to: string;
  /** Another bag comes for the first one. */
  readonly first: {
    readonly why: "late" | "never_came" | "roast" | "not_right";
    readonly state: GiftNow;
  } | null;
  /** The giver has typed the address after all. */
  readonly byGiver: boolean;
  readonly shop: { readonly name: string };
  readonly coffee: { readonly best: { readonly from: Day; readonly until: Day } | null };
  readonly roastOn: Day | null;
  readonly arrives: { readonly from: Day; readonly until: Day } | null;
  readonly today: Day;
}
interface GiftSaid {
  readonly title: string;
  readonly text: string;
}
export const giftSays = (g: GiftInWords): GiftSaid => say(GIFT, g.state, g);

/** Who gives it. */
export const giver = (g: { readonly from: string }): string => g.from || "A friend";
const tastesBest = (g: GiftInWords): string | null =>
  g.coffee.best && `It tastes best from ${bestSays(g.coffee.best)}.`;
const whyAgain = (g: GiftInWords): string => (g.first ? `${whyAnother(g.first)} ` : "");

const GIFT: Says<GiftNow, [GiftInWords], GiftSaid> = {
  waits_for_address: (_, g) => {
    const them = firstName(g.to);
    return { title: `Coffee is on its way to you${them ? `, ${them}` : ""}`, text: "" };
  },
  is_made: (_, g) => {
    if (g.first) return { title: "Another bag comes for it", text: `${whyAgain(g)}${giftComes(g)}` };
    if (g.byGiver)
      return {
        title: "It is all settled",
        text: `${giver(g)} has told us where it goes. There is nothing to do. ${giftComes(g)}`,
      };
    const them = firstName(g.to);
    return { title: `Thanks${them ? `, ${them}` : ""}. We know where it goes`, text: giftComes(g) };
  },
  held: (_, g) => ({
    title: "It takes longer than planned",
    text: `Something came up at ${shortShop(g.shop.name)}, and it has not left yet. ${giver(g)} knows it and says what happens now.`,
  }),
  on_its_way: ({ due }, g) => ({
    title: due
      ? `Arrives ${day(due, g.today)}`
      : g.arrives
        ? `Arrives ${days(g.arrives.from, g.arrives.until)}`
        : "It is on its way",
    text: `${whyAgain(g)}${g.shop.name} gave ${g.first ? "this one" : "it"} to USPS.`,
  }),
  late_in_the_mail: ({ now, was }, g) => ({
    title: now ? `Now it arrives ${day(now, g.today)}` : "It is late",
    text: `${now ? "USPS needs longer." : `It was to be there by ${day(was, g.today)}, and USPS still has it.`} The coffee is fine, it rests for a week after roasting anyway.`,
  }),
  comes_back: ({ isThere }, g) => ({
    title: "The mail could not bring it",
    text: `It ${isThere ? "is back at" : "is on its way back to"} ${shortShop(g.shop.name)}. ${giver(g)} knows it and says what happens now.`,
  }),
  giver_picks_it_up: (_, g) => ({
    title: `${giver(g)} picks it up for you`,
    text: `The mail could not bring it to you, so it waits for ${giver(g)} at ${shortShop(g.shop.name)}.`,
  }),
  giver_has_it: (_, g) => ({
    title: `${giver(g)} has your coffee`,
    text: [`It was picked up at ${shortShop(g.shop.name)}.`, tastesBest(g)].filter(Boolean).join(" "),
  }),
  with_them: (_, g) => ({
    title: "Your coffee is there",
    text: tastesBest(g) ?? "It is ready to brew whenever you are.",
  }),
  over: ({ wasSent }, g) => ({
    title: "This one does not come anymore",
    text: `${wasSent ? "There" : "Nothing was sent, and there"} is nothing to do. If you wonder why, ask ${giver(g)}.`,
  }),
  do_not_drink: ({ another }, g) => ({
    title: "Please do not drink it",
    text: `Something went wrong when ${g.shop.name} roasted this coffee. Close the bag and throw it away. ${another ? "Another one comes for it." : `${giver(g)} knows it, too.`}`,
  }),
};

function whyAnother({ why, state }: NonNullable<GiftInWords["first"]>): string {
  const isThere = state.is === "with_them";
  const isTheirs = isThere || state.is === "on_its_way" || state.is === "late_in_the_mail";
  switch (why) {
    case "roast":
      return `The roast of the first one did not turn out right${isTheirs ? ". It is safe to drink, and another bag comes." : ", so another bag comes."}`;
    case "not_right":
      return "Something was not right with the first one, so another bag comes.";
    default:
      if (isThere) return "The first one took too long, so another bag comes, too. Both are yours.";
      return why === "late"
        ? "The first one takes too long, so another bag comes. If it still turns up, both are yours."
        : "The first one never got to you, so another bag comes.";
  }
}
