import { count, list, percent, sentence, shortShop } from "./base";
import { PROBLEMS_AT_SHOP } from "./orders";

// What a shop reads about its customers, its news and its scorecard (Web 13.1 to 13.3), on the pages and in the emails.

export const CAME_FROM = {
  qr: "You, QR code",
  link: "You, your link",
  list: "You, uploaded list",
  hereabouts: "Hereabouts",
} as const;

// ---- News (13.2) ---------------------------------------------------------------------------------

export const NEWS_ABOUT = {
  new_coffee: "A new coffee",
  just_roasted: "Just roasted",
  closed_days: "Closed days",
} as const;
/** The title and the subject of what followers get. */
export const newsTitle = (about: keyof typeof NEWS_ABOUT, shop: string): string => {
  const short = shortShop(shop);
  return {
    new_coffee: `A new coffee at ${short}`,
    just_roasted: `Just roasted at ${short}`,
    closed_days: `${short} is closed for a few days`,
  }[about];
};

// ---- The scorecard (13.3) ------------------------------------------------------------------------

export const GOALS = {
  on_time: "Ready or shipped by the promised date",
  cancelled: "Orders you cancelled",
  mistakes: "Problems that were your mistake",
  answers: "First answer to a problem",
} as const;
export type GoalName = keyof typeof GOALS;

/** "95% or more", "2.5% or less" */
export const orMore = (bps: number): string => `${percent(bps)} or more`;
export const orLess = (bps: number): string => `${percent(bps)} or less`;
/**
 * What a shop reached: "97%", "8.3%". With more places when a round number would say that a missed goal is met, or the other
 * way round: 94.96% is not "95%".
 */
export function reached(bps: number, goal: number, better: "more" | "less"): string {
  const met = (n: number) => (better === "more" ? n >= goal : n <= goal);
  for (const step of bps >= 1000 ? [100, 10] : [10]) {
    const round = Math.round(bps / step) * step;
    if (met(round) === met(bps)) return percent(round);
  }
  return percent(bps);
}
/** "9 of 10 times" */
export const ofTenTimes = (bps: number): string => `${Math.round(bps / 1000)} of 10 times`;

export const STANDINGS = {
  too_new: "Not enough orders yet",
  good: "In good standing",
  warned: "One month under a goal",
  behind: "Two months under a goal",
  hidden: "Three months under a goal",
} as const;

/** "The wrong grind in HB-1011 and a missing bag in HB-1015" */
export const mistakesSay = (all: readonly { readonly order: string; readonly kind: string }[]): string =>
  sentence(list(all.map((m) => `${lower(PROBLEMS_AT_SHOP[m.kind] ?? "a problem")} in ${m.order}`)));
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** "1 late order: HB-1027", "7 late orders, the last ones: HB-1027, HB-1031" */
export const theseOrders = (what: string, numbers: readonly string[], most = 5): string =>
  numbers.length === 0
    ? `No ${what}`
    : `${count(numbers.length, what)}${numbers.length > most ? ", the last ones" : ""}: ${numbers.slice(-most).join(", ")}`;

/** "3 hours", "40 minutes" */
export const answeredIn = (minutes: number): string =>
  minutes < 90 ? count(Math.max(1, minutes), "minute") : count(Math.round(minutes / 60), "hour");
