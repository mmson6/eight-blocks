import { makeShared } from "@eightblocks/phone/api/shared";
import { useBack } from "@eightblocks/phone/kit/go";
import { type Href, usePathname, useRouter } from "expo-router";
import { createContext, use, useEffect, useMemo, useRef } from "react";
import { useWhether } from "../shop/shop";
import { pageAt } from "../where";
import { useShape } from "./shape";
import { addressOf, TABS, type TabInfo, tabsOf } from "./tabs";

/** What is open in each tab of a tablet, the last one on top. */
const open = makeShared<Readonly<Partial<Record<TabInfo["name"], readonly string[]>>>>({});
export const useOpenIn = (tab: TabInfo["name"]): readonly string[] => open.useNow()[tab] ?? [];
export const closeLast = (tab: TabInfo["name"]): void =>
  open.set((now) => ({ [tab]: (now[tab] ?? []).slice(0, -1) }));
/** Closes this page, if it is still the one on top. */
export const closeThis = (tab: TabInfo["name"], address: string): void => {
  if (open.now()[tab]?.at(-1) === address) closeLast(tab);
};
export const closeAll = (tab: TabInfo["name"]): void => open.set({ [tab]: [] });
/** Somebody is led to a tab itself, by a button, a notice or a widget. What was left open in it would lie over what they want to see. */
export function clearTabAt(address: string): void {
  const tab = TABS.find((t) => addressOf(t.name) === address.split("?")[0]);
  if (tab) closeAll(tab.name);
}
/** Another shop, or somebody else: nothing of the last one stays on the screen. */
export const closeEverything = (): void =>
  open.set((now) => Object.fromEntries(Object.keys(now).map((tab) => [tab, []])));

/** What hangs under the bar of a tablet, over the page: what happened, or what this tablet does. */
export const hangs = makeShared<{ readonly card: "notices" | "tablet" | null }>({ card: null });

/** Where a page stands on a tablet, and what "back" does there. null: on a phone, where it is a page of its own. */
export interface Spot {
  readonly how: "beside" | "full";
  /** null: it is the first one beside its list, so there is nothing to go back to. */
  readonly leave: (() => void) | null;
  /** Closes it all the same, for a page that is done. */
  readonly close: () => void;
  /** On a tablet that stands: this page is too long for half of it, so its list goes away as long as it is there. */
  readonly takeAll?: ((all: boolean) => void) | undefined;
}
/** Nobody has chosen this page: it stands beside the list because somebody has just come in. So it does not count as seen. */
export const ShownByItself = createContext(false);
export const SpotIs = createContext<Spot | null>(null);
export const useSpot = (): Spot | null => use(SpotIs);
/** What a page does when it is done, on every device. Whoever has gone on meanwhile stays there. */
export function useLeave(home: Href): () => void {
  const spot = useSpot();
  const back = useBack(home);
  return spot ? spot.close : back;
}

/** What belongs to none of the tabs lies in the first one that somebody has: whoever does the taxes has only Numbers. */
export function useFirstTab(): TabInfo["name"] {
  const { me, shop } = useWhether();
  const role = me?.shops.find((s) => s.slug === shop)?.role;
  return (role && tabsOf(role)[0]?.name) ?? "index";
}

/** Puts a page into its tab without going there yet. Returns the address of the tab. */
export function putInTab(to: string, first: TabInfo["name"], isOnTop = false): string | null {
  const found = pageAt(to);
  if (!found) return null;
  const tab = found.place.isApart ? first : found.place.tab;
  open.set((now) => {
    const before = isOnTop ? (now[tab] ?? []) : [];
    // The same page about somebody else takes its place, and does not lie on top of it.
    const isSame = before.length > 0 && pageAt(before.at(-1) ?? "")?.pattern === found.pattern;
    return { [tab]: [...(isSame ? before.slice(0, -1) : before), to] };
  });
  return addressOf(tab);
}

/** The address of what is open, also beside a list. `path`: where the app stands. */
export function useTopPage(path: string): string {
  const all = open.useNow();
  const tab = TABS.find((t) => addressOf(t.name) === path)?.name;
  return (tab && all[tab]?.at(-1)) || path;
}

/** A page leads itself into this tab, and the router has not arrived there yet. */
let onItsWay: TabInfo["name"] | null = null;
/** For a page that was opened alone and stands in a tab here: puts it there, and says where to go. */
export function leadIntoTab(to: string, first: TabInfo["name"]): Href | null {
  const tab = putInTab(to, first);
  onItsWay = TABS.find((t) => addressOf(t.name) === tab)?.name ?? null;
  return tab as Href | null;
}

const inside = new Map<string, string>();
/** A page of a tablet that has a list of its own, like the shop or the problems: what somebody has chosen in it is another page on a phone. */
export function useChosenInside(tab: TabInfo["name"], address: Href | null): void {
  const chosen = address === null ? null : String(address);
  const top = useOpenIn(tab).at(-1);
  useEffect(() => {
    if (top && chosen) inside.set(top, chosen);
    else if (top) inside.delete(top);
  }, [top, chosen]);
}

/**
 * A window can get small while somebody works in it: half a tablet beside the cash register, or a phone that folds. What stood beside its list is a
 * page of its own then (rule 9). The other way round each page leads itself into its tab (`PageRoute`).
 */
export function useFollowsTheWindow(): void {
  const shape = useShape();
  const path = usePathname();
  const router = useRouter();
  const last = useRef(shape);
  useEffect(() => {
    const was = last.current;
    last.current = shape;
    // Somebody pulls the border of a window back and forth, faster than the router goes.
    const tab = TABS.find((t) => addressOf(t.name) === path)?.name ?? onItsWay;
    if (tab !== onItsWay || shape === "phone") onItsWay = null;
    if (shape !== "phone" || was === "phone") return;
    const pages = tab ? (open.now()[tab] ?? []) : [];
    const chosen = inside.get(pages.at(-1) ?? "");
    inside.clear();
    closeEverything();
    for (const to of chosen ? [...pages, chosen] : pages) router.push(to as Href);
  }, [shape, path, router]);
}

/**
 * What `OpensItself` does in this app: on a tablet a page opens beside its list, or in the place of it. `isInside`: somebody presses in such a
 * page, so the new one lies on top of it, and "back" leads here.
 */
export function useOpensBeside(isInside: boolean): ((to: string) => boolean) | null {
  const router = useRouter();
  const shape = useShape();
  const first = useFirstTab();
  return useMemo(
    () =>
      shape === "phone"
        ? null
        : (to: string) => {
            const tab = putInTab(to, first, isInside);
            if (tab === null) {
              clearTabAt(to);
              return false;
            }
            // What lies over the page, like a sheet, goes first.
            if (router.canDismiss()) router.dismissAll();
            router.navigate(tab as Href);
            return true;
          },
    [router, shape, first, isInside],
  );
}
