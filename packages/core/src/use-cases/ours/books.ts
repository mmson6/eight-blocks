import type { Difference } from "../../books/close-day";
import { entry } from "../../books/entries";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import type { Us } from "./log";

// A day on which our books and the list of the payment company differ (Web 10.15). The payouts stopped by themselves. One of
// us finds out why, writes it down, and then the money goes on.

export interface OpenDay {
  readonly day: PlainDate;
  readonly differences: readonly Difference[];
}

/** What they have more than we do, or less: this much is missing in our books. */
export const missingInBooks = (differences: readonly Difference[]): number =>
  differences.reduce((sum, d) => sum + (d.theirs ?? 0) - (d.ours ?? 0), 0);

export function makeOurBooks({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  return {
    /**
     * `book`: the difference goes into our books, as our own cost or gain, so both sides are the same again. Without it
     * something else has put it right, for example a refund that reached their list a day later.
     */
    settle: (
      us: Us,
      day: PlainDate,
      o: { readonly note: string; readonly book: boolean },
    ): Promise<{ readonly payoutsGoOn: boolean }> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const note = o.note.trim();
        if (note.length < 3) throw new Refused("invalid_request", { field: "note" });
        const open = await tx.closing.openDays();
        const found = open.find((d) => d.day === day);
        if (!found) throw new Refused("changed_meanwhile");
        const missing = missingInBooks(found.differences);
        if (o.book && missing !== 0) {
          await tx.books.write(entry("correction", { stripe_clearing: missing, refund_expense: -missing }), {
            ref: `day:${day}`,
            at,
          });
        }
        await tx.closing.settle(day, { by: us.email, note, at });
        await tx.ourLog.write({
          by: us.email,
          what: "books_settled",
          about: { kind: "books", id: day },
          after: { cents: missing, booked: o.book && missing !== 0 },
          because: note,
          at,
        });
        // Only what the books had stopped goes on by itself. What one of us has stopped waits for one of us.
        const payoutsGoOn = open.length === 1 && (await tx.switches.stoppedBy("send_payouts")) === THE_BOOKS;
        if (payoutsGoOn) await tx.switches.set("send_payouts", { on: true, by: us.email, at });
        return { payoutsGoOn };
      }),
  };
}

/** Who has turned the payouts off, when nobody did. */
export const THE_BOOKS = "the books";
