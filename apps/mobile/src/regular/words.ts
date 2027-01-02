import type {
  EveryWeeks,
  RegularChoices,
  RegularNow,
  RegularOrderPage,
  TurnNow,
} from "@eightblocks/contracts";
import { comesNext } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";

/** On a button. Four weeks are not a month: a year has thirteen of them. */
export const RHYTHMS: Readonly<Record<EveryWeeks, string>> = { 1: "Weekly", 2: "2 weeks", 4: "4 weeks" };

/** "Every two weeks, 2 bags" */
export const regularSays = (o: RegularOrderPage): string =>
  `${w.regularState(o)}, ${w.count(o.quantity, "bag")}`;

const change = (o: RegularOrderPage, until: string): string =>
  `Change until ${w.deadline(until, o.timeZone, o.today)}`;
const DAY: w.Says<TurnNow, [RegularOrderPage], string | null> = {
  ...w.DAY_OF_REGULAR,
  planned: (now, o) => (now.until ? change(o, now.until) : null),
  set_aside: (now, o) => change(o, now.until),
  card_failed: () => "The card did not work",
};
/** Below the day of a roast: "Change until Thu, 6:00 pm", "Skipped". "Next one" stands only below one that somebody has skipped. */
export const turnSays = (o: RegularOrderPage, t: RegularOrderPage["turns"][number]): string | undefined =>
  w.say(DAY, t.state, o) ??
  (o.turns[0]?.state.is === "skipped" && t === comesNext(o.turns) ? "Next one" : undefined);

/** Below a coffee that could take its place: "Close in taste, $22" */
export const coffeeSays = (c: RegularChoices["coffees"][number]): string =>
  [
    c.isClose ? "Close in taste" : c.taste ? w.taste(c.taste) : null,
    c.sizes[0] ? w.price(c.sizes[0].priceCents) : null,
  ]
    .filter(Boolean)
    .join(", ");

/** "Cedar & Sons roasts it on Fridays" */
export function roastsOn(shop: string, days: readonly string[]): string {
  const weekdays = [...new Set(days.map((d) => new Date(`${d}T00:00:00Z`).getUTCDay()))];
  const [first] = days;
  return weekdays.length === 1 && first
    ? `${w.shortShop(shop)} roasts it on ${w.weekdayName(first)}s`
    : `${w.shortShop(shop)} roasts it ${w.weekdays(weekdays)}`;
}

type Stands = { readonly title: string; readonly text: string } & (
  | { /** What helps. */ readonly does: "resume" | "card" | "coffee" | null }
  | { readonly does: "way"; readonly button: string }
);
const shopOf = (o: RegularOrderPage): string => w.shortShop(o.coffee.shop.name);
const yours = (now: { readonly yours: string | null }, o: RegularOrderPage) =>
  w.stillComes(now.yours, o.today);
/** Why nothing comes now, if nothing does. */
export const STANDS: w.Says<RegularNow, [RegularOrderPage], Stands | null> = {
  stopped: (now, o) => ({
    title: "It has stopped.",
    text: w.stoppedSays(now, shopOf(o), "You can start again any time."),
    does: null,
  }),
  paused: (now, o) =>
    now.until
      ? {
          title: `Paused until ${w.day(now.until, o.today)}.`,
          text: "Nothing is charged before that. We write to you a few days before it goes on.",
          does: "resume",
        }
      : { title: "Paused.", text: "Nothing is charged until you turn it on.", does: "resume" },
  waits_for_card: () => ({
    title: "It waits for a card.",
    text: "Nothing is charged, and nothing comes, until you pick one.",
    does: "card",
  }),
  can_go_on: (now, o) => {
    const [title, text] = w.isBack(now.again, shopOf(o), o.get);
    return { title: `${title}.`, text, does: "resume" };
  },
  way_is_over: (now, o) => {
    const { title, text, button } = w.wayIsOver(now.what, shopOf(o), o.get, yours(now, o));
    return { title: `${title}.`, text, does: "way", button };
  },
  coffee_is_over: (now, o) => ({
    title: "This coffee is over.",
    text: `${w.coffeeIsOver(shopOf(o), yours(now, o))} We never swap it without asking.`,
    does: "coffee",
  }),
  sold_out: (now, o) => ({
    title: "Sold out right now.",
    text: w.soldOutSays(shopOf(o), yours(now, o)),
    does: null,
  }),
  shop_is_away: (now, o) => ({
    title: `${w.awaySays(now, shopOf(o), o.today)}.`,
    text: "When they are back, it goes on by itself.",
    does: null,
  }),
  shop_leaves: (now, o) => {
    const [title, text] = w.sellsUntil(shopOf(o), now.lastDay, o.today);
    return { title: `${title}.`, text, does: null };
  },
  goes_on: () => null,
};

/** "tomorrow, Fri, Apr 16", "Tue, Apr 27". The weekday stands in the date already. */
export function dayInWords(on: string, today: string): string {
  const [near, day] = [w.when(on, today), w.day(on, today)];
  return near === "today" || near === "tomorrow" ? `${near}, ${day}` : day;
}
