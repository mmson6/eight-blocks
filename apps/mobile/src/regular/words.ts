import type { EveryWeeks, RegularChoices, RegularOrderPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

type Turn = RegularOrderPage["turns"][number];

/** On a button. Four weeks are not a month: a year has thirteen of them. */
export const RHYTHMS: Readonly<Record<EveryWeeks, string>> = { 1: "Weekly", 2: "2 weeks", 4: "4 weeks" };

/** "Every two weeks, 2 bags" */
export const regularSays = (o: {
  readonly everyWeeks: EveryWeeks;
  readonly quantity: number;
  readonly state?: RegularOrderPage["state"];
}): string =>
  `${w.regularState({ everyWeeks: o.everyWeeks, status: o.state ?? "active" })}, ${w.count(o.quantity, "bag")}`;

/** The one that comes next, whatever happened to those before it. */
export const nextTurn = (o: Pick<RegularOrderPage, "turns" | "notNow" | "backOn">): Turn | undefined =>
  o.turns.find((t) => t.state !== "skipped" && !w.isAwayOn(o, t.on));

/** Below the day of a roast: "Change until Thu, 6:00 pm", "Skipped", "Next one" */
export function turnSays(
  o: Pick<RegularOrderPage, "turns" | "today" | "timeZone" | "notNow" | "backOn">,
  t: Turn,
): string | undefined {
  if (t.state === "skipped") return "Skipped";
  if (w.isAwayOn(o, t.on)) return "They are away";
  if (t.state === "card_failed") return "The card did not work";
  const doubt = w.onlyIf(o);
  if (doubt) return doubt;
  if (t.changeUntil) return `Change until ${w.deadline(t.changeUntil, o.timeZone, o.today)}`;
  return o.turns[0]?.state === "skipped" && t === nextTurn(o) ? "Next one" : undefined;
}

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

/** Why nothing comes now, if nothing does. */
export function howItStands(
  o: Pick<RegularOrderPage, "state" | "paused" | "notNow" | "backOn" | "lastDay" | "today" | "coffee">,
): {
  readonly title: string;
  readonly text: string;
  readonly does: "resume" | "card" | "coffee" | null;
} | null {
  const shop = w.shortShop(o.coffee.shop.name);
  if (o.state === "stopped")
    return {
      title: "It has stopped.",
      text: w.stoppedSays(shop, o, "You can start again any time."),
      does: null,
    };
  if (o.paused?.because === "customer")
    return o.paused.until
      ? {
          title: `Paused until ${w.day(o.paused.until, o.today)}.`,
          text: "Nothing is charged before that. We write to you a few days before it goes on.",
          does: "resume",
        }
      : { title: "Paused.", text: "Nothing is charged until you turn it on.", does: "resume" };
  if (o.paused?.because === "card")
    return {
      title: "It waits for a card.",
      text: "No card worked three times in a row, so we do not try again until you pick one.",
      does: "card",
    };
  if (o.paused?.because === "coffee_gone")
    return {
      title: "This coffee is over.",
      text: `${shop} does not have it anymore. Nothing is charged. Pick another one, and it goes on. We never swap it without asking.`,
      does: "coffee",
    };
  if (o.notNow === "sold_out")
    return {
      title: "Sold out right now.",
      text: `When ${shop} roasts it again, it goes on by itself.`,
      does: null,
    };
  if (o.notNow === "shop_away")
    return {
      title: `${w.awaySays(shop, o)}.`,
      text: "When they are back, it goes on by itself.",
      does: null,
    };
  if (o.lastDay) {
    const [title, text] = w.sellsUntil(shop, o.lastDay, o.today);
    return { title: `${title}.`, text, does: null };
  }
  return null;
}

/** "tomorrow, Fri, Apr 16", "Fri, Apr 30" */
export function dayInWords(on: string, today: string): string {
  const [near, day] = [w.when(on, today), w.day(on, today)];
  return near === day ? day : `${near}, ${day}`;
}
