import type { BagWish } from "@eightblocks/contracts";
import { type BagInBrowser, writeBag } from "../bag/cookie";

// What somebody typed about a gift, between the form (Web 12.9) and paying it. It names a friend, so it never stands in an
// address. It stays in this tab, and goes when the gift is paid.

export interface GiftTyped {
  readonly variantId: string;
  readonly quantity: number;
  readonly to: string;
  /** `ask`: we write to the friend. `know`: the giver types the address when they pay. */
  readonly how: "ask" | "know";
  readonly email: string;
  readonly note: string;
}

const KEY = "eightblocks:gift";
/** A browser may refuse to keep something. Then it stays as long as nobody loads the page anew. */
let here: GiftTyped | null = null;

export function keepGift(gift: GiftTyped): void {
  here = gift;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(gift));
  } catch {
    // It is kept above.
  }
}

/** What was typed for this coffee. The words also help when another size was picked. */
export function giftTyped(): GiftTyped | null {
  try {
    const found = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Partial<GiftTyped> | null;
    if (found && typeof found.to === "string" && typeof found.note === "string") return found as GiftTyped;
  } catch {
    // Nothing there, or somebody wrote something else into it.
  }
  return here;
}

export function forgetGift(): void {
  here = null;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // It is gone above.
  }
}

/** The one coffee of a gift. The bag of this browser stays as it is. */
export const giftBag = (o: {
  readonly variantId: string;
  readonly quantity: number;
  readonly grind: BagWish["grind"];
  readonly shopId: string;
  readonly on: string | null;
}): BagInBrowser & { readonly raw: string } => {
  const bag: BagInBrowser = {
    lines: [
      {
        variantId: o.variantId,
        grind: o.grind,
        quantity: o.quantity,
        from: "roast",
        saw: null,
        ...(o.on ? { notBefore: o.on } : {}),
      },
    ],
    shops: [{ roasteryId: o.shopId, get: "shipping", trips: "one" }],
  };
  return { ...bag, raw: writeBag(bag) };
};
