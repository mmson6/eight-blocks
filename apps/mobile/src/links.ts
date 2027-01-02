import type { Href } from "expo-router";
import { paths } from "./paths";
import type { ProblemOf } from "./problems/kinds";

// A link of the website opens its page in the app, and so does a notice. An email knows only the website, so nobody has to know who has
// the app. `/shelf/…` exists only here.

const PROBLEMS: readonly ProblemOf[] = [
  "wrong",
  "bag",
  "beans",
  "taste",
  "missing",
  "counter",
  "payment",
  "safety",
];

/** The page of the app for an address of the website. Null: the app has none, and the browser shows it. */
export function inTheApp(address: string): Href | null {
  const { pathname, searchParams } = new URL(address, "https://eightblocks.market");
  const words = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  const asked = (name: string): string | undefined => searchParams.get(name) ?? undefined;
  const [first, second, third, fourth] = words;
  switch (first) {
    case undefined:
      return paths.today;
    case "bag":
      return paths.bag;
    case "cities":
      return paths.cities;
    case "hi":
      return second ? paths.hi(second) : null;
    case "stopped":
      return second ? paths.recall(second) : null;
    // "View my order" in an email to somebody without an account: this phone may see that payment from now on.
    case "receipt":
      return second && !third ? paths.openReceipt(second, asked("to")) : null;
    case "shelf":
      if (!second) return paths.shelf;
      return second === "again" && third && fourth ? paths.buyAgain(third, fourth) : paths.shelfBag(second);
    case "orders":
      if (!second) return paths.orders;
      if (second === "find") return paths.findOrder;
      if (second === "regular")
        return third
          ? fourth === "change"
            ? paths.regularChange(third)
            : paths.regular(third)
          : paths.regulars;
      return ofOrder(second, words.slice(2), asked);
    case "account":
      return second ? (ACCOUNT[second] ?? null) : paths.you;
    case "help":
      return paths.help;
    case "taste":
      return paths.myTaste;
    case "refunds":
    case "terms":
    case "privacy":
    case "shipping-and-pickup":
      return paths.policy(first);
    default:
      return words.length === 1 && RESERVED.has(first) ? null : ofCity(words);
  }
}

/** Which emails somebody gets is a matter of the website, and so is the copy of their data, which opens from an email. */
const ACCOUNT: Readonly<Record<string, Href>> = {
  addresses: paths.addresses,
  delete: paths.leave,
  following: paths.following,
  invite: paths.invite,
  notes: paths.tried,
  points: paths.points,
};

/** Pages of the website that are no city. */
const RESERVED = new Set([
  "account-deleted",
  "checkout",
  "for-roasteries",
  "gallery",
  "gift",
  "how-it-works",
  "roaster",
  "signin",
]);

/** `/orders/EB-1042/report/7/right` */
function ofOrder(
  number: string,
  [what, id, more]: readonly string[],
  asked: (name: string) => string | undefined,
): Href | null {
  const item = asked("item");
  switch (what) {
    case undefined:
      return paths.order(number);
    case "again":
      return paths.again(number, item);
    case "change":
      return paths.change(number);
    case "code":
      return paths.code(number);
    case "receipt":
      return paths.receipt(number);
    case "ship":
      return paths.ship(number);
    case "talk":
      return paths.talk(number, asked("with") === "shop" ? "shop" : undefined);
    case "problem": {
      const of = PROBLEMS.find((p) => p === id);
      return of ? paths.problemOf(number, of, { item }) : paths.problem(number, item);
    }
    case "report":
      if (!id) return paths.order(number);
      return more === "right"
        ? paths.right(number, id)
        : more === "again"
          ? paths.lookAgain(number, id)
          : paths.report(number, id);
    case "stopped":
      return id ? paths.stopped(number, id) : paths.order(number);
    default:
      return null;
  }
}

/** `/chicago/coffee/blue-door/ethiopia-guji-hambela` */
function ofCity([, what, shop, coffee]: readonly string[]): Href | null {
  switch (what) {
    case undefined:
      return paths.today;
    case "coffee":
      return shop && coffee ? paths.coffee(shop, coffee) : paths.coffees();
    case "roasters":
      return shop ? (coffee ? null : paths.roaster(shop)) : paths.roasters;
    case "search":
      return paths.search;
    default:
      return null;
  }
}
