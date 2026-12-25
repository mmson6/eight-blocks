import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { atLocal, localTime } from "../../shared/local-time";
import type { Cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { OUR_TIME_ZONE } from "../../shared/us";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import type { Us } from "./log";

// The discount on a first order at a roaster, which we pay (Web 10.14). A row that has counted stays as it was: when a bag is
// replaced, the discount of its day counts again. Another amount is another row that begins where the one before ends.

export interface DiscountTerms {
  readonly amount: Cents;
  /** Not on a shop's own customers, because we earn nothing there. */
  readonly onlyOurCustomers: boolean;
  /** Never more than our commission on that order. */
  readonly atMostOurFee: boolean;
}
export interface DiscountVersion extends DiscountTerms {
  readonly id: string;
  readonly startsAt: Date;
  /** null: until we say so. */
  readonly endsAt: Date | null;
}

export interface OurDiscounts {
  /** What counts now, and what will. The next one first. */
  running(now: Date): Promise<readonly DiscountVersion[]>;
  add(
    o: DiscountTerms & { readonly startsAt: Date; readonly endsAt: Date | null; readonly by: string },
  ): Promise<void>;
  end(id: string, at: Date | null): Promise<void>;
  /** It has never counted. */
  remove(id: string): Promise<void>;
}

export interface OurDiscountDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

/** More than $20.00 would be a mistake in typing. */
const MOST = 2000;

const same = (a: DiscountTerms, b: DiscountTerms): boolean =>
  a.amount === b.amount && a.onlyOurCustomers === b.onlyOurCustomers && a.atMostOurFee === b.atMostOurFee;
const lastDay = (v: DiscountVersion): PlainDate | null =>
  v.endsAt && addDays(localTime(v.endsAt, OUR_TIME_ZONE).day, -1);

export function makeOurDiscount({ unit, clock }: OurDiscountDeps) {
  const log = (tx: Tx, us: Us, before: object | null, after: object) =>
    tx.ourLog.write({
      by: us.email,
      what: "discount",
      about: { kind: "discount", id: "first_order" },
      before: before && { ...before },
      after: { ...after },
      at: clock.now(),
    });

  return {
    /** It is on from this day, at this amount. `from` null: from now on. `until` is the last day. */
    set: (
      us: Us,
      o: DiscountTerms & { readonly from: PlainDate | null; readonly until: PlainDate | null },
    ): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const today = localTime(now, OUR_TIME_ZONE).day;
        if (!Number.isInteger(o.amount) || o.amount < 1 || o.amount > MOST) {
          throw new Refused("invalid_request", { field: "amount" });
        }
        const from = o.from === null || o.from <= today ? today : o.from;
        if (o.until !== null && o.until < from) throw new Refused("invalid_request", { field: "until" });
        const startsAt = from === today ? now : atLocal(from, 0, OUR_TIME_ZONE);
        const endsAt = o.until && atLocal(addDays(o.until, 1), 0, OUR_TIME_ZONE);

        const versions = await tx.ourDiscounts.running(now);
        const current = versions.find((v) => v.startsAt <= now) ?? null;
        // What we had planned counts no more, whatever comes now.
        for (const v of versions) if (v.startsAt > now) await tx.ourDiscounts.remove(v.id);
        const terms = {
          amount: o.amount,
          onlyOurCustomers: o.onlyOurCustomers,
          atMostOurFee: o.atMostOurFee,
        };
        if (current && same(current, terms) && from === today) {
          await tx.ourDiscounts.end(current.id, endsAt);
        } else {
          if (current && (current.endsAt === null || current.endsAt > startsAt)) {
            await tx.ourDiscounts.end(current.id, startsAt);
          }
          await tx.ourDiscounts.add({ ...terms, startsAt, endsAt, by: us.email });
        }
        await log(tx, us, current && { amountCents: current.amount, until: lastDay(current) }, {
          amountCents: o.amount,
          from,
          until: o.until,
          active: true,
        });
      }),

    /** Nobody gets it from now on, and nothing is planned. A checkout that is open keeps what stood there. */
    stop: (us: Us): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const versions = await tx.ourDiscounts.running(now);
        if (versions.length === 0) throw new Refused("changed_meanwhile");
        for (const v of versions) {
          if (v.startsAt > now) await tx.ourDiscounts.remove(v.id);
          else await tx.ourDiscounts.end(v.id, now);
        }
        await log(tx, us, null, { active: false });
      }),
  };
}
