import type { AnswerOf, getShopMenu, Work } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { daysShort } from "../shelf/shelf-words";
import type { ShopEntry } from "./shop-nav";

type Menu = AnswerOf<typeof getShopMenu>;

/** What stands under a line of the menu (Web 9.5): the one thing somebody opens it for. */
export function underLine(
  entry: ShopEntry,
  m: Menu,
  work: Pick<Work, "role" | "today" | "waiting" | "wholesale">,
): string | null {
  const n = m.numbers;
  switch (entry) {
    case "Today": {
      if (!m.day) return null;
      const { pickups, toShip } = m.day;
      if (pickups + toShip === 0) return "Nothing to hand over";
      return [pickups > 0 && w.count(pickups, "pickup"), toShip > 0 && `${toShip} to ship`]
        .filter(Boolean)
        .join(", ");
    }
    case "Roast plan": {
      const roast = m.day?.roast;
      if (!roast) return null;
      const when = roast.on === work.today ? "today" : w.day(roast.on, work.today);
      if (roast.grams === 0) return `Nothing ordered for ${when}`;
      return `${w.poundsShort(roast.grams)} ${when}${roast.batches ? `, ${w.count(roast.batches, "batch", "batches")}` : ""}`;
    }
    case "Orders":
      return m.day ? (m.day.toDo > 0 ? `${m.day.toDo} to do today` : "Nothing to do today") : null;
    case "Problems":
      return work.waiting === 0
        ? "Nobody waits for an answer"
        : `${w.sentence(w.numberWord(work.waiting))} ${work.waiting === 1 ? "waits" : "wait"} for your answer`;
    case "Coffees":
      return `${m.coffees} on your page`;
    case "Your page":
      return "Photos and story";
    case "Roast days":
      return m.roastDays.length === 0 ? "Not set yet" : daysShort(m.roastDays);
    case "Pickup and shipping":
      return m.pickup && m.ships
        ? "Pickup and mail"
        : m.pickup
          ? "Pickup only"
          : m.ships
            ? "Mail only"
            : "Not set yet";
    case "QR and links":
      return `${w.count(m.scans, "scan")} in 30 days`;
    case "Review":
      if (!n) return "What you really keep";
      return n.kept === null
        ? "A number is missing"
        : n.kept < 0
          ? `Last week cost you ${w.whole(-n.kept)}`
          : `You kept ${w.whole(n.kept)} last week`;
    case "Plan ahead":
      return n?.ahead ?? "Green, bags, and the bank";
    case "Costs":
      return n?.paid
        ? `You paid ${w.whole(n.paid.cents)} in ${w.monthName(`${n.paid.month}-01`)}`
        : "Rent, wages, and bills";
    case "Tax":
      return n?.tax
        ? `${w.whole(n.tax.cents)}, due ${w.day(n.tax.dueOn, work.today)}`
        : "Your sheet for the state";
    case "Payouts":
      return m.payout ? `${w.usd(m.payout.cents)} on ${w.day(m.payout.on, work.today)}` : "Every Friday";
    case "Team":
      return w.count(m.team, "person", "people");
    case "Alerts":
      return "What you hear about";
    case "Customers":
      return m.people ? (m.people.customers === 0 ? "Nobody yet" : `${m.people.customers} so far`) : null;
    case "Announce":
      return m.people ? w.count(m.people.readers, "follower") : null;
    case "Scorecard":
      return m.people ? w.STANDINGS[m.people.standing] : null;
    case "Wholesale":
      if (work.role === "staff") return "What cafés and offices get this week";
      if (work.role === "accountant") return "Invoices of cafés and offices";
      return !work.wholesale.on
        ? "Cafés and offices, 5 lb bags"
        : work.wholesale.asks > 0
          ? `${w.count(work.wholesale.asks, "business", "businesses")} ${work.wholesale.asks === 1 ? "waits" : "wait"} for your answer`
          : "Accounts, prices, and invoices";
    case "Turn on orders":
      return "Free to set up";
  }
}
