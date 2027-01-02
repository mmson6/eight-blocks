import { makeShared } from "@eightblocks/phone/api/shared";
import { useOpenIn } from "../kit/beside";
import { useOffers } from "../shop/offers";
import { useWork } from "../today/work";
import { pageAt } from "../where";

/** Which of the four lists is open. A line on the page Today can open one, too. */
export type Shown = "shelf" | "ship" | "roast" | "done";
const shown = makeShared<{ readonly list: Shown }>({ list: "shelf" });
/** Without a pickup there is no shelf, and without boxes no list of them, except for what is still there from before. */
export function useLists(): readonly Shown[] {
  const { pickup, boxes } = useOffers();
  const { day, pickups, toSetAside, toKeep } = useWork();
  const all: readonly Shown[] = ["shelf", "ship", "roast", "done"];
  const isThere: Readonly<Partial<Record<Shown, boolean>>> = {
    shelf: pickup || pickups.length + toSetAside.length + toKeep.length > 0,
    ship: boxes || (day.data?.toShip.length ?? 0) > 0,
  };
  return all.filter((list) => isThere[list] ?? true);
}
export function useShown(): Shown {
  const all = useLists();
  const { list } = shown.useNow();
  return all.includes(list) ? list : (all[0] ?? "roast");
}
export const show = (list: Shown): void => shown.set({ list });

/** What stands beside the list on a tablet: the numbers of its orders. */
export function useChosen(): (number: string) => boolean {
  const last = useOpenIn("orders").at(-1);
  const params = last ? pageAt(last)?.params : undefined;
  const all = new Set([params?.number, ...(params?.numbers ?? "").split(/[+,]/)].filter(Boolean));
  return (number) => all.has(number);
}
