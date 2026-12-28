import { TABS } from "./kit/tab-bar";

/** Every page that lies over another one as a sheet, by the name of its file. `tall`: nearly the whole screen. */
export const sheets: readonly { readonly name: string; readonly tall?: boolean }[] = [
  { name: "options" },
  { name: "bag", tall: true },
  { name: "bag-line" },
  { name: "bag-how" },
  { name: "ship-to" },
  { name: "address-doubt" },
  { name: "missed" },
  { name: "calendar" },
  { name: "correct-email" },
  { name: "area", tall: true },
  { name: "directions" },
  { name: "hear" },
  { name: "signin-known" },
  { name: "friend" },
  { name: "ask-friend" },
  { name: "cancel" },
  { name: "too-late" },
  { name: "buy-again", tall: true },
  { name: "finished" },
  { name: "scanned" },
  { name: "start-regular", tall: true },
  { name: "regular-change", tall: true },
  { name: "regular-pause" },
  { name: "regular-card" },
];

const names = new Set(sheets.map((s) => s.name));
/** "/bag-line?at=2" is one, "/coffee/blue-door/guji" is a page. */
export const isSheet = (address: string): boolean => names.has(address.split(/[/?]/)[1] ?? "");

interface Stack {
  readonly routes: readonly { readonly name: string; readonly state?: Stack | undefined }[];
}
/** The tabs and all pages stand in one stack. */
function pagesIn(state: Stack | undefined): readonly string[] {
  const first = state?.routes[0];
  const stack = first?.name === "__root" ? first.state : state;
  return (stack?.routes ?? []).map((r) => r.name);
}
/** So many sheets lie over the last page. */
export function sheetsOnTop(state: Stack | undefined): number {
  const pages = pagesIn(state);
  return pages.length - 1 - pages.findLastIndex((name) => !names.has(name));
}

const TAB = new RegExp(`^/(${TABS.map((t) => (t.name === "index" ? "" : t.name)).join("|")})(\\?|$)`);
export const isTab = (address: string): boolean => TAB.test(address);

/** "/order/EB-1042?item=2" is a page of "order/[number]/index". */
const isPageOf = (address: string, name: string): boolean =>
  new RegExp(`^/${name.replace(/\/index$/, "").replace(/\[[^\]]+\]/g, "[^/?]+")}(\\?|$)`).test(address);

/**
 * Somebody has signed in. So many pages of signing in go, and then the page that they wanted comes, if it does not lie below them
 * already. Without a wish they are back where they were.
 */
export function afterSignIn(
  state: Stack | undefined,
  next: string | null,
): { readonly close: number; readonly open: string | null } {
  const pages = pagesIn(state);
  const last = pages.findLastIndex((name) => !name.startsWith("signin"));
  // They came straight to it, from an email.
  if (last < 0) return { close: 0, open: next ?? "/" };
  const there = pages[last] ?? "";
  const isThere = next === null || (!isTab(next) && isPageOf(next, there));
  return { close: pages.length - 1 - last, open: isThere ? null : next };
}
