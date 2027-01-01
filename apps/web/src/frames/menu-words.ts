import type { AnswerOf, getShopMenu, Work } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { daysShort } from "../shelf/shelf-words";
import type { ShopEntry } from "./shop-nav";

type Menu = AnswerOf<typeof getShopMenu>;
type Shop = Pick<Work, "role" | "today" | "waiting" | "wholesale">;

/** What stands under a line of the menu (Web 9.5): the one thing somebody opens it for. */
export function underLine(entry: ShopEntry, menu: Menu, work: Shop): string | null {
  const says = UNDER[entry];
  return typeof says === "string" ? says : says(menu, work);
}

const UNDER: Readonly<Record<ShopEntry, string | ((m: Menu, work: Shop) => string | null)>> = {
  Today: ({ day }) => {
    if (!day) return null;
    const { pickups, toShip } = day;
    if (pickups + toShip === 0) return "Nothing to hand over";
    return [pickups > 0 && w.count(pickups, "pickup"), toShip > 0 && `${toShip} to ship`]
      .filter(Boolean)
      .join(", ");
  },
  "Roast plan": ({ day }, work) => {
    const roast = day?.roast;
    if (!roast) return null;
    const when = roast.on === work.today ? "today" : w.day(roast.on, work.today);
    if (roast.grams === 0) return `Nothing ordered for ${when}`;
    const batches = roast.batches ? `, ${w.count(roast.batches, "batch", "batches")}` : "";
    return `${w.poundsShort(roast.grams)} ${when}${batches}`;
  },
  Orders: ({ day }) => day && (day.toDo > 0 ? `${day.toDo} to do today` : "Nothing to do today"),
  Problems: (_, { waiting }) =>
    waiting === 0
      ? "Nobody waits for an answer"
      : `${w.sentence(w.numberWord(waiting))} ${waiting === 1 ? "waits" : "wait"} for your answer`,
  Coffees: (m) => `${m.coffees} on your page`,
  "Your page": "Photos and story",
  "Roast days": ({ roastDays }) => (roastDays.length === 0 ? "Not set yet" : daysShort(roastDays)),
  "Pickup and shipping": ({ pickup, ships }) => {
    if (pickup) return ships ? "Pickup and mail" : "Pickup only";
    return ships ? "Mail only" : "Not set yet";
  },
  "QR and links": (m) => `${w.count(m.scans, "scan")} in 30 days`,
  Review: ({ numbers }) => {
    if (!numbers) return "What you really keep";
    const { kept } = numbers;
    if (kept === null) return "A number is missing";
    return kept < 0 ? `Last week cost you ${w.whole(-kept)}` : `You kept ${w.whole(kept)} last week`;
  },
  "Plan ahead": ({ numbers }) => numbers?.ahead ?? "Green, bags, and the bank",
  Costs: ({ numbers }) =>
    numbers?.paid
      ? `You paid ${w.whole(numbers.paid.cents)} in ${w.monthName(`${numbers.paid.month}-01`)}`
      : "Rent, wages, and bills",
  Tax: ({ numbers }, { today }) =>
    numbers?.tax
      ? `${w.whole(numbers.tax.cents)}, due ${w.day(numbers.tax.dueOn, today)}`
      : "Your sheet for the state",
  Payouts: ({ payout }, { today }) =>
    payout ? `${w.usd(payout.cents)} on ${w.day(payout.on, today)}` : "Every Friday",
  Team: (m) => w.count(m.team, "person", "people"),
  Alerts: "What you hear about",
  Customers: ({ people }) => people && (people.customers === 0 ? "Nobody yet" : `${people.customers} so far`),
  Announce: ({ people }) => people && w.count(people.readers, "follower"),
  Scorecard: ({ people }) => people && w.STANDINGS[people.standing],
  Wholesale: (_, { role, wholesale: { on, asks } }) => {
    if (role === "staff") return "What cafés and offices get this week";
    if (role === "accountant") return "Invoices of cafés and offices";
    if (!on) return "Cafés and offices, 5 lb bags";
    return asks > 0
      ? `${w.count(asks, "business", "businesses")} ${asks === 1 ? "waits" : "wait"} for your answer`
      : "Accounts, prices, and invoices";
  },
  "Turn on orders": "Free to set up",
};
