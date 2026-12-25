import { carrierPaid } from "../../books/entries";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import type { PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { OUR_TIME_ZONE } from "../../shared/us";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import type { Us } from "./log";

// Boxes that the mail lost or crushed (Web 10.27; docs/PROBLEMS.md, part 6). The customer had a new bag or the money on the
// first day. One of us files the claim on the website of the mail, and here we note that it is sent, and what they paid.

export interface MailClaim {
  readonly id: string;
  readonly number: string;
  readonly orderId: string;
  readonly checkoutId: string;
  readonly worth: Cents;
  readonly from: PlainDate;
  readonly until: PlainDate;
  readonly sentAt: Date | null;
  readonly answer: "paid" | "refused" | null;
}

export interface OurBoxes {
  /** Locks it. */
  claim(id: string): Promise<MailClaim>;
  sent(id: string, o: { readonly by: string; readonly at: Date }): Promise<void>;
  answered(id: string, o: { readonly paid: Cents | null; readonly at: Date }): Promise<void>;
}

export function makeOurBoxes({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  return {
    /** "I sent the claim." */
    sent: (us: Us, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const c = await tx.ourBoxes.claim(id);
        if (c.sentAt) throw new Refused("changed_meanwhile");
        const today = localTime(now, OUR_TIME_ZONE).day;
        if (today < c.from) throw new Refused("too_late", { why: "too_early" });
        if (today > c.until) throw new Refused("too_late");
        await tx.ourBoxes.sent(id, { by: us.email, at: now });
        await tx.ourLog.write({
          by: us.email,
          what: "box_claimed",
          about: { kind: "box", id: c.number },
          after: { cents: c.worth },
          at: now,
        });
      }),

    /** What the mail said. Money of theirs goes to our own bank, so it is booked there. */
    answered: (us: Us, id: string, paidCents: number | null): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const c = await tx.ourBoxes.claim(id);
        if (!c.sentAt) throw new Refused("too_late", { why: "not_sent" });
        if (c.answer) throw new Refused("changed_meanwhile");
        const paid = paidCents === null ? null : cents(paidCents);
        await tx.ourBoxes.answered(id, { paid, at: now });
        if (paid) {
          await tx.books.write(carrierPaid(paid), {
            checkoutId: c.checkoutId,
            orderId: c.orderId,
            memo: id,
            at: now,
          });
        }
        await tx.ourLog.write({
          by: us.email,
          what: "box_answered",
          about: { kind: "box", id: c.number },
          after: { cents: paid ?? 0 },
          at: now,
        });
      }),
  };
}
