import type { PointsPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

type Row = PointsPage["rows"][number];

export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
export const isOnTheWay = (r: Row): boolean => r.what === "on_the_way" || r.what === "friend_waits";

/** What happened, as its own line: the shop first, because that is what people remember. */
export function pointsSay(r: Row, today: string): { readonly title: string; readonly sub: string } {
  const shops = r.shops.map(w.shortShop).join(", ");
  const day = r.on ? w.monthDay(r.on, today) : "";
  const say = (title: string, sub = day) => ({ title, sub });
  switch (r.what) {
    case "on_the_way":
      return say(shops, "Yours when you have the coffee");
    case "earned":
      return say(shops);
    case "through_the_shop":
      return say(`${shops}, their own link`);
    case "refunded":
      return say(`${shops}, refunded`);
    case "used":
      return say("Used at checkout");
    case "came_back":
      return say(shops ? `Back again, ${shops}` : "Back again");
    case "ended":
      return say("Ran out");
    case "from_us":
      return say("From us");
    case "brought_a_friend":
      return say("You brought a friend");
    case "friend_waits":
      return say("A friend sent you", "Yours when you have your first coffee");
    case "came_with_a_friend":
      return say("A friend sent you");
  }
}

/** The next whole dollar: "16 more for $4.00" */
export function nextDollar(
  now: number,
  forADollar: number,
): { readonly more: number; readonly at: number; readonly cents: number } {
  const dollars = Math.floor(Math.max(now, 0) / forADollar) + 1;
  const at = dollars * forADollar;
  return { more: at - now, at, cents: dollars * 100 };
}
