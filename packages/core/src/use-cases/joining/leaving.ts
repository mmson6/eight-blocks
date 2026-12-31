import { lastPayoutDay } from "../../books/payout-day";
import type { UnitOfWork } from "../../ports/unit-of-work";
import { NOTICE_DAYS } from "../../pricing/fee-change";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { oneByOne } from "../one-by-one";
import type { Member } from "../orders/shop";
import { endRegularsAt } from "../regular/turns";
import { asPerson } from "../shop/coffees";
import type { Tx } from "../tx";
import { closeBusinesses } from "../wholesale/leaving";
import { hasLeft } from "./notice";

// "Stop selling here" (Web 9.6): 30 days' notice, no fee. Orders end on the day it says, paid ones are finished, and the
// last money comes two weeks later than usual (docs/FLOWS.md, "When a shop leaves").

export interface NoticeRecord {
  readonly shopId: string;
  readonly timeZone: string;
  readonly givenAt: Date;
  readonly lastOrderOn: PlainDate;
  readonly removePage: boolean;
  /** We ended it, and why. Then only we take it back. */
  readonly fromUs: string | null;
}

export interface Notices {
  /** The one that counts. Null: they stay. */
  open(shopId: string): Promise<NoticeRecord | null>;
  /** The same day for whoever has promised something for later, such as a regular order. Null: they stay. */
  lastOrderOn(shopId: string): Promise<PlainDate | null>;
  give(o: {
    readonly shopId: string;
    readonly by: string;
    readonly lastOrderOn: PlainDate;
    readonly removePage: boolean;
    readonly sendFiles: boolean;
    readonly feedback: string | null;
    readonly at: Date;
  }): Promise<void>;
  takeBack(shopId: string, at: Date): Promise<void>;
  /** Shops whose last day is over. */
  over(): Promise<(NoticeRecord & { readonly openOrders: number; readonly status: string })[]>;
  /** No new orders from now on. The page still shows who they are. */
  close(shopId: string): Promise<void>;
  /** Everything is paid and done: the page goes back to public facts, or away. Returns the files that go with it. */
  leave(o: NoticeRecord, at: Date): Promise<readonly string[]>;
  /** The last payout went out, or nothing was owed. */
  allPaid(shopId: string): Promise<boolean>;
}

/** The dates that stand on the page before anybody presses. */
export const leavingDates = (
  today: PlainDate,
  lastOrderOut: PlainDate | null,
  reportDays: number,
  /** Named already. We can name an earlier one than they can (docs/FLOWS.md, part 7). */
  named: PlainDate | null = null,
) => {
  const lastOrderOn = named ?? addDays(today, NOTICE_DAYS);
  const out = lastOrderOut && lastOrderOut > lastOrderOn ? lastOrderOut : addDays(lastOrderOn, 5);
  return { lastOrderOn, lastOut: out, lastPayout: lastPayoutDay(out, reportDays) };
};

interface Deps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
}

export const makeGiveNotice =
  ({ unit, clock }: Deps) =>
  (
    m: Member,
    o: { readonly removePage: boolean; readonly sendFiles: boolean; readonly feedback: string | null },
  ): Promise<{ readonly lastOrderOn: PlainDate }> =>
    unit.run(asPerson(m), async (tx) => {
      const at = clock.now();
      if (await tx.notices.open(m.shopId)) throw new Refused("too_late", { why: "given" });
      // Nothing of it is public yet, so nobody has to be told. They delete it on the page where they look through it.
      const typed = await tx.prepared.get(m.shopId);
      if (typed && !typed.finishedAt) throw new Refused("too_late", { why: "not_public_yet" });
      const s = await tx.setups.get(m.shopId);
      const lastOrderOn = addDays(localTime(at, s.timeZone).day, NOTICE_DAYS);
      await tx.notices.give({ shopId: m.shopId, by: m.userId, lastOrderOn, at, ...o });
      await tx.outbox.add({ kind: "email", email: "notice_given", about: { roasteryId: m.shopId } });
      return { lastOrderOn };
    });

export const makeTakeNoticeBack =
  ({ unit, clock }: Deps) =>
  (m: Member): Promise<void> =>
    unit.run(asPerson(m), async (tx) => {
      const notice = await tx.notices.open(m.shopId);
      if (!notice) return;
      if (notice.fromUs !== null) throw new Refused("not_yours", { why: "from_us" });
      if (hasLeft(notice, clock.now())) throw new Refused("too_late");
      await tx.notices.takeBack(m.shopId, clock.now());
    });

/** Every night: the last day is over, or the last payout went out. */
export const makeFinishLeaving =
  ({ unit, clock }: Deps) =>
  async (): Promise<number> => {
    const at = clock.now();
    const over = await unit.run(SYSTEM, (tx) => tx.notices.over());
    return oneByOne(
      over.filter((n) => hasLeft(n, at)),
      (n) =>
        unit.run(SYSTEM, async (tx) => {
          await tx.notices.close(n.shopId);
          await endRegularsAt(tx, n.shopId, at);
          await closeBusinesses(tx, n.shopId, at);
          if (n.openOrders > 0 || !(await tx.notices.allPaid(n.shopId))) return 0;
          const files = await tx.notices.leave(n, at);
          if (files.length > 0) {
            await tx.outbox.add({ kind: "remove_files", about: { keys: files.join(" ") } });
          }
          await tx.outbox.add({ kind: "email", email: "goodbye", about: { roasteryId: n.shopId } });
          return 1;
        }),
    );
  };
