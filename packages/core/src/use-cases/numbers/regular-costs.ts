import { addDays, type PlainDate } from "../../shared/plain-date";
import type { Tx } from "../tx";
import type { RegularRow } from "./desk";

/** What somebody can say about a cost that comes back by itself. */
export type RegularSaid = Omit<RegularRow, "id" | "startsOn" | "typedOn">;

/**
 * Weeks were counted with it, so another amount is a new row, and they keep the old one. What somebody typed today is a slip, and nothing was counted
 * yet with what begins later: both are written over.
 */
export const keepsPast = (r: Pick<RegularRow, "typedOn" | "startsOn">, today: PlainDate): boolean =>
  r.typedOn < today && (r.startsOn === null || r.startsOn <= today);

/**
 * A cost that is typed for the first time was always there. After one that is over it begins today, and beside one whose last day is known with its
 * first payment, or the weeks before would have both.
 */
export function beginsOn(
  all: readonly Pick<RegularRow, "category" | "endedOn">[],
  { category, nextOn }: Pick<RegularRow, "category" | "nextOn">,
  today: PlainDate,
): PlainDate | null {
  const ends = all.flatMap((r) => (r.category === category && r.endedOn !== null ? [r.endedOn] : []));
  if (ends.length === 0) return null;
  return ends.some((d) => d >= today) && nextOn > today ? nextOn : today;
}

/** What a cost is from a day on: its amount, its next day, and its end. */
export async function changeRegular(
  tx: Tx,
  shopId: string,
  old: RegularRow,
  said: RegularSaid,
  { from, today, now }: { readonly from: PlainDate; readonly today: PlainDate; readonly now: Date },
): Promise<string> {
  const isOther = said.amount !== old.amount || said.every !== old.every;
  if (!isOther || !keepsPast(old, today) || (old.startsOn !== null && from <= old.startsOn))
    return tx.numbers.saveRegular(shopId, { ...old, ...said }, now);
  const isOver = said.endedOn !== null && said.endedOn < from;
  const end = isOver ? said.endedOn : addDays(from, -1);
  await tx.numbers.saveRegular(shopId, { ...old, endedOn: end }, now);
  return isOver ? old.id : tx.numbers.saveRegular(shopId, { ...said, id: null, startsOn: from }, now);
}
