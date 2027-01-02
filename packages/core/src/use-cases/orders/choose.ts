import type { CHOICES, ChoiceOption } from "../../orders/choices";
import type { Address, ShippingLabels } from "../../ports/shipping-labels";
import { localTime } from "../../shared/local-time";
import { Refused } from "../../shared/refused";
import type { Who } from "../../shared/who";
import { newBagOrMoney, reportOfLateBox } from "../problems/solve";
import type { By, OrderRecord, Tx } from "../tx";
import { lookLater } from "./address-later";
import { askWhatInstead } from "./asking";
import { byCustomer, type OrderDeps, plainAddress, refuseUnclear } from "./customer";
import { goesElsewhere } from "./goes-elsewhere";
import { settleStops } from "./held";
import { coffeesIn } from "./in-a-set";
import { may } from "./may";
import {
  endWithMoneyBack,
  giveMoneyBack,
  openBags,
  openLines,
  priceOfBags,
  type RefundReason,
} from "./money-back";
import {
  becomeParcel,
  goOnWithout,
  isComingBack,
  isShopsDelay,
  longerHold,
  moveBags,
  planReturn,
  swapItems,
  waitAtTheShop,
} from "./moving";
import { isAwaited } from "./one-trip";
import { missingIn } from "./questions";

// A question was open, and somebody answers it: the customer, or the clock when nobody did.

export interface ChoiceAnswer {
  readonly option: ChoiceOption;
  /** For "ship" after a closed door: it is free, so no payment comes first. */
  readonly address?: (Address & { readonly overruled: boolean }) | undefined;
}

/** The customer decides how it goes on (docs/FLOWS.md, "When the customer chooses"). */
export function makeAnswerChoice({ unit, clock, labels }: OrderDeps & { readonly labels: ShippingLabels }) {
  return async (who: Who, number: string, answer: ChoiceAnswer): Promise<void> => {
    const nobodyLooked = answer.address ? await refuseUnclear(labels, answer.address) : false;
    await unit.run(who, async (tx) => {
      const order = await tx.orders.get({ number });
      const open = await tx.choices.openOf(order.id);
      if (!open) throw new Refused("too_late");
      // The page was open for a while, and the shop has asked something else since then.
      if (!open.options.includes(answer.option)) throw new Refused("changed_meanwhile", { kind: open.kind });
      if (nobodyLooked) await lookLater(tx, { orderId: order.id }, clock.now());
      await applyChoice(tx, order, open, answer.option, {
        by: byCustomer(who),
        now: clock.now(),
        address: answer.address ? plainAddress(answer.address) : null,
      });
      await goesElsewhere(tx, order, clock.now());
    });
  };
}

export interface OpenChoice {
  readonly id: string;
  readonly kind: keyof typeof CHOICES;
  readonly options: readonly ChoiceOption[];
  readonly offers: Readonly<Record<string, string>>;
  readonly withoutAnswer: ChoiceOption;
  readonly answerBy: Date;
  readonly shopSays: string | null;
  readonly createdAt: Date;
}

/** What stands on the refund. */
const WHY: Readonly<Record<OpenChoice["kind"], RefundReason>> = {
  moved: "moved",
  not_ready: "moved",
  cannot_make: "cannot_make",
  shop_closed: "problem",
  returned: "not_arrived",
  late: "not_arrived",
};

/** The postage comes back with the money, unless the address was wrong. Then the mail has carried the box twice for it. */
export const hasPostageBack = (c: Pick<OpenChoice, "kind" | "offers">): boolean =>
  c.kind !== "returned" || c.offers.fault === "carrier";

/** If the first box still turns up, it is theirs too. */
async function newBagForLateBox(tx: Tx, order: OrderRecord, by: By, now: Date): Promise<void> {
  const pays = (await isShopsDelay(tx, order, now)) ? "roastery" : "platform";
  const reportId = await reportOfLateBox(tx, order, { wants: "new_bag", pays, by, now });
  const done = await newBagOrMoney(tx, {
    order,
    reportId,
    kind: "late",
    affected: { item: null, bags: 1 },
    wants: "new_bag",
    pays,
    by,
    signed: by.kind === "system" ? "rule" : "customer",
    now,
  });
  await tx.outbox.add({
    kind: "email",
    email: done.with === "new_bag" ? "problem_solved" : "refund",
    about: { orderId: order.id, reportId },
  });
}

/** Somebody still waits for something else in this order. What was paid back already, or comes again as a new bag, is not on its way in it. */
const goesOnWithout = (order: OrderRecord, items: readonly string[]): boolean =>
  order.items.some((i) => !items.includes(i.id) && openBags(i) > 0);

/**
 * They take what is there, or it goes in the mail. For a bag that nobody could make, and about which they have not decided yet, the money goes back,
 * as it would without an answer. Returns the order as it is then.
 */
export async function withoutTheMissing(
  tx: Tx,
  order: OrderRecord,
  now: Date,
  /** Somebody has it in their hands. false: they only say something about this order. */
  isHere = true,
): Promise<OrderRecord> {
  const open = await tx.choices.openOf(order.id);
  const missing = missingIn(open);
  if (!open || missing.length === 0 || !goesOnWithout(order, missing))
    return isHere ? withRoastDays(tx, order, now) : order;
  await applyChoice(tx, order, open, "refund", { by: { kind: "system" }, now, address: null });
  const left = await tx.orders.get({ id: order.id });
  return isHere ? withRoastDays(tx, left, now) : left;
}

/**
 * Somebody has it in their hands, and nobody has pressed "All roasted". It has a roast day all the same: that of the roast that it was planned in, or
 * the newest one that this shop has of it. Without one no stop would find it, so nobody would warn them, and nobody would be late with it if the mail
 * brought it back.
 */
async function withRoastDays(tx: Tx, order: OrderRecord, now: Date): Promise<OrderRecord> {
  const bags = order.items.filter((i) => i.quantity > 0 && isAwaited(i));
  if (bags.length === 0) return order;
  const today = localTime(now, order.shop.timeZone).day;
  for (const item of bags) {
    // It keeps its place in the roast, so an undo, or another day that the shop says later, still finds it.
    const planned = item.roastOn && item.roastOn <= today ? item.roastOn : null;
    const roastedOn = planned ?? (await tx.roasts.lastOf(item.productId, coffeesIn(item))) ?? today;
    await tx.orders.changeItem(item.id, { roastedOn });
  }
  return tx.orders.get({ id: order.id });
}

/**
 * One of two coffees was stopped, its money went back, and they take the other one. The stopped bag stays in the shop, so from now on the order is
 * without it: nobody asks them how it was, and the shop has not sold it.
 */
export async function withoutTheStopped(
  tx: Tx,
  order: OrderRecord,
  now: Date,
  /** When the label for the box was printed. Whoever did that knew of every stop before it. */
  packedAt?: Date,
): Promise<OrderRecord> {
  const paidBack = order.items.filter((i) => i.moneyBack > 0);
  if (paidBack.length === 0) return order;
  const held = await tx.stops.heldBack(order.id, packedAt);
  const some = paidBack.filter((i) => held.includes(i.id)).map((item) => ({ item, bags: item.moneyBack }));
  if (some.length === 0) return order;
  await tx.orders.leaveOut(order.id, some, { werePaidBack: true });
  // Its money can have come for another reason, before they chose anything.
  await settleStops(tx, order.id, now);
  return tx.orders.get({ id: order.id });
}

/** Does what was chosen, by the customer or by the clock when nobody answered. */
export async function applyChoice(
  tx: Tx,
  order: OrderRecord,
  choice: OpenChoice,
  option: ChoiceOption,
  o: { readonly by: By; readonly now: Date; readonly address: Address | null },
): Promise<void> {
  const { by, now } = o;
  const silent = by.kind === "system";
  switch (option) {
    case "refund": {
      const items = choice.offers.items?.split(",");
      const some = items && goesOnWithout(order, items);
      const isLate = choice.kind === "late";
      // When the mail was at fault, the shop keeps its money and we pay.
      const undoesSale = isLate ? await isShopsDelay(tx, order, now) : choice.kind !== "returned";
      const pays = undoesSale ? "roastery" : "platform";
      const reason = WHY[choice.kind];
      const reportId = isLate
        ? await reportOfLateBox(tx, order, { wants: "refund", pays, by, now })
        : choice.offers.reportId;
      if (some) {
        const bags = openLines(order.items.filter((i) => items.includes(i.id)));
        may(order, "refund_part", "us", now);
        await giveMoneyBack(tx, {
          order,
          coffee: priceOfBags(bags),
          bags,
          postageToo: false,
          reason,
          undoesSale,
          by: silent ? "rule" : "customer",
          now,
        });
        await tx.orders.note(order.id, "refunded", now, by, items.join(","));
        await goOnWithout(tx, order, items, by, now);
        await tx.choices.answer(choice.id, option, now);
      } else {
        await endWithMoneyBack(tx, order, {
          action: "refund",
          actor: "us",
          by,
          reason,
          undoesSale,
          postageToo: hasPostageBack(choice),
          now,
          note: choice.kind,
          ...(reportId ? { reportId } : {}),
        });
      }
      await tx.outbox.add({
        kind: "email",
        email: "refund",
        about: {
          orderId: order.id,
          // It was made, or stood on the shelf, and nobody can find it.
          because:
            choice.kind === "cannot_make" && (choice.offers.gone === "yes" || order.roastOn === null)
              ? "gone"
              : hasPostageBack(choice)
                ? choice.kind
                : "wrong_address",
          ...(some ? { items: items.join(",") } : {}),
        },
      });
      return;
    }

    case "next_roast":
    case "swap": {
      const { roastId, swapVariantId } = choice.offers;
      const roast = roastId ? await tx.roasts.get(roastId) : null;
      if (!roast || roast.orderBy <= now) throw new Refused("roast_closed");
      const items = choice.offers.items?.split(",") ?? order.items.map((i) => i.id);
      if (option === "swap" && swapVariantId) await swapItems(tx, order, items, swapVariantId, now);
      await moveBags(tx, order, new Map(items.map((id) => [id, roast.id])), by, now, option);
      await tx.choices.answer(choice.id, option, now);
      await tx.outbox.add({
        kind: "email",
        email: "order_changed",
        about: { orderId: order.id, what: option, at: now.toISOString() },
      });
      return;
    }

    case "pick_up":
      if (choice.kind === "returned" && isComingBack(order)) {
        await planReturn(tx, order, choice, { option: "pick_up", shipTo: null, paid: false }, by, now);
        return;
      }
      if (choice.kind === "returned") await waitAtTheShop(tx, order, by, now);
      else {
        await longerHold(tx, order, by, now);
      }
      await tx.choices.answer(choice.id, option, now);
      return;

    case "ship": {
      // Paid by the shop or by us. When the customer pays, the payment comes first (`makePayPostage`).
      const free = choice.kind === "shop_closed" || choice.offers.fault === "carrier";
      if (!free) throw new Refused("invalid_request", { field: "option", why: "postage" });
      const address = o.address ?? order.shipTo;
      if (!address) throw new Refused("invalid_request", { field: "address" });
      const back = choice.kind === "returned";
      if (back && isComingBack(order)) {
        await planReturn(tx, order, choice, { option: "ship", shipTo: address, paid: false }, by, now);
        return;
      }
      await becomeParcel(
        tx,
        order,
        back ? "send_again" : "ship_instead",
        address,
        by,
        now,
        // A closed door is the shop's mistake, a box that the mail sent back is ours to settle with them.
        back ? "platform" : "roastery",
      );
      return;
    }

    case "new_bag":
      await tx.choices.answer(choice.id, option, now);
      await newBagForLateBox(tx, order, by, now);
      return;

    case "new_day":
    case "wait": {
      await tx.choices.answer(choice.id, option, now);
      const { askNext, says, gone } = choice.offers;
      if (askNext) await askWhatInstead(tx, order, askNext.split(","), says ?? "", now, gone === "yes");
      return;
    }
  }
}
