import { pointsCounted } from "../../books/entries";
import { UNDO_MINUTES } from "../../orders/transitions";
import { POINTS_WARN_DAYS, pointsEndOn, worthOf } from "../../points/points";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { cents } from "../../shared/money";
import { SYSTEM } from "../../shared/who";
import { allOf, oneByOne } from "../one-by-one";
import type { Tx } from "../tx";
import { pointsThatArrive } from "./book";
import { invitesArrive } from "./invites";

// What happens to points without anybody pressing a button (docs/JOBS_AND_MESSAGES.md, part 2).

const DAY = 86_400_000;

export function makePointsJobs({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) {
  return {
    /**
     * Ten minutes after "Hand over", when nobody can undo it any more, and after "Delivered": the points of the order, and those
     * for a friend who has the first coffee.
     */
    async arrive(): Promise<number> {
      const now = clock.now();
      const before = new Date(now.getTime() - UNDO_MINUTES * 60_000);
      const orders = await unit.run(SYSTEM, (tx) => tx.points.toCome(before));
      const ofOrders = () =>
        oneByOne(orders, (o) =>
          unit.run(SYSTEM, async (tx) => {
            await tx.points.lock(o.userId);
            // Two workers at the same moment: the second one finds it done.
            if (await tx.points.haveArrived(o.orderId)) return 0;
            const points = pointsThatArrive(o);
            if (points > 0) {
              await tx.points.add({ ...o, points, because: "earn", at: now });
            }
            await tx.points.arrived(o.orderId, now);
            return 1;
          }),
        );
      return allOf(ofOrders, () => invitesArrive(unit, now, before));
    },

    /** Once a day: points of somebody who has not ordered for a year end, and thirty days before that we write. */
    async end(): Promise<number> {
      const now = clock.now();
      const policy = await unit.run(SYSTEM, (tx) => tx.points.policy(now));
      // Nobody can be nearer to the end than this. The exact day comes from the rule.
      const maybe = new Date(now.getTime() - (policy.months * 28 - POINTS_WARN_DAYS) * DAY);
      const people = await unit.run(SYSTEM, (tx) => tx.points.sleeping(maybe));
      return oneByOne(people, async ({ userId, last }) => {
        const end = pointsEndOn(last, policy);
        if (end.getTime() - now.getTime() > POINTS_WARN_DAYS * DAY) return 0;
        return unit.run(SYSTEM, async (tx) => {
          await tx.points.lock(userId);
          const points = await tx.points.free(userId);
          if (points <= 0) return 0;
          const day = end.toISOString().slice(0, 10);
          if (await tx.once(`points_end:${userId}:${day}`)) {
            await tx.outbox.add({
              kind: "email",
              email: "points_end",
              about: { userId, until: end.toISOString() },
            });
          } else if (end <= now) {
            await tx.points.add({ userId, points: -points, because: "expire", at: now });
          } else return 0;
          return 1;
        });
      });
    },

    /** Every night: what all points are worth stands in our books, because we owe it. */
    count: (): Promise<number> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const worth = worthOf(await tx.points.everybodys(), await tx.points.policy(now));
        // A debt is a credit, and stands there below zero.
        const more = cents(worth + (await tx.books.balance("points_liability")));
        if (more !== 0) await tx.books.write(pointsCounted(more), { at: now });
        return more;
      }),
  };
}
