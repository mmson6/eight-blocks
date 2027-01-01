import { type BoxState, type OrderNow, orderNow } from "../../orders/order-now";
import { KEEP_AFTER_HOLD_DAYS } from "../../orders/transitions";
import { localTime } from "../../shared/local-time";
import { addDays, type PlainDate } from "../../shared/plain-date";
import type { OrderRecord } from "../tx";
import { isGivenUp } from "./boxes";
import type { OpenChoice } from "./choose";
import { boxArrives, latenessOf, planOf } from "./clock";

/** What other tables say about an order (`ordersNow` in packages/adapters reads it). */
export interface OpenMatters {
  readonly gotItAt: Date | null;
  readonly shippedAt: Date | null;
  readonly box: { readonly status: BoxState; readonly expectedOn: PlainDate | null } | null;
  /** The hour that had been promised before the one that the shop has named. */
  readonly wasPromised: Date | null;
  readonly choice: Pick<OpenChoice, "kind" | "withoutAnswer"> | null;
  readonly wantsBack: "ship" | "pick_up" | null;
  readonly newBags: number;
  readonly isAllStopped: boolean;
  readonly isStopOpen: boolean;
  readonly isUnsafe: boolean;
}

/** Nobody waits for any of it anymore: another bag comes instead, or the money. With the money back for all of it, it is refunded, and not only over. */
export const isReplaced = (o: OrderRecord, now: Date): boolean =>
  o.neverLeft === true || (o.neverCame === true && o.status === "fulfilled") || isGivenUp(o, now);

/** What is true about this order right now. */
export function nowOf(order: OrderRecord, also: OpenMatters, now: Date): OrderNow {
  const zone = order.shop.timeZone;
  const late = also.isAllStopped ? "on_time" : latenessOf(order, now);
  const plan = late === "on_time" ? null : planOf(order, now);
  const { shopAnswerHours, parcelLateDays } = order.shop.market;
  return orderNow({
    ...also,
    choice: also.choice && {
      ...also.choice,
      isPart: also.choice.kind === "cannot_make" && !order.isMissing,
    },
    status: order.status,
    get: order.fulfillment,
    today: localTime(now, zone).day,
    isOpen: order.status === "placed",
    waitsForAddress: order.waitsForAddress ?? false,
    roastOn: order.roastOn,
    late,
    chooseFrom: plan && new Date(plan.promisedAt.getTime() + shopAnswerHours * 3_600_000),
    newTime: order.newTime ? { was: also.wasPromised } : null,
    holdUntil: order.holdUntil,
    keptUntil: addDays(localTime(order.statusSince, zone).day, KEEP_AFTER_HOLD_DAYS),
    arrives: boxArrives(order, now),
    lateDays: parcelLateDays,
    neverCame: order.neverCame === true,
    instead: isReplaced(order, now) ? (order.newBagIsOff ? "money" : "new_bag") : null,
  });
}
