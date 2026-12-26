import type { PlainDate } from "../shared/plain-date";
import type { EntryKind } from "./entries";
import type { Movement, MovementKind } from "./movement";

// Every night: is everything that happened at the payment company in our books, and the other way round? They count in
// days of UTC, and so does this.

/** Which of our entries stands for which of their lines. The others never touch the account there. */
const THEIRS: Readonly<Partial<Record<EntryKind, MovementKind>>> = {
  order_paid: "payment",
  postage_paid: "payment",
  invoice_paid: "payment",
  refund: "refund",
  refund_came_back: "refund_came_back",
  payout: "transfer",
  tax_payout: "transfer",
  dispute: "dispute",
};

/** What our books say about money at the payment company, added up for one payment, refund, payout or dispute. */
export interface Booked {
  readonly kind: EntryKind;
  readonly ref: string;
  readonly amount: number;
  readonly on: PlainDate;
}

export interface Difference {
  readonly what: MovementKind;
  readonly ref: string;
  /** null: it is not there at all. */
  readonly theirs: number | null;
  readonly ours: number | null;
}

export interface ClosedDay {
  readonly lines: number;
  /** What they took, to be booked with the day. The fee of a dispute is part of the dispute. */
  readonly fees: number;
  /** What went to our own bank, or came back from it. */
  readonly toOurBank: number;
  readonly differences: readonly Difference[];
}

const utcDay = (at: Date): PlainDate => at.toISOString().slice(0, 10) as PlainDate;
const keyOf = (what: MovementKind, ref: string): string => `${what} ${ref}`;

function added(rows: readonly { readonly key: string; readonly amount: number }[]): Map<string, number> {
  const sums = new Map<string, number>();
  for (const { key, amount } of rows) sums.set(key, (sums.get(key) ?? 0) + amount);
  return sums;
}

/**
 * `theirs`: their lines of the day, and of the day before and the day after, because a refund can be written here a
 * minute before midnight and there a minute after it. `ours`: every entry with one of these references, and every entry
 * of the day.
 */
export function closeDay(day: PlainDate, theirs: readonly Movement[], ours: readonly Booked[]): ClosedDay {
  const today = theirs.filter((m) => utcDay(m.at) === day);
  const compared = (m: Movement) => m.kind !== "fee" && m.kind !== "to_our_bank";
  const booked = added(
    ours.flatMap((o) => {
      const what = THEIRS[o.kind];
      return what ? [{ key: keyOf(what, o.ref), amount: o.amount }] : [];
    }),
  );
  const listed = added(
    theirs.filter(compared).map((m) => ({ key: keyOf(m.kind, m.ref ?? m.id), amount: m.amount })),
  );

  const differences = new Map<string, Difference>();
  for (const m of today.filter(compared)) {
    const ref = m.ref ?? m.id;
    const key = keyOf(m.kind, ref);
    const mine = booked.get(key) ?? null;
    // What a dispute moved is booked from its own list, fee and all. Here it only has to be there.
    const same = m.kind === "dispute" ? mine !== null : mine === listed.get(key);
    if (!same) differences.set(key, { what: m.kind, ref, theirs: listed.get(key) ?? null, ours: mine });
  }
  for (const o of ours.filter((x) => x.on === day)) {
    const what = THEIRS[o.kind];
    if (!what) continue;
    const key = keyOf(what, o.ref);
    if (!listed.has(key))
      differences.set(key, { what, ref: o.ref, theirs: null, ours: booked.get(key) ?? 0 });
  }
  const sum = (rows: readonly Movement[], pick: (m: Movement) => number) =>
    rows.reduce((all, m) => all + pick(m), 0);
  return {
    lines: today.length,
    fees:
      sum(
        today.filter((m) => m.kind !== "dispute"),
        (m) => m.fee,
      ) -
      sum(
        today.filter((m) => m.kind === "fee"),
        (m) => m.amount,
      ),
    toOurBank:
      0 -
      sum(
        today.filter((m) => m.kind === "to_our_bank"),
        (m) => m.amount,
      ),
    differences: [...differences.values()],
  };
}
