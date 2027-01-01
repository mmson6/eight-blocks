import type { Home, ShelfBag } from "@eightblocks/contracts";
import { ageOf, type Next, type Shelf } from "../shelf/words";

/** The one thing that matters now, large at the top of Today (App 2.1 to 2.6). */
export type Hero =
  /** It waits at the counter. */
  | { readonly is: "ready"; readonly number: string }
  /** The last coffee ends, and an order would still be in time. */
  | { readonly is: "low"; readonly next: Next; readonly bag: ShelfBag }
  | { readonly is: "best"; readonly bag: ShelfBag }
  | { readonly is: "order"; readonly number: string }
  | { readonly is: "quiet"; readonly next: Next | null; readonly bags: readonly ShelfBag[] }
  /** Somebody who has bought nothing yet. */
  | { readonly is: "first" };

export function chooseHero(o: {
  readonly live: Home["live"];
  readonly shelf: Pick<Shelf, "today" | "bags" | "next" | "tried"> | null;
}): Hero {
  const { live, shelf } = o;
  if (live?.state.is === "ready") return { is: "ready", number: live.number };
  // Nobody should drink it, or nothing goes on before they have chosen.
  if (live?.state.is === "do_not_drink" || (live?.state.is === "asks" && !live.state.mayWait))
    return { is: "order", number: live.number };
  const next = shelf?.next ?? null;
  const last = next && shelf?.bags.find((b) => b.id === next.bag);
  if (next?.hurry && last) return { is: "low", next, bag: last };
  const open = shelf?.bags.filter((b) => b.state === "open") ?? [];
  // One morning only. An order that is on its way stands in the bar above the tabs meanwhile.
  const best = shelf && open.find((b) => ageOf(b, shelf.today) === "best_from_today");
  if (best) return { is: "best", bag: best };
  if (live) return { is: "order", number: live.number };
  if (shelf && (shelf.bags.length > 0 || shelf.tried > 0)) return { is: "quiet", next, bags: open };
  return { is: "first" };
}
