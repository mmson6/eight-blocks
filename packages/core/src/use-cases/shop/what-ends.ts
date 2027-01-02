import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { SYSTEM } from "../../shared/who";
import { allOf, oneByOne } from "../one-by-one";
import { happened } from "../orders/changed";
import type { Tx } from "../tx";

// What ends by itself, without a tap of anybody. The shop finds it in "What happened" (roasters, rule 62). Otherwise somebody looks for the ready
// bags on the page, or wonders why the new barista never came in.

/** One coffee of a shop with ready bags that are too old. */
export interface OldBags {
  readonly shopId: string;
  readonly coffeeId: string;
  readonly coffee: string;
  readonly sizes: readonly string[];
  /** So many days they may stand on a page there. */
  readonly days: number;
}
export interface EndedInvite {
  readonly id: string;
  readonly shopId: string;
  readonly email: string;
}

/** Every night. */
export const makeWhatEnded =
  ({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) =>
  async (): Promise<void> => {
    const now = clock.now();
    const bags = async () =>
      oneByOne(await unit.look(SYSTEM, (tx) => tx.catalog.tooOld(now)), (x) =>
        unit.run(SYSTEM, async (tx) => {
          for (const size of x.sizes) await tx.catalog.setReady(size, null);
          await happened(tx, x.shopId, "ready_bags_over", {
            coffee: x.coffee,
            n: String(x.days),
            page: `/coffees/${x.coffeeId}`,
          });
          return 1;
        }),
      );
    const invites = async () =>
      oneByOne(await unit.look(SYSTEM, (tx) => tx.team.endedInvites(now)), (i) =>
        unit.run(SYSTEM, async (tx) => {
          if (!(await tx.once(`invite_over:${i.id}`))) return 0;
          await happened(tx, i.shopId, "invite_over", { name: i.email, page: "/team" });
          return 1;
        }),
      );
    await allOf(bags, invites);
  };
