import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";

// The people at Apple and Google who try an app before it goes out cannot read our emails, and they must not order from somebody who roasts by hand.
// So there is one made-up shop in a city that nobody else sees, and each of them has an address with a code that stays the same
// (docs/decisions/0041, docs/STORES.md). Every night it is as it was, with the orders of a new day.

/** The order with which an owner tries it out. One of the made-up shop is a test for our books, and an order like any other for its two sides. */
export const isOwnTest = (o: { readonly isTest: boolean; readonly isSample: boolean }): boolean =>
  o.isTest && !o.isSample;

export interface Reviewer {
  readonly email: string;
  readonly name: string;
}
export interface SampleShopNow {
  readonly id: string;
  readonly timeZone: string;
  /** The day whose orders stand in it. null: it was just made. */
  readonly day: PlainDate | null;
}
export interface SampleShops {
  get(): Promise<SampleShopNow | null>;
  /** The city and the shop, without a coffee so far. */
  make(at: Date): Promise<void>;
  /** An account and the key to the shop, also for somebody who has deleted the account a minute ago. Returns whose it is. */
  letIn(shopId: string, who: Reviewer, at: Date): Promise<string>;
  /** Coffees, hours, roast days and everything else are as they were, and the orders are those of this day. */
  newDay(shop: SampleShopNow, day: PlainDate, reviewers: readonly string[], at: Date): Promise<void>;
}

export interface SampleShopDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  /** Nobody: no code is set, so there is no such shop and no such address. */
  readonly reviewers: readonly Reviewer[];
}

export function makeSampleShop({ unit, clock, reviewers }: SampleShopDeps) {
  const reviewerAt = (email: string): Reviewer | undefined =>
    reviewers.find((r) => r.email === email.trim().toLowerCase());
  return {
    /** An address that belongs to nobody, with a code that stays the same. */
    isReviewer: (email: string): boolean => reviewerAt(email) !== undefined,

    /** Asked again and again. It works once after midnight in the city of this shop. */
    keep: async (): Promise<number> => {
      if (reviewers.length === 0) return 0;
      return unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        if (!(await tx.sampleShops.get())) await tx.sampleShops.make(now);
        const shop = await tx.sampleShops.get();
        if (!shop) throw new Error("The shop for trying could not be made");
        const today = localTime(now, shop.timeZone).day;
        if (shop.day === today) return 0;
        const users: string[] = [];
        for (const r of reviewers) users.push(await tx.sampleShops.letIn(shop.id, r, now));
        await tx.sampleShops.newDay(shop, today, users, now);
        return 1;
      });
    },

    /** They have just signed in. If they had deleted the account to see how that goes, the shop is theirs again. */
    signedIn: async (email: string): Promise<void> => {
      const r = reviewerAt(email);
      if (!r) return;
      await unit.run(SYSTEM, async (tx) => {
        const shop = await tx.sampleShops.get();
        if (shop) await tx.sampleShops.letIn(shop.id, r, clock.now());
      });
    },
  };
}
