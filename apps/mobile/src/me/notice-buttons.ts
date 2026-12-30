import type { NoticeButton, Tapped } from "@eightblocks/phone/platform/notices.types";
import type { Href } from "expo-router";
import { inTheApp } from "../links";
import { paths } from "../paths";

// The buttons under a notice (App 0.8). None of them does anything with money or with an order by itself: it opens the page on which that
// is one tap. A pocket cannot refund a bag. Those that only put it off do not open the app at all.

const see = { id: "see", title: "See it" };
const read = { id: "see", title: "Read it" };
const directions = { id: "directions", title: "Directions" };

/** By the name of the message, as in docs/JOBS_AND_MESSAGES.md. */
export const NOTICE_BUTTONS: Readonly<Record<string, readonly NoticeButton[]>> = {
  just_roasted: [see],
  ready: [
    directions,
    { id: "tomorrow", title: "Tomorrow instead", stays: "yes" },
    { id: "friend", title: "A friend picks it up" },
  ],
  roast_moved: [
    { id: "see", title: "That works" },
    { id: "refund", title: "Refund instead" },
  ],
  not_ready: [{ id: "see", title: "Choose" }],
  cannot_make: [{ id: "see", title: "Choose" }],
  box_back: [
    { id: "see", title: "Fix the address" },
    { id: "pickup", title: "Pick it up" },
  ],
  problem_solved: [read],
  said_no: [read],
  bag_found: [read],
  batch_not_right: [read],
  our_answer: [read],
  last_day: [directions, { id: "ship", title: "Ship it instead" }],
  picked_up: [{ id: "not_me", title: "That was not me" }],
  shipped: [{ id: "see", title: "Track" }],
  box_late: [{ id: "see", title: "Track" }],
  delivered: [{ id: "missing", title: "It is not here" }],
  do_not_drink: [{ id: "see", title: "What to do" }],
  regular_soon: [
    { id: "skip", title: "Skip" },
    { id: "change", title: "Change" },
  ],
  runs_out: [
    { id: "see", title: "Order again" },
    { id: "at_five", title: "Remind me at 5:00 pm", stays: "yes" },
    { id: "nothing", title: "Not this time", stays: "yes" },
  ],
  roast_day: [see],
  at_its_best: [{ id: "brew", title: "Brew" }],
  coffee_news: [see],
  shop_words: [see],
};

/** On Android each of these is a line in the settings of the phone. "Safety" breaks a silence. */
export const NOTICE_TOPICS = [
  { id: "safety", name: "Please do not drink this one", how: "loud" },
  { id: "orders", name: "Your orders", how: "loud" },
  { id: "runs_out", name: "About to run out", how: "plain" },
  { id: "at_its_best", name: "At its best from today", how: "plain" },
  { id: "roast_days", name: "Before each roast", how: "plain" },
  { id: "new_coffee", name: "New coffee", how: "plain" },
  { id: "offers", name: "Points and offers", how: "plain" },
  { id: "reminders", name: "Reminders and the brew timer", how: "loud" },
] as const;

export type AfterTap =
  | { readonly open: Href }
  /** The same notice once more, later. */
  | { readonly remind: "at_five" | "tomorrow" }
  /** A page that only the website has. */
  | { readonly web: string }
  | null;

/** What happens after a tap. */
export function afterTap({ opens, button }: Pick<Tapped, "opens" | "button">): AfterTap {
  const page = inTheApp(opens);
  const number = /^\/orders\/([\w-]+)/.exec(opens)?.[1];
  switch (button) {
    case "nothing":
      return null;
    case "at_five":
    case "tomorrow":
      return { remind: button };
    case "directions":
      // The order knows where it is.
      return number ? { open: paths.order(number) } : null;
    case "friend":
      return number ? { open: paths.friend(number) } : null;
    case "ship":
      return number ? { open: paths.ship(number) } : null;
    case "not_me":
      return number ? { open: paths.problemOf(number, "counter") } : null;
    case "missing":
      return number ? { open: paths.problemOf(number, "missing") } : null;
    case "brew": {
      const bag = /^\/shelf\/([^/]+)$/.exec(opens)?.[1];
      return bag ? { open: paths.brewBag(decodeURIComponent(bag)) } : null;
    }
    default:
      return page ? { open: page } : { web: opens };
  }
}

const HOUR = 3_600_000;
/**
 * When "Remind me at 5:00 pm" and "Tomorrow instead" come back. After five it is in two hours, but not later than a quarter to nine. Who
 * reads it later than that hears it in the morning.
 */
export function remindWhen(how: "at_five" | "tomorrow", now: Date): Date {
  const at = (hour: number, minute = 0, day = 0) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + day, hour, minute);
  const five = at(17);
  if (how === "at_five") {
    if (five > now) return five;
    const soon = new Date(Math.min(now.getTime() + 2 * HOUR, at(20, 45).getTime()));
    if (soon.getTime() - now.getTime() >= HOUR / 4) return soon;
  }
  return at(9, 0, 1);
}
