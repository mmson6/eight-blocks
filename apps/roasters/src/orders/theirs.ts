import type { LineItem, ShopOrder } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { useNow } from "../kit/clock";
import { byServer, serverNow } from "../shop/server-clock";
import type { LineHere } from "../taps/after";
import type { KeptTap } from "../taps/queue";
import { UNDO_MS } from "../taps/undo-time";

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
/** Somebody has it since a moment, and so long a tap on the wrong name can be taken back (3.5). */
export interface Out {
  /** By the clock of our server. */
  readonly at: number;
  readonly until: number;
  /** There was no signal, so nobody has heard of it yet. */
  readonly waits: boolean;
}
/**
 * Handed over in the last ten minutes: here, and the lists do not know it yet, or on any device, and our server says so. null: not, or it was taken
 * back.
 */
export function outSince(number: string, taps: readonly KeptTap[], o: ShopOrder | undefined): Out | null {
  const said = taps.findLast(
    (t) => handsOver(t).includes(number) || (t.tap.what === "undo_hand_over" && t.tap.number === number),
  );
  if (said) {
    const at = byServer(said.at);
    return said.tap.what === "hand_over" ? { at, until: at + UNDO_MS, waits: !said.isDone } : null;
  }
  const at = o?.history.findLast((h) => h.what === "handed_over")?.at;
  const until = o?.status === "fulfilled" && o.undoUntil ? Date.parse(o.undoUntil) : 0;
  return at && until > serverNow() ? { at: Date.parse(at), until, waits: false } : null;
}

/** "9:52": how long somebody can still take a tap back. null: it is over. */
export function useLeftToUndo(until: number | null): string | null {
  useNow(until === null ? null : 1000);
  if (until === null) return null;
  const left = Math.floor((until - serverNow()) / 1000);
  return left <= 0 ? null : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
}
