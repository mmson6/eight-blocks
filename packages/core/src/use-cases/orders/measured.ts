import { labelCorrected } from "../../books/entries";
import type { BoxMeasured } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { cents } from "../../shared/money";
import { SYSTEM } from "../../shared/who";
import type { Tx } from "../tx";
import { aboutLabel } from "./label-back";

// The mail weighs and measures boxes on its way. If one is heavier or bigger than its label says, the label costs more after all
// (docs/ARCHITECTURE.md, "What a box costs"). We carry the difference, and a shop to which it happens often hears how to stop it.

const DAY = 86_400_000;
/** So many within so many days are no accident **(proposed)**. Then the shop hears of it, once in a month. */
export const OFTEN_WRONG = { boxes: 3, days: 30 } as const;

export const makeBoxMeasured =
  ({ unit, clock }: { readonly unit: UnitOfWork<Tx>; readonly clock: Clock }) =>
  (news: BoxMeasured): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const box = await tx.boxes.byRef(news.ref);
      if (!box) return;
      const now = clock.now();
      const order = await tx.orders.get({ id: box.orderId });
      // After a complaint the mail gives something back, and its bill of the first time gets another sum.
      const before = await tx.boxes.corrected(box.id, order.shop.id, news, now);
      const more = cents(news.more - before);
      if (more === 0) return;
      await tx.books.write(labelCorrected(more), aboutLabel(order, box.id, now));
      if (more < 0) return;
      const since = new Date(now.getTime() - OFTEN_WRONG.days * DAY);
      if ((await tx.boxes.correctedSince(order.shop.id, since)) < OFTEN_WRONG.boxes) return;
      const month = localTime(now, order.shop.timeZone).day.slice(0, 7);
      if (!(await tx.once(`boxes_measured:${order.shop.id}:${month}`))) return;
      const about = { shopId: order.shop.id, at: now.toISOString() };
      await tx.outbox.add({ kind: "email", email: "boxes_measured", about });
    });
