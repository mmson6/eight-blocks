import type { CoffeeLook } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

/** A bag from somewhere else, before it stands on the shelf (App 6.7 and 6.8). */
export interface Draft {
  /** A coffee of a shop here. Then it has its own picture. */
  readonly coffeeId: string | null;
  readonly look: CoffeeLook | null;
  readonly name: string;
  readonly roaster: string;
  readonly roastedOn: string | null;
  readonly grams: number;
  readonly left: Left;
}
export const LEFTS = [
  { key: "1", name: "Full", says: "full" },
  { key: "0.75", name: "¾", says: "three quarters" },
  { key: "0.5", name: "Half", says: "half" },
  { key: "0.25", name: "¼", says: "a quarter" },
] as const;
export type Left = (typeof LEFTS)[number]["key"];

/** What bags are sold in here. */
export const SIZES = [227, 283, 340, 454, 907, 2268] as const;
export const USUAL_GRAMS = 340;
export const EMPTY_DRAFT: Draft = {
  coffeeId: null,
  look: null,
  name: "",
  roaster: "",
  roastedOn: null,
  grams: USUAL_GRAMS,
  left: "1",
};

/** "12 oz, full" */
export const amountSays = (d: Pick<Draft, "grams" | "left">): string =>
  `${w.weight(d.grams)}, ${LEFTS.find((l) => l.key === d.left)?.says ?? ""}`;
/** A label says 250 g, and nobody has a button for it: then it stands beside the others. */
export const sizesWith = (grams: number): readonly number[] =>
  SIZES.some((s) => w.weight(s) === w.weight(grams)) ? SIZES : [...SIZES, grams].sort((a, b) => a - b);

/** What the server takes. Null: something is missing, and which. */
export function asBag(d: Draft):
  | { readonly missing: "name" | "roaster" | "roastedOn" }
  | {
      readonly body: {
        readonly coffeeId?: string;
        readonly name: string;
        readonly roaster: string;
        readonly roastedOn: string;
        readonly grams: number;
        readonly cups?: number;
      };
    } {
  const [name, roaster] = [d.name.trim(), d.roaster.trim()];
  if (!name) return { missing: "name" };
  if (!roaster) return { missing: "roaster" };
  if (!d.roastedOn) return { missing: "roastedOn" };
  return {
    body: {
      ...(d.coffeeId ? { coffeeId: d.coffeeId } : {}),
      name,
      roaster,
      roastedOn: d.roastedOn,
      grams: d.grams,
      // A full bag is counted by the server.
      ...(d.left === "1" ? {} : { cups: Math.max(1, Math.round(w.cups(d.grams) * Number(d.left))) }),
    },
  };
}

/** What the camera has read, for the page that opens after it. */
let read: Draft | null = null;
export const keepDraft = (d: Draft | null): void => {
  read = d;
};
export const draftNow = (): Draft | null => read;
