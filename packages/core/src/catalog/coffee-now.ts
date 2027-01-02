// How a coffee stands right now, also a set. It is decided here and nowhere else. The server asks for every page and sends the answer along
// (`state`). The app for roasteries asks as well, as long as a tap waits there for a signal.

/** For the team of its shop. `part`: it is a set, and the reason is this coffee in it. So the set is back when that one is. */
export type CoffeeNow =
  | { readonly is: "draft" }
  | { readonly is: "archived" }
  /** `next`: its next roast for which orders are open, also if that one is full. null: there is none, so customers only find what is ready. */
  | { readonly is: "on_sale"; readonly next: string | null }
  /** Only for the roast on this day. For the one on `back` it is there again by itself. null: that one is not planned yet. */
  | {
      readonly is: "out_once";
      readonly on: string;
      readonly back: string | null;
      readonly part: string | null;
    }
  /** Until somebody turns it on again. */
  | { readonly is: "sold_out"; readonly part: string | null }
  | { readonly is: "season_over" };

/** For customers, who only want to know whether they can have it (`saleNow` in `use-cases/menu.ts`). */
export type SaleNow =
  | { readonly is: "for_sale" }
  | { readonly is: "sold_out" }
  | { readonly is: "season_over" }
  | { readonly is: "shop_away"; readonly backOn: string | null }
  /** It is off the page, or the shop is not here anymore. */
  | { readonly is: "gone" };

interface Kept {
  readonly status: "draft" | "published" | "archived";
  readonly saleState: "on_sale" | "sold_out" | "season_over";
}
/** A set can be had as long as all of its coffees can. This one of them is gone. */
export const goneFrom = <Part extends Kept>(parts: readonly Part[]): Part | undefined =>
  parts.find((p) => p.status !== "published" || p.saleState !== "on_sale");

interface Facts extends Kept {
  /** The coffees of a set. */
  readonly parts: readonly (Kept & { readonly name: string })[];
  /** Nobody can order it for the roast on this day anymore. */
  readonly without: { readonly on: string; readonly part: string | null } | null;
  /** The next days on which it is roasted. */
  readonly roasts: readonly string[];
}
export function coffeeNow({ status, saleState, parts, without, roasts }: Facts): CoffeeNow {
  if (status !== "published") return { is: status };
  if (saleState === "season_over") return { is: saleState };
  if (saleState === "sold_out") return { is: saleState, part: null };
  const gone = goneFrom(parts);
  if (gone) return { is: "sold_out", part: gone.name };
  return without
    ? { is: "out_once", ...without, back: roasts.find((on) => on > without.on) ?? null }
    : { is: "on_sale", next: roasts[0] ?? null };
}

/** Customers see it, also when it is sold out. */
export const isOnPage = (now: CoffeeNow): boolean => now.is !== "draft" && now.is !== "archived";
/** They can order it, if not for its next roast, then for the one after it. */
export const isOnSale = (now: CoffeeNow): boolean => now.is === "on_sale" || now.is === "out_once";

export type CoffeeStep = "on_sale" | "out_once" | "sold_out" | "season_over" | "draft";
/** What can be said about a coffee on the page, the most usual first. Staff says whether there is some, and whoever leads the shop the rest. */
export function coffeeSteps(now: CoffeeNow, leads: boolean): readonly CoffeeStep[] {
  const isSoldOut = now.is === "sold_out" && now.part === null;
  const steps: readonly (readonly [CoffeeStep, boolean])[] = [
    ["on_sale", isSoldOut || now.is === "season_over"],
    ["out_once", now.is === "on_sale" && now.next !== null],
    ["sold_out", !isSoldOut],
    ["season_over", leads && now.is !== "season_over"],
    ["draft", leads],
  ];
  return steps.flatMap(([step, isPossible]) => (isPossible ? [step] : []));
}
