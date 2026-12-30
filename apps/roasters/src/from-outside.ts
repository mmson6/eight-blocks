import type { Href } from "expo-router";
import { shopIn, toOurs } from "./links";
import { paths } from "./paths";
import { tabletCode } from "./settings/tablet-code";

export type FromOutside =
  /** A page of this app. `shop`: it is about this one, and somebody can work for several. */
  | { readonly open: Href; readonly shop?: string }
  /** The tool of whoever builds the app. */
  | { readonly tool: string }
  /** For another part of the app, like the way in of Google. No page changes. */
  | { readonly nothing: true };

/** Behind a widget, the menu of our icon and Siri: the same name as in src/out/opens.ts. */
const OURS: Readonly<Record<string, Href>> = {
  "/": paths.today,
  "/orders": paths.orders,
  "/roast": paths.roast,
  "/coffees": paths.coffees,
  "/numbers": paths.numbers,
  "/scan": paths.scan,
  "/receipt": paths.receipt(),
  "/week": paths.week(),
  "/sold-out": paths.soldOutWhich,
  "/all-roasted": paths.allRoastedNow,
};

/**
 * What a link means that comes from outside: an email, the code on a new tablet, an invite, a widget. The phones give us addresses of the
 * website (app-links.json, "roasters"), and those of our own scheme.
 */
export function fromOutside(address: string): FromOutside {
  const own = /^[a-z]+:\/\/open(\/[^?]*)?(?:\?shop=([\w-]+))?/.exec(address);
  if (own) return { open: OURS[own[1] ?? "/"] ?? paths.today, ...(own[2] ? { shop: own[2] } : {}) };
  if (/^exp[+:]/.test(address)) return { tool: address };
  // "com.googleusercontent.apps.123:/oauth2redirect": somebody comes back from the page of Google.
  if (!address.startsWith("/") && !/^https?:\/\//.test(address)) return { nothing: true };
  const path = address.replace(/^https?:\/\/[^/]+/, "") || "/";
  // The camera of the phone itself has read it: whoever leads the shop holds it in front of a new tablet.
  const code = tabletCode(path);
  if (code) return { open: paths.addTabletWith(code) };
  const link = /^\/join\/([^/?#]+)/.exec(path)?.[1];
  if (link) return { open: paths.invited(decodeURIComponent(link)) };
  const shop = shopIn(path);
  return shop ? { open: toOurs(path, shop), shop } : { open: paths.today };
}
