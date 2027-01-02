import type { Href } from "expo-router";
import { createContext, use } from "react";

/**
 * A page that lies over another one as a sheet, by the name of its file. `tall`: nearly the whole screen, and what is in it moves. Every other
 * one is as high as what stands in it. "phone": on a tablet there is room for all of it.
 */
export interface SheetInfo {
  readonly name: string;
  readonly tall?: boolean | "phone";
}

interface Stack {
  readonly routes: readonly { readonly name: string; readonly state?: Stack | undefined }[];
}
/** The tabs and all pages stand in one stack. */
function pagesIn(state: Stack | undefined): readonly string[] {
  const first = state?.routes[0];
  const stack = first?.name === "__root" ? first.state : state;
  return (stack?.routes ?? []).map((r) => r.name);
}

/** "/order/EB-1042?item=2" is a page of "order/[number]/index". */
const isPageOf = (address: string, name: string): boolean =>
  new RegExp(`^/${name.replace(/\/index$/, "").replace(/\[[^\]]+\]/g, "[^/?]+")}(\\?|$)`).test(address);

/** What stands there when a page does not come, in the words of this app. */
export interface TroubleWords {
  readonly says: Readonly<
    Partial<
      Record<"no_signal" | "down" | "gone" | "sign_in" | "ours", readonly [title: string, text: string]>
    >
  >;
  /** Where somebody goes on who came to something that is gone. */
  readonly goes: { readonly name: string; readonly to: Href };
  readonly signIn: Href;
  /** Nothing is kept on this device yet, and there is no signal: what comes once there is one. */
  readonly once: string;
}

/**
 * What each app has of its own: its first pages, by the names of their files, and its sheets. The kit opens and closes them. Without words of
 * its own it says what the app for customers says.
 */
export function makePages({
  tabs,
  sheets,
  trouble,
}: {
  readonly tabs: readonly { readonly name: string }[];
  readonly sheets: readonly SheetInfo[];
  readonly trouble?: TroubleWords;
}) {
  const names = new Set(sheets.map((s) => s.name));
  const tall = new Map(sheets.map((s) => [s.name, s.tall ?? false]));
  const low = new Set(sheets.filter((s) => !s.tall).map((s) => `/${s.name}`));
  const TAB = new RegExp(`^/(${tabs.map((t) => (t.name === "index" ? "" : t.name)).join("|")})(\\?|$)`);
  const isTab = (address: string): boolean => TAB.test(address);
  return {
    sheets,
    trouble,
    isTab,
    /** "/bag-line?at=2" is one, "/coffee/blue-door/guji" is a page. */
    isSheet: (address: string): boolean => names.has(address.split(/[/?]/)[1] ?? ""),
    /** The phone that draws the sheet and what stands in it both ask here, or one of them would be higher than the other. */
    isTall(name: string, wide: boolean): boolean {
      const is = tall.get(name) ?? false;
      return is === "phone" ? !wide : is;
    },
    /** One that leaves the upper part of the screen free. */
    isLowSheet: (address: string): boolean => low.has(address),
    /** So many sheets lie over the last page. */
    sheetsOnTop(state: Stack | undefined): number {
      const pages = pagesIn(state);
      return pages.length - 1 - pages.findLastIndex((name) => !names.has(name));
    },
    /**
     * Somebody has signed in. So many pages of signing in go, and then the page that they wanted comes, if it does not lie below them
     * already. Without a wish they are back where they were.
     */
    afterSignIn(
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
    },
  };
}
export type Pages = ReturnType<typeof makePages>;

const Context = createContext<Pages | null>(null);
/** Stands once around the whole app. */
export const PagesProvider = Context.Provider;
export function usePages(): Pages {
  const pages = use(Context);
  if (!pages) throw new Error("usePages needs a PagesProvider above it");
  return pages;
}
