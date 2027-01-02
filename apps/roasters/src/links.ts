import type { Href } from "expo-router";
import { paths } from "./paths";

// Notices, emails and stickers name a page by its address on the website. Here is where the same page stands in this app. What the app does not
// have opens as a page of the website, inside of it.

type To = (found: readonly string[], query: URLSearchParams) => Href;
const PAGES: readonly (readonly [RegExp, To])[] = [
  [/^$/, () => paths.today],
  [/^\/orders\/([\w-]+)$/, ([, number = ""]) => paths.order(number)],
  [/^\/orders$/, () => paths.orders],
  [/^\/labels$/, () => paths.ship],
  [/^\/labels\/printed$/, () => paths.ship],
  [/^\/roasts\/log$/, () => paths.roastLog],
  [/^\/roasts\/(\d{4}-\d\d-\d\d)$/, ([, on = ""]) => paths.roastDay(on)],
  [/^\/roasts$/, () => paths.roast],
  [/^\/problems\/stopped\/([\w-]+)$/, ([, id = ""]) => paths.stopped(id)],
  [/^\/problems\/([\w-]{36})$/, ([, id = ""]) => paths.problem(id)],
  [/^\/problems\/pattern$/, () => paths.pattern],
  [/^\/problems$/, () => paths.problems],
  [/^\/stickers$/, () => paths.stickers({})],
  [/^\/coffees\/([\w-]{36})$/, ([, id = ""]) => paths.coffee(id)],
  [/^\/coffees$/, () => paths.coffees],
  [/^\/wholesale\/orders\/([\w-]+)$/, ([, number = ""]) => paths.business(number)],
  [/^\/payouts\/([\w-]{36})$/, ([, id = ""]) => paths.payout(id)],
  [/^\/payouts$/, () => paths.payouts],
  [/^\/review$/, (_, q) => paths.week(q.get("week") ?? undefined)],
  [/^\/ahead\/cash$/, () => paths.ahead],
  [/^\/ahead\/green(\/order)?$/, () => paths.green],
  [/^\/costs\/receipts\/([\w-]{36})$/, ([, id = ""]) => paths.receipt(id)],
  [/^\/costs$/, () => paths.costs()],
  [/^\/team$/, () => paths.shopAt("team")],
  [/^\/team\/devices$/, () => paths.shopAt("tablets")],
  [/^\/days\/off$/, () => paths.shopAt("days-off")],
  [/^\/days$/, () => paths.roastDays],
  [/^\/talk\/[\w-]{36}$/, () => paths.writeToUs],
];

/** `address`: "/roaster/blue-door/orders/EB-1042", from a notice. */
export function toOurs(address: string, shop: string): Href {
  const [path = "", query = ""] = address.split("?");
  const mine = path.replace(new RegExp(`^/roaster/${shop}(?=/|$)`), "");
  if (mine === path && path.startsWith("/")) return paths.ours(address);
  for (const [like, to] of PAGES) {
    const found = like.exec(mine);
    if (found) return to(found, new URLSearchParams(query));
  }
  return paths.web(`${mine}${query ? `?${query}` : ""}`);
}

/** Which shop an address is about. null: none. */
export const shopIn = (address: string): string | null =>
  /^(?:https?:\/\/[^/]+)?\/roaster\/([\w-]+)/.exec(address)?.[1] ?? null;
