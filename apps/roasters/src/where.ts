import type { TabInfo } from "./kit/tabs";

// Where each page stands on a tablet. A phone shows one page after the other, by its address. A tablet shows the same page in its tab: beside
// the list it belongs to, or in the place of it.

export interface Place {
  readonly tab: TabInfo["name"];
  readonly how: "beside" | "full";
  /** It belongs to none of the tabs. It only has to lie in one of them. */
  readonly isApart?: true;
}
const beside = (tab: TabInfo["name"]): Place => ({ tab, how: "beside" });
const full = (tab: TabInfo["name"]): Place => ({ tab, how: "full" });
/** Behind the name of the shop, or behind the picture of whoever works here. */
const apart: Place = { tab: "index", how: "full", isApart: true };

export const PLACES = {
  "/order/[number]": beside("orders"),
  "/look-for/[number]": beside("orders"),
  "/write/[number]": beside("orders"),
  "/box/[number]": beside("orders"),
  "/labels": beside("orders"),
  "/business/[number]": beside("orders"),
  "/both/[numbers]": beside("orders"),
  "/not-here": beside("orders"),
  "/which-one/[first]": beside("orders"),
  "/batch/[id]": full("roast"),
  "/weigh": beside("roast"),
  "/roast-coffee/[on]/[coffee]": beside("roast"),
  "/short/[on]/[coffee]": beside("roast"),
  "/roasted/[on]": full("roast"),
  "/pack/[on]": full("roast"),
  "/roast-days": full("roast"),
  "/roast-log": full("roast"),
  "/stopped/[id]": full("roast"),
  "/shelf-ready": full("index"),
  "/closing": full("index"),
  "/coffee/[id]": beside("coffees"),
  "/price/[id]": beside("coffees"),
  "/details/[id]": beside("coffees"),
  "/photo/[id]": beside("coffees"),
  "/green": full("coffees"),
  "/count": full("coffees"),
  "/week": full("numbers"),
  "/missing": full("numbers"),
  "/sales": full("numbers"),
  "/bags": full("numbers"),
  "/costs": full("numbers"),
  "/payouts": full("numbers"),
  "/payout/[id]": full("numbers"),
  "/ahead": full("numbers"),
  "/problems": apart,
  "/problem/[id]": apart,
  "/pattern": apart,
  "/shop": apart,
  "/shop/[page]": apart,
  "/me": apart,
} as const satisfies Readonly<Record<string, Place>>;
export type PagePattern = keyof typeof PLACES;

export interface Found {
  readonly pattern: PagePattern;
  readonly place: Place;
  /** What stands in the address: `{ number: "EB-1042" }`, also what comes after "?". */
  readonly params: Readonly<Record<string, string>>;
}

const PATTERNS = Object.entries(PLACES).map(([pattern, place]) => {
  const names = [...pattern.matchAll(/\[(\w+)\]/g)].map((m) => m[1] ?? "");
  const like = new RegExp(`^${pattern.replace(/\[\w+\]/g, "([^/]+)")}$`);
  return { pattern: pattern as PagePattern, place: place as Place, names, like };
});

/** The page behind an address. null: this one has no place in a tab. */
export function pageAt(address: string): Found | null {
  const [path = "", query = ""] = address.split("?");
  for (const { pattern, place, names, like } of PATTERNS) {
    const found = like.exec(path);
    if (!found) continue;
    const inPath = names.map((name, i) => [name, decodeURIComponent(found[i + 1] ?? "")] as const);
    return {
      pattern,
      place,
      params: { ...Object.fromEntries(new URLSearchParams(query)), ...Object.fromEntries(inPath) },
    };
  }
  return null;
}
