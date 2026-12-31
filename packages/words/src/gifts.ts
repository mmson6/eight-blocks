import {
  day,
  dayAndTime,
  days,
  firstName,
  type GRINDS,
  grind,
  monthDay,
  sentence,
  shortShop,
  weekdayName,
} from "./base";
import { comesOn, lateBox } from "./orders";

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

type GiftState = "asks" | "answered" | "held" | "on_the_way" | "back" | "there" | "over";
/** The page of whoever gets a gift (Web 12.12). */
export interface GiftInWords {
  readonly state: GiftState;
  readonly from: string;
  readonly to: string;
  /** Another bag comes for the first one. */
  readonly first: {
    readonly why: "late" | "never_came" | "roast" | "not_right";
    readonly state: GiftState;
  } | null;
  /** The giver has typed the address after all. */
  readonly byGiver: boolean;
  /** The mail could not bring it, and the giver picks it up. */
  readonly byHand: boolean;
  readonly shop: { readonly name: string };
  readonly coffee: { readonly best: { readonly from: Day; readonly until: Day } | null };
  readonly roastOn: Day | null;
  readonly arrives: { readonly from: Day; readonly until: Day } | null;
  readonly box: { readonly status: string; readonly expectedOn: Day | null } | null;
  readonly today: Day;
}
export function giftSays(g: GiftInWords): { readonly title: string; readonly text: string } {
  const them = firstName(g.to);
  const from = g.from || "A friend";
  const shop = shortShop(g.shop.name);
  const best = g.coffee.best ? `It tastes best from ${bestSays(g.coffee.best)}.` : null;
  if (g.byHand && g.state !== "over")
    return g.state === "there"
      ? {
          title: `${from} has your coffee`,
          text: [`It was picked up at ${shop}.`, best].filter(Boolean).join(" "),
        }
      : {
          title: `${from} picks it up for you`,
          text: `The mail could not bring it to you, so it waits for ${from} at ${shop}.`,
        };
  switch (g.state) {
    case "asks":
      return { title: `Coffee is on its way to you${them ? `, ${them}` : ""}`, text: "" };
    case "answered":
      return g.first
        ? { title: "Another bag comes for it", text: `${whyAnother(g.first)} ${giftComes(g)}` }
        : {
            title: g.byGiver
              ? "It is all settled"
              : `Thanks${them ? `, ${them}` : ""}. We know where it goes`,
            text: `${g.byGiver ? `${from} has told us where it goes. There is nothing to do. ` : ""}${giftComes(g)}`,
          };
    case "on_the_way": {
      const late = lateBox(g);
      if (late)
        return {
          title: late.now ? `Now it arrives ${day(late.now, g.today)}` : "It is late",
          text: `${late.now ? "USPS needs longer." : `It was to be there by ${day(late.was, g.today)}, and USPS still has it.`} The coffee is fine, it rests for a week after roasting anyway.`,
        };
      const on = g.box?.expectedOn ? comesOn(g) : null;
      return {
        title: on
          ? `Arrives ${day(on, g.today)}`
          : g.arrives
            ? `Arrives ${days(g.arrives.from, g.arrives.until)}`
            : "It is on its way",
        text: `${g.first ? `${whyAnother(g.first)} ` : ""}${g.shop.name} gave ${g.first ? "this one" : "it"} to USPS.`,
      };
    }
    case "held":
      return {
        title: "It takes longer than planned",
        text: `Something came up at ${shop}, and it has not left yet. ${from} knows it and says what happens now.`,
      };
    case "back":
      return {
        title: "The mail could not bring it",
        text: `It ${g.box?.status === "returned" ? "is back at" : "is on its way back to"} ${shop}. ${from} knows it and says what happens now.`,
      };
    case "there":
      return { title: "Your coffee is there", text: best ?? "It is ready to brew whenever you are." };
    case "over":
      return {
        title: "This one does not come anymore",
        text: `${g.box && g.box.status !== "label" ? "There" : "Nothing was sent, and there"} is nothing to do. If you wonder why, ask ${from}.`,
      };
  }
}

function whyAnother({ why, state }: NonNullable<GiftInWords["first"]>): string {
  const isTheirs = state === "there" || state === "on_the_way";
  switch (why) {
    case "roast":
      return `The roast of the first one did not turn out right${isTheirs ? ". It is safe to drink, and another bag comes." : ", so another bag comes."}`;
    case "not_right":
      return "Something was not right with the first one, so another bag comes.";
    default:
      if (state === "there") return "The first one took too long, so another bag comes, too. Both are yours.";
      return why === "late"
        ? "The first one takes too long, so another bag comes. If it still turns up, both are yours."
        : "The first one never got to you, so another bag comes.";
  }
}
