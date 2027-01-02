import { type Booked, type ClosedDay, closeDay } from "../../books/close-day";
import { stripeFee, wentToOurBank } from "../../books/entries";
import type { PaymentGateway } from "../../ports/payment-gateway";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { cents } from "../../shared/money";
import { addDays, type PlainDate, plainDate } from "../../shared/plain-date";
import { SYSTEM } from "../../shared/who";
import { type OpenDay, THE_BOOKS } from "../ours/books";
import type { Tx } from "../tx";

// Our books against the list of the payment company, every night (docs/JOBS_AND_MESSAGES.md, part 2). A difference stops
// the payouts by itself, and one of us finds out why before anymore money leaves.

export interface Closing {
  /** The first day that was not compared yet. Null: there was no money so far. */
  nextDay(): Promise<PlainDate | null>;
  /** Entries about one of these, and every entry of this day. Not what still waits to be sent. */
  booked(day: PlainDate, refs: readonly string[]): Promise<Booked[]>;
  /** False: another server was faster. */
  close(day: PlainDate, result: ClosedDay, at: Date): Promise<boolean>;
  /** Days with a difference that nobody has explained yet. Locks them. */
  openDays(): Promise<readonly OpenDay[]>;
  settle(day: PlainDate, o: { readonly by: string; readonly note: string; readonly at: Date }): Promise<void>;
}

/** After a long silence it catches up, some days at a time. */
const MOST_DAYS = 31;

const midnight = (day: PlainDate): Date => new Date(`${day}T00:00:00Z`);

export const makeCloseDays =
  ({
    unit,
    clock,
    payments,
  }: {
    readonly unit: UnitOfWork<Tx>;
    readonly clock: Clock;
    readonly payments: Pick<PaymentGateway, "movements">;
  }) =>
  async (): Promise<number> => {
    const today = plainDate(clock.now().toISOString().slice(0, 10));
    let closed = 0;
    while (closed < MOST_DAYS) {
      const day = await unit.run(SYSTEM, (tx) => tx.closing.nextDay());
      if (day === null || day >= today) break;
      const theirs = await payments.movements(midnight(addDays(day, -1)), midnight(addDays(day, 2)));
      await unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const refs = [...new Set(theirs.flatMap((m) => m.ref ?? []))];
        const result = closeDay(day, theirs, await tx.closing.booked(day, refs));
        if (!(await tx.closing.close(day, result, at))) return;
        const about = { ref: `day:${day}`, at };
        if (result.fees !== 0) await tx.books.write(stripeFee(cents(result.fees)), about);
        if (result.toOurBank !== 0) await tx.books.write(wentToOurBank(cents(result.toOurBank)), about);
        if (result.differences.length === 0) return;
        // What one of us has stopped already stays with them, and does not go on when the day is explained.
        if (await tx.switches.isOn("send_payouts"))
          await tx.switches.set("send_payouts", { on: false, by: THE_BOOKS, at });
        await tx.outbox.add({ kind: "alarm", about: { what: "books_differ", day } });
      });
      closed += 1;
    }
    return closed;
  };
