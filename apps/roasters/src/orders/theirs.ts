import type { LineItem, ShopOrder } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useNow } from "../kit/clock";
import { serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import type { LineHere } from "../taps/after";
import { type KeptTap, useTaps } from "../taps/queue";

/** What a page at the counter has to know about somebody's bags. The list knows it, too, so the page opens without a signal. */
export interface Theirs {
  readonly number: string;
  /** "Dana Kim", as it is called out and as it stands on the bag. */
  readonly called: string;
  readonly first: string;
  readonly items: readonly LineItem[];
  readonly roastedOn: string | null;
}
export function theirsOf(o: ShopOrder | undefined, line: LineHere | undefined): Theirs | null {
  if (o)
    return {
      number: o.number,
      called: o.called,
      first: w.firstName(o.called) || o.number,
      items: o.lineItems,
      roastedOn: o.roastedOn,
    };
  if (line)
    return {
      number: line.number,
      called: line.called,
      first: w.firstName(line.called) || line.number,
      items: line.items,
      roastedOn: line.roastedOn,
    };
  return null;
}
export const bagsOf = (items: readonly Pick<LineItem, "quantity">[]): number =>
  items.reduce((n, i) => n + i.quantity, 0);

const handsOver = (t: KeptTap): readonly string[] => (t.tap.what === "hand_over" ? t.tap.numbers : []);
/** Handed over on this device, and the lists do not know it yet. null: not, or it was taken back. */
export function useHandedHere(number: string): { readonly at: number; readonly isSent: boolean } | null {
  const { shop } = useShop();
  const taps = useTaps();
  let found: { at: number; isSent: boolean } | null = null;
  for (const t of taps) {
    if (t.shop !== shop) continue;
    if (handsOver(t).includes(number)) found = { at: t.at, isSent: t.isDone };
    if (t.tap.what === "undo_hand_over" && t.tap.number === number) found = null;
  }
  return found;
}

export const UNDO_MS = 10 * 60_000;
/** "9:52": how long somebody can still take a tap back. null: it is over. */
export function useLeftToUndo(until: number | null): string | null {
  useNow(until === null ? null : 1000);
  if (until === null) return null;
  const left = Math.floor((until - serverNow()) / 1000);
  return left <= 0 ? null : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}
