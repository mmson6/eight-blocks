import { Platform } from "react-native";

export type Os = "ios" | "android";

/** What stands behind the ? of the version that runs in a browser. That version is for tests and pictures, and nobody else gets it. */
const asked = (name: string): string | null =>
  Platform.OS === "web" ? new URLSearchParams(window.location.search).get(name) : null;

/** An answer from the address holds for the whole visit, because the next page has another address. */
export function fromAddress(name: string): string | null {
  if (Platform.OS !== "web") return null;
  const said = asked(name);
  try {
    if (said !== null) window.sessionStorage.setItem(name, said);
    return window.sessionStorage.getItem(name);
  } catch {
    return said;
  }
}

/** The version in a browser can show either: `?os=android`. Without that it goes by the phone on which the browser runs. */
const inBrowser = (): boolean =>
  Platform.OS === "web" &&
  (fromAddress("os") ?? (/Android/.test(window.navigator?.userAgent ?? "") ? "android" : "ios")) ===
    "android";

/** The app looks like what the phone looks like. */
export const OS: Os = Platform.OS === "android" || inBrowser() ? "android" : "ios";

export const isIphone = OS === "ios";
export const isBrowser = Platform.OS === "web";

/** One value for each of the two. */
export const byOs = <T>(iphone: T, android: T): T => (isIphone ? iphone : android);
