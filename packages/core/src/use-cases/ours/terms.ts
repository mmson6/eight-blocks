import type { UnitOfWork } from "../../ports/unit-of-work";
import { NOTICE_DAYS } from "../../pricing/fee-change";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { OUR_TIME_ZONE } from "../../shared/us";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import type { Us } from "./log";

// "We write to everybody with an account 30 days before, and say what is different" (Web 11.9). The texts of the policies are in
// the code. This is the letter, and the day from which the new ones count.

export interface OurTerms {
  /** One that was announced and has not begun. */
  coming(
    on: PlainDate,
  ): Promise<{ readonly startsOn: PlainDate; readonly changes: readonly string[] } | null>;
  /** The first day of the last change that has begun. */
  lastBegun(on: PlainDate): Promise<PlainDate | null>;
  add(o: {
    readonly startsOn: PlainDate;
    readonly changes: readonly string[];
    readonly by: string;
    readonly at: Date;
  }): Promise<void>;
  remove(startsOn: PlainDate): Promise<void>;
  /** One email for everybody with an account. Returns how many. */
  tellEverybody(email: "terms_change" | "terms_stay", startsOn: PlainDate, at: Date): Promise<number>;
}

export function makeOurTerms({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  const today = () => localTime(clock.now(), OUR_TIME_ZONE).day;
  const log = (tx: Tx, us: Us, startsOn: PlainDate, after: object, because: string | null = null) =>
    tx.ourLog.write({
      by: us.email,
      what: "terms_change",
      about: { kind: "terms", id: startsOn },
      after: { ...after },
      because,
      at: clock.now(),
    });

  return {
    /** The letters leave today, so the first day is 30 days away at the earliest. */
    announce: (
      us: Us,
      o: { readonly startsOn: PlainDate; readonly changes: readonly string[] },
    ): Promise<{ readonly told: number }> =>
      unit.run(SYSTEM, async (tx) => {
        const at = clock.now();
        const changes = o.changes.map((c) => c.trim()).filter(Boolean);
        if (changes.length === 0 || changes.length > 12) {
          throw new Refused("invalid_request", { field: "changes" });
        }
        const firstDay = addDays(today(), NOTICE_DAYS);
        if (o.startsOn < firstDay) {
          throw new Refused("invalid_request", { field: "startsOn", why: "notice", firstDay });
        }
        // Two letters about two sets of terms, and nobody knows which one counts.
        if (await tx.ourTerms.coming(today()))
          throw new Refused("changed_meanwhile", { why: "one_is_coming" });
        await tx.ourTerms.add({ startsOn: o.startsOn, changes, by: us.email, at });
        const told = await tx.ourTerms.tellEverybody("terms_change", o.startsOn, at);
        await log(tx, us, o.startsOn, { startsOn: o.startsOn, told });
        return { told };
      }),

    /** Everything stays as it is after all, and everybody who had our letter hears that, too. */
    takeBack: (us: Us, because: string): Promise<{ readonly told: number }> =>
      unit.run(SYSTEM, async (tx) => {
        if (because.trim().length < 3) throw new Refused("invalid_request", { field: "because" });
        const coming = await tx.ourTerms.coming(today());
        if (!coming) throw new Refused("changed_meanwhile");
        const told = await tx.ourTerms.tellEverybody("terms_stay", coming.startsOn, clock.now());
        await tx.ourTerms.remove(coming.startsOn);
        await log(tx, us, coming.startsOn, { takenBack: true, told }, because.trim());
        return { told };
      }),
  };
}
