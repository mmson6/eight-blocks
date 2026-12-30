import { choiceOptions } from "../../orders/choices";
import { orWithout } from "../../ports/helper-silent";
import type { Secrets } from "../../ports/secrets";
import type { ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import type { Clock } from "../../shared/clock";
import { Refused } from "../../shared/refused";
import { SYSTEM, type Who } from "../../shared/who";
import { isOwnTest } from "../sample/shop";
import type { Tx } from "../tx";
import type { OrderDeps } from "./customer";

// Small things around an order: a friend picks it up, one question a week later, looking for an order by email.

const MOST_FRIENDS = 5;

/** Web 3.6: "Send to a friend". They get the code, the place and the hours, and nothing about the money. */
export const makeSendToFriend =
  ({ unit, clock }: OrderDeps) =>
  (who: Who, number: string, email: string): Promise<void> =>
    unit.run(who, async (tx) => {
      const order = await tx.orders.get({ number });
      const waits = ["placed", "scheduled", "roasted", "ready", "expired"].includes(order.status);
      if (order.fulfillment !== "pickup" || !waits) throw new Refused("too_late", { status: order.status });
      const to = email.trim().toLowerCase();
      for (let n = 1; n <= MOST_FRIENDS; n++) {
        if (await tx.once(`friend:${order.id}:${n}`)) {
          await tx.outbox.add({
            kind: "email",
            email: "friend_picks_up",
            about: { orderId: order.id, to, at: clock.now().toISOString() },
          });
          return;
        }
      }
      throw new Refused("too_often");
    });

export type NotAgainBecause = "too_sour" | "too_bitter" | "too_dark" | "too_light" | "tasted_old";

export interface TasteAnswer {
  readonly itemId: string;
  readonly again: boolean;
  readonly because: NotAgainBecause | null;
  /** Only for themselves. Null: nothing was typed, and what they wrote before stays. Empty: it goes. */
  readonly note: string | null;
}

/**
 * "Would you buy it again?" (Web 3.14, 3.38, 12.8). They can change their mind: the newest answer counts, for every bag they had of
 * this coffee.
 */
export const makeBuyItAgain =
  ({ unit, clock }: OrderDeps) =>
  (who: Who, number: string, answer: TasteAnswer): Promise<void> =>
    unit.run(who, async (tx) => {
      const order = await tx.orders.get({ number });
      const item = order.items.find((i) => i.id === answer.itemId);
      if (!item) throw new Refused("invalid_request", { field: "item" });
      if (isOwnTest(order) || order.status !== "fulfilled")
        throw new Refused("too_late", { status: order.status });
      // Somebody else drank it.
      if (order.gift) throw new Refused("not_yours", { why: "gift" });
      await tx.orders.tasteAnswer({
        order,
        item,
        again: answer.again,
        because: answer.again ? null : answer.because,
        note: answer.note?.trim() ?? null,
        at: clock.now(),
      });
    });

const ROUNDS_AN_HOUR = 5;

/** A guest looks for an order (Web 3.17). The page says the same whether there is one or not. */
export const makeFindOrders =
  ({
    unit,
    clock,
    secrets,
  }: {
    readonly unit: UnitOfWork<Tx>;
    readonly clock: Clock;
    readonly secrets: Secrets;
  }) =>
  (typed: string): Promise<void> =>
    unit.run(SYSTEM, async (tx) => {
      const email = typed.trim().toLowerCase();
      const hour = Math.floor(clock.now().getTime() / 3_600_000);
      for (let n = 1; n <= ROUNDS_AN_HOUR; n++) {
        const round = `${secrets.fingerprint(email).slice(0, 24)}:${hour}:${n}`;
        if (!(await tx.once(`find:${round}`))) continue;
        if (await tx.guests.hasOrders(email)) {
          await tx.outbox.add({ kind: "email", email: "find_order", about: { to: email, round } });
        }
        return;
      }
    });

/**
 * "The address was right" (Web 3.20). If the mail itself knows the address, it was their mistake: we send the box again
 * for free, or the money goes back. When the check is silent we believe the customer.
 */
export function makeAddressWasRight({
  unit,
  labels,
}: Pick<OrderDeps, "unit"> & { readonly labels: Pick<ShippingLabels, "checkAddress"> }) {
  return async (who: Who, number: string): Promise<boolean> => {
    const order = await unit.run(who, (tx) => tx.orders.get({ number }));
    if (!order.shipTo) throw new Refused("too_late");
    const address = order.shipTo;
    const check = await orWithout(() => labels.checkAddress(address), { says: "nothing" } as const);
    const right = check.says === "fine" || check.says === "nothing";
    if (!right) return false;
    await unit.run(who, async (tx) => {
      const again = await tx.orders.get({ number });
      const open = await tx.choices.openOf(again.id);
      if (open?.kind !== "returned") throw new Refused("too_late");
      await tx.choices.change(open.id, {
        options: choiceOptions("returned", true),
        offers: { ...open.offers, fault: "carrier" },
      });
    });
    return true;
  };
}
