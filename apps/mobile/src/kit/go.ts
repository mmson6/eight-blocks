import { type Href, useRouter } from "expo-router";
import { useCallback } from "react";

/** Opens a page on top of this one. */
export function useGo() {
  const router = useRouter();
  return useCallback((to: Href) => router.push(to), [router]);
}

/** Back, or to where this page belongs, if somebody came straight to it from an email. */
export function useBack(home: Href = "/") {
  const router = useRouter();
  return useCallback(() => (router.canGoBack() ? router.back() : router.replace(home)), [router, home]);
}
