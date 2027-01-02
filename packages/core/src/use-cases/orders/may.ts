import {
  ActionNotAllowed,
  type Actor,
  allowedActions,
  applyAction,
  type OrderAction,
  type OrderState,
  type OrderStatus,
} from "../../orders/transitions";
import { Refused } from "../../shared/refused";

/**
 * The status after the action. If it is not possible anymore, the answer carries what is possible now, so the page can
 * change its buttons and say why (`too_late` in contracts/errors.ts).
 */
export function may(order: OrderState, action: OrderAction, actor: Actor, now: Date): OrderStatus {
  try {
    return applyAction(order, action, actor, now);
  } catch (error) {
    if (!(error instanceof ActionNotAllowed)) throw error;
    throw new Refused(
      "too_late",
      { action, status: order.status, allowedActions: allowedActions(order, actor, now) },
      { cause: error },
    );
  }
}
