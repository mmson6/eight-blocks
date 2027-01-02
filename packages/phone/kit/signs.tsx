import { useIsFocused, usePathname } from "expo-router";
import { useEffect, useState, useSyncExternalStore } from "react";
import { makeShared } from "../api/shared";
import { usePages } from "./pages";
import { heard, type Word, withoutWord, withWord } from "./white-signs";

const said = makeShared<{ pages: readonly Word[]; above: readonly Word[] }>({ pages: [], above: [] });

/** Whether the clock and the battery are white now. kit/frame.tsx tells it to the phone, and hears only of a change. */
export const useWhiteSigns = (): boolean | null => useSyncExternalStore(said.listen, () => heard(said.now()));

const change = (where: "pages" | "above", next: readonly Word[]): void => {
  if (next !== said.now()[where]) said.set({ [where]: next });
};
function useSays(where: "pages" | "above", white: boolean, is: "seen" | "covered" | "below a sheet"): void {
  const [who] = useState(() => ({}));
  useEffect(() => {
    const all = said.now()[where];
    // A sheet leaves the top of the page to be seen, so the page is heard as before.
    const isHeard = is === "seen" || (is === "below a sheet" && all.some((x) => x.who === who));
    change(where, isHeard ? withWord(all, who, white) : withoutWord(all, who));
  }, [where, white, is, who]);
  useEffect(() => () => change(where, withoutWord(said.now()[where], who)), [where, who]);
}

/** On what ground the clock and the battery of the phone stand here. For a page: it is heard while people see it. */
export function Signs({ white }: { readonly white: boolean }) {
  const isInFront = useIsFocused();
  const place = usePathname();
  const { isSheet } = usePages();
  useSays("pages", white, isInFront ? "seen" : isSheet(place) ? "below a sheet" : "covered");
  return null;
}

/** The same for what lies above every page, like a person who rings. */
export function SignsAbove({ white }: { readonly white: boolean }) {
  useSays("above", white, "seen");
  return null;
}
