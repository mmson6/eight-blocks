import { type Href, useNavigationContainerRef, useRouter } from "expo-router";
import { useCallback } from "react";
import { usePages } from "./pages";

/**
 * Opens something on top of this page. A page never lies over a sheet: an iPhone would put it behind the sheet, where nobody sees it. So
 * the sheets close first. `instead`: this page or sheet goes, and the other one comes in its place.
 */
function useOpen(instead: boolean) {
  const router = useRouter();
  const container = useNavigationContainerRef();
  const { isSheet, sheetsOnTop } = usePages();
  return useCallback(
    (to: Href) => {
      const over = isSheet(String(to)) ? 0 : sheetsOnTop(container.current?.getRootState());
      if (over > 0) {
        router.dismiss(over);
        router.push(to);
      } else if (instead) router.replace(to);
      else router.push(to);
    },
    [router, container, instead, isSheet, sheetsOnTop],
  );
}
export const useGo = () => useOpen(false);
export const useGoInstead = () => useOpen(true);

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

/** Back, or to where this page belongs, if somebody came straight to it from an email. */
export function useBack(home: Href = "/") {
  const router = useRouter();
  return useCallback(() => (router.canGoBack() ? router.back() : router.replace(home)), [router, home]);
}
