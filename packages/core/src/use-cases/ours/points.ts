import { POINTS_FOR_A_DOLLAR, type PointsPolicy, takesPointsAway } from "../../points/points";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { NOTICE_DAYS } from "../../shared/limits";
import { atLocal, localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { NotFound, Refused } from "../../shared/refused";
import { OUR_TIME_ZONE } from "../../shared/us";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import { mayBegin } from "./first-day";
import type { Us } from "./log";
import type { Announced } from "./terms";

// The rules for points (Web 10.14), and points by hand for one customer (Web 10.20). A rule that has counted stays as it was.
// What takes something away from people who have points begins thirty days after our letter (docs/FLOWS.md, part 7).

export interface PointsVersion extends PointsPolicy {
  readonly id: string;
  readonly startsAt: Date;
}

export interface OurPoints {
  /** What counts now, and what will. The one that counts now first. */
  versions(now: Date): Promise<readonly PointsVersion[]>;
  add(o: PointsPolicy & { readonly startsAt: Date; readonly by: string; readonly at: Date }): Promise<string>;
  /** It has never counted. */
  remove(id: string): Promise<void>;
  /** One email for everybody who has some. Returns how many. */
  tellWhoHasSome(email: "points_change" | "points_stay", what: Announced, at: Date): Promise<number>;
}

const MOST_MONTHS = 60;
const LEAST_MONTHS = 6;
const MOST_FOR_A_FRIEND = 1000;
const same = (a: PointsPolicy, b: PointsPolicy): boolean =>
  a.perDollar === b.perDollar &&
  a.forADollar === b.forADollar &&
  a.months === b.months &&
  a.alsoWithoutFee === b.alsoWithoutFee &&
  a.alsoWithDiscount === b.alsoWithDiscount &&
  a.forAFriend === b.forAFriend;
const terms = ({
  perDollar,
  forADollar,
  months,
  alsoWithoutFee,
  alsoWithDiscount,
  forAFriend,
}: PointsPolicy) => ({
  perDollar,
  forADollar,
  months,
  alsoWithoutFee,
  alsoWithDiscount,
  forAFriend,
});

export function makeOurPoints({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  return {
    /** `from` null: as soon as it may be. That is now, or 30 days from now when somebody loses by it. */
    setRules: (
      us: Us,
      o: PointsPolicy & { readonly from: PlainDate | null },
    ): Promise<{ readonly startsOn: PlainDate; readonly told: number }> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const today = localTime(now, OUR_TIME_ZONE).day;
        const next = terms(o);
        if (!(POINTS_FOR_A_DOLLAR as readonly number[]).includes(next.forADollar)) {
          throw new Refused("invalid_request", { field: "forADollar" });
        }
        if (!Number.isInteger(next.perDollar) || next.perDollar < 0 || next.perDollar > 10) {
          throw new Refused("invalid_request", { field: "perDollar" });
        }
        if (!Number.isInteger(next.months) || next.months < LEAST_MONTHS || next.months > MOST_MONTHS) {
          throw new Refused("invalid_request", { field: "months" });
        }
        if (
          !Number.isInteger(next.forAFriend) ||
          next.forAFriend < 0 ||
          next.forAFriend > MOST_FOR_A_FRIEND
        ) {
          throw new Refused("invalid_request", { field: "forAFriend" });
        }
        const [current, ...coming] = await tx.ourPoints.versions(now);
        if (!current) throw new NotFound("points_policy");
        // Two letters about two sets of rules, and nobody knows which one counts.
        if (coming.length > 0) throw new Refused("changed_meanwhile", { why: "one_is_coming" });
        if (same(current, next)) throw new Refused("invalid_request", { why: "nothing_changes" });
        const worse = takesPointsAway(current, next);
        const firstDay = worse ? addDays(today, NOTICE_DAYS) : today;
        const startsOn = o.from ?? firstDay;
        mayBegin(startsOn, { field: "from", firstDay, today });
        const startsAt = startsOn === today ? now : atLocal(startsOn, 0, OUR_TIME_ZONE);
        const id = await tx.ourPoints.add({ ...next, startsAt, by: us.email, at: now });
        const told = worse ? await tx.ourPoints.tellWhoHasSome("points_change", { id, startsOn }, now) : 0;
        await tx.ourLog.write({
          by: us.email,
          what: "points_rules",
          about: { kind: "discount", id: "points" },
          before: terms(current),
          after: { ...next, startsOn, told },
          at: now,
        });
        return { startsOn, told };
      }),

    /** What was announced does not come. Everybody who had our letter hears that, too. */
    takeBackRules: (us: Us, because: string): Promise<{ readonly told: number }> =>
      unit.run(SYSTEM, async (tx) => {
        if (because.trim().length < 3) throw new Refused("invalid_request", { field: "because" });
        const now = clock.now();
        const [current, next] = await tx.ourPoints.versions(now);
        if (!current || !next) throw new Refused("changed_meanwhile");
        const startsOn = localTime(next.startsAt, OUR_TIME_ZONE).day;
        const told = takesPointsAway(current, next)
          ? await tx.ourPoints.tellWhoHasSome("points_stay", { id: next.id, startsOn }, now)
          : 0;
        await tx.ourPoints.remove(next.id);
        await tx.ourLog.write({
          by: us.email,
          what: "points_rules",
          about: { kind: "discount", id: "points" },
          after: { takenBack: true, startsOn, told },
          because: because.trim(),
          at: now,
        });
        return { told };
      }),

    /** Points by hand, for one customer. More than there are cannot be taken. */
    give: (us: Us, id: string, points: number, because: string): Promise<{ readonly now: number }> =>
      unit.run(SYSTEM, async (tx) => {
        const person = await tx.ourCustomers.person(id);
        if (!person) throw new NotFound("customer");
        const { userId } = person;
        if (!userId) throw new Refused("too_late", { why: "guest" });
        await tx.points.lock(userId);
        const have = await tx.points.free(userId);
        if (have + points < 0) throw new Refused("invalid_request", { field: "points", have });
        const at = clock.now();
        await tx.points.add({ userId, points, because: "adjust", at });
        await tx.ourLog.write({
          by: us.email,
          what: "points",
          about: { kind: "customer", id },
          after: { points },
          because,
          at,
        });
        return { now: have + points };
      }),
  };
}
