import {
  router as anywhere,
  type Href,
  useFocusEffect,
  useNavigation,
  useNavigationContainerRef,
  useRouter,
} from "expo-router";
import { createContext, use, useCallback, useEffect } from "react";
import { Keyboard } from "react-native";
import { type Pages, usePages } from "./pages";

/**
 * On a tablet some pages do not lie over this one: they stand beside their list. The app opens them itself then, and says true. null: every
 * page opens as on a phone.
 */
export const OpensItself = createContext<((to: string) => boolean) | null>(null);

/**
 * Opens something on top of this page. A page never lies over a sheet: an iPhone would put it behind the sheet, where nobody sees it. So
 * the sheets close first. `instead`: this page or sheet goes, and the other one comes in its place. Whoever opens something has typed enough: on a
 * tablet the list with its search stays where it is, and the keyboard would cover the new page.
 *
 * The tabs stand below every page already, so a button that leads to one closes what lies over them. Pushed like a page they would be there
 * twice, with the old page in between, and after forty bags of a morning forty times.
 */
function useOpen(instead: boolean) {
  const router = useRouter();
  const container = useNavigationContainerRef();
  const { isSheet, isTab, sheetsOnTop } = usePages();
  const itself = use(OpensItself);
  return useCallback(
    (to: Href) => {
      Keyboard.dismiss();
      if (itself?.(String(to))) return;
      if (isTab(String(to))) return router.dismissTo(to);
      const over = isSheet(String(to)) ? 0 : sheetsOnTop(container.current?.getRootState());
      if (over > 0) {
        router.dismiss(over);
        router.push(to);
      } else if (instead) router.replace(to);
      else router.push(to);
    },
    [router, container, instead, isSheet, isTab, sheetsOnTop, itself],
  );
}
export const useGo = () => useOpen(false);
export const useGoInstead = () => useOpen(true);

/** This page has nothing to show, and leads somebody on. */
export function Instead({ to }: { readonly to: Href }): null {
  const instead = useGoInstead();
  useFocusEffect(useCallback(() => instead(to), [instead, to]));
  return null;
}

/** They are in: back to where they were, or on to what they wanted. */
export function useLeaveSignIn() {
  const router = useRouter();
  const container = useNavigationContainerRef();
  const { afterSignIn, isTab } = usePages();
  return useCallback(
    (next: Href | null) => {
      const { close, open } = afterSignIn(container.current?.getRootState(), next && String(next));
      if (close > 0) router.dismiss(close);
      if (open === null) return;
      if (close === 0 || isTab(open)) router.dismissTo(open as Href);
      else router.push(open as Href);
    },
    [router, container, afterSignIn, isTab],
  );
}

/**
 * Back, or to where this page belongs, if somebody came straight to it from an email. With a weak signal an answer takes so long that somebody
 * has closed this page meanwhile. Then it leaves the page below it alone.
 */
export function useBack(home: Href = "/") {
  const router = useRouter();
  const page = useNavigation();
  return useCallback(() => {
    if (!page.isFocused()) return;
    if (router.canGoBack()) router.back();
    else router.replace(home);
  }, [router, page, home]);
}

let close: (() => void) | null = null;
/** The sheet of a link that has started the app. */
let waits: Href | null = null;
/**
 * A link from outside opens `address` on top of whatever is open, and a tab without anything over it. A page never lies over a sheet, so before
 * that the sheets go. `isFirst`: the link has started the app. A sheet needs a page below it, or an iPhone would make it the whole screen, up to
 * the clock. So the first tab comes, and the sheet over it. null: it is open already.
 */
export function comesIn(address: string, isFirst: boolean, { isSheet, isTab }: Pages): string | null {
  close?.();
  if (isFirst && isSheet(address)) {
    waits = address as Href;
    return "/";
  }
  if (isFirst || !isTab(address)) return address;
  anywhere.dismissTo(address as Href);
  return null;
}
/** Stands once in the frame of an app (kit/frame.tsx). */
export function useLinks(): void {
  const router = useRouter();
  const container = useNavigationContainerRef();
  const { sheetsOnTop } = usePages();
  useEffect(() => {
    close = () => {
      Keyboard.dismiss();
      const count = sheetsOnTop(container.current?.getRootState());
      // Not through the router: that one waits for a moment, and would then close the new page.
      if (count > 0) container.current?.dispatch({ type: "POP", payload: { count } });
    };
    return () => {
      close = null;
    };
  }, [container, sheetsOnTop]);
  useEffect(() => {
    if (waits) router.push(waits);
    waits = null;
  }, [router]);
}
