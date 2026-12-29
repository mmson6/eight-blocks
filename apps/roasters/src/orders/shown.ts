import { makeShared } from "@eightblocks/phone/api/shared";
import { useOpenIn } from "../kit/beside";
import { pageAt } from "../where";

/** Which of the four lists is open. A line on the page Today can open one, too. */
export type Shown = "shelf" | "ship" | "roast" | "done";
const shown = makeShared<{ readonly list: Shown }>({ list: "shelf" });
export const useShown = () => shown.useNow().list;
export const show = (list: Shown): void => shown.set({ list });

/** What stands beside the list on a tablet: the numbers of its orders. */
export function useChosen(): (number: string) => boolean {
  const last = useOpenIn("orders").at(-1);
  const params = last ? pageAt(last)?.params : undefined;
  const all = new Set([params?.number, ...(params?.numbers ?? "").split(/[+,]/)].filter(Boolean));
  return (number) => all.has(number);
}
