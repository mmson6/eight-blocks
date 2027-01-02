import { KEEP_AFTER_HOLD_DAYS, UNDO_MINUTES } from "../shared/limits";
// What may happen to an order, who may do it, and when. This table is the rule; docs/FLOWS.md
// explains it. Screens ask "allowedActions" and never decide for themselves.

export type OrderStatus =
  | "draft" // made at checkout, not paid. No roastery sees it and no number counts it
  | "placed" // paid, waiting for its roast to close
  | "scheduled" // orders for the roast are closed, it will be roasted
  | "roasted"
  | "ready" // on the shelf for pickup
  | "shipped" // the carrier scanned it
  | "fulfilled" // picked up or delivered
  | "expired" // nobody came in time. The roastery is paid; it can still go in the mail once
  | "cancelled" // money back before roasting
  | "refunded"; // money back later

/**
 * `us`: our people, and what our own rules decide for them, such as a refund after a choice.
 * `clock`: timed jobs, and what Stripe and the carrier tell us.
 */
export type Actor = "customer" | "roastery" | "us" | "clock";
export type Fulfillment = "pickup" | "shipping";

export type OrderAction =
  | "pay"
  | "change"
  | "cancel"
  | "close_roast"
  | "roast"
  | "undo_roast"
  | "move_roast"
  | "cannot_make"
  | "none_left"
  | "from_shelf"
  | "mark_ready"
  | "undo_ready"
  | "extend_hold"
  | "hand_over"
  | "gave_before"
  | "undo_hand_over"
  | "say_got_it"
  | "undo_got_it"
  | "left_here"
  | "found_again"
  | "replace"
  | "expire_hold"
  | "ship_instead"
  | "scan"
  | "return_to_roastery"
  | "send_again"
  | "pickup_instead"
  | "deliver"
  | "refund"
  | "refund_part";

/** The history of an order (`order_event.kind`). A test compares it with the database. */
export type OrderEventKind =
  | "placed"
  | "scheduled"
  | "changed"
  | "moved"
  | "roasted"
  | "ready"
  | "hold_extended"
  | "handed_over"
  | "label_printed"
  | "label_cancelled"
  | "second_box"
  | "shipped"
  | "late"
  | "returned"
  | "reshipped"
  | "delivered"
  | "expired"
  | "cancelled"
  | "refunded"
  | "problem_reported"
  | "problem_decided"
  | "customer_notified"
  | "undone"
  | "shop_asked"
  | "shop_answered"
  | "batch_stopped"
  | "batch_choice"
  | "got_it"
  | "new_time"
  | "counter";

interface Rule {
  readonly action: OrderAction;
  readonly from: readonly OrderStatus[];
  readonly to: OrderStatus | "same";
  readonly by: readonly Actor[];
  readonly only?: Fulfillment;
  /** Allowed only before this moment. A bag that was roasted before it was sold has no such moment. */
  readonly before?: "changeUntil";
  /** true: only while the coffee waits for a roast. false: only a bag that was roasted before it was sold. */
  readonly needsRoast?: boolean;
  /** Only when the carrier has brought the box back to the shop. */
  readonly cameBack?: true;
  /** Only a new bag for one that went wrong (docs/FLOWS.md, "A new bag"). */
  readonly newBag?: true;
  /** Only while nobody has said where a gift goes. */
  readonly withoutAddress?: true;
  /** true: the customer has said themselves that they have it. false: the shop has. */
  readonly saidSo?: boolean;
  /** For an order that is over although nobody had its bag. "also": this can still happen to it. "only": to no other one. */
  readonly neverLeft?: "also" | "only";
  /** Allowed only this many minutes after the step it undoes. */
  readonly undoMinutes?: number;
  /** Allowed only this many days after the status began. */
  readonly withinDays?: number;
}

/** "On the shelf": so long nobody has heard of it. */
export const UNDO_READY_MINUTES = 2;
/** After the pickup a shop can still say what happened to the bag, as long as a customer can. */
export const AFTER_PICKUP_DAYS = 14;

/** Paid and not over. */
const LIVE = ["placed", "scheduled", "roasted", "ready"] as const;

export const RULES: readonly Rule[] = [
  // Only Stripe's webhook says that money came in, never a browser.
  { action: "pay", from: ["draft"], to: "placed", by: ["clock"] },
  { action: "change", from: ["placed"], to: "same", by: ["customer", "us"], before: "changeUntil" },
  { action: "cancel", from: ["placed"], to: "cancelled", by: ["customer", "us"], before: "changeUntil" },
  // A gift without an address is in no roast yet, so nothing is lost with it.
  { action: "cancel", from: ["placed"], to: "cancelled", by: ["customer", "us"], withoutAddress: true },
  { action: "close_roast", from: ["placed"], to: "scheduled", by: ["clock"], needsRoast: true },
  { action: "roast", from: ["placed", "scheduled"], to: "roasted", by: ["roastery"], needsRoast: true },
  { action: "undo_roast", from: ["roasted"], to: "scheduled", by: ["roastery"], undoMinutes: UNDO_MINUTES },
  {
    action: "move_roast",
    from: ["placed", "scheduled"],
    to: "placed",
    by: ["roastery", "us"],
    needsRoast: true,
  },
  // Somebody has bought a ready bag that is not there, and wants one from the next roast instead.
  { action: "move_roast", from: ["placed"], to: "placed", by: ["us"], needsRoast: false },
  { action: "cannot_make", from: ["placed", "scheduled"], to: "same", by: ["roastery", "us"] },
  // The bag is torn, or nobody can find it, and there is no other one. Then the order waits for its coffee again, and the customer chooses.
  { action: "none_left", from: ["roasted", "ready"], to: "placed", by: ["roastery"] },
  // The same with a ready bag that was sold a moment ago, before anybody has set it aside.
  { action: "none_left", from: ["placed"], to: "placed", by: ["roastery"], needsRoast: false },
  {
    action: "none_left",
    from: ["expired"],
    to: "placed",
    by: ["roastery"],
    withinDays: KEEP_AFTER_HOLD_DAYS,
  },
  // The shop has a good one on the shelf, so the customer need not wait for the roast. From here on the
  // bag is like one that was roasted before it was sold: `changeUntil` is null.
  {
    action: "from_shelf",
    from: ["placed", "scheduled"],
    to: "placed",
    by: ["roastery", "us"],
    needsRoast: true,
    newBag: true,
  },
  {
    action: "mark_ready",
    from: ["placed"],
    to: "ready",
    by: ["roastery"],
    only: "pickup",
    needsRoast: false,
  },
  { action: "mark_ready", from: ["roasted"], to: "ready", by: ["roastery"], only: "pickup" },
  // A wrong tap. It goes back to where it was: roasted, or a bag that somebody has bought from the shelf.
  {
    action: "undo_ready",
    from: ["ready"],
    to: "roasted",
    by: ["roastery"],
    only: "pickup",
    needsRoast: true,
    undoMinutes: UNDO_READY_MINUTES,
  },
  {
    action: "undo_ready",
    from: ["ready"],
    to: "placed",
    by: ["roastery"],
    only: "pickup",
    needsRoast: false,
    undoMinutes: UNDO_READY_MINUTES,
  },
  { action: "extend_hold", from: ["ready"], to: "same", by: ["customer", "us"], only: "pickup" },
  // The bag is in the customer's hands. That is true whatever was pressed before, and also when they
  // come a few days after the hold and it is still there. The money is released once, never twice.
  {
    action: "hand_over",
    from: ["placed"],
    to: "fulfilled",
    by: ["roastery"],
    only: "pickup",
    needsRoast: false,
  },
  {
    action: "hand_over",
    from: ["scheduled", "roasted", "ready"],
    to: "fulfilled",
    by: ["roastery"],
    only: "pickup",
  },
  {
    action: "hand_over",
    from: ["expired"],
    to: "fulfilled",
    by: ["roastery"],
    only: "pickup",
    withinDays: KEEP_AFTER_HOLD_DAYS,
  },
  // They had it in their hands before somebody asked for a new one, and the tap has waited for a signal.
  {
    action: "gave_before",
    from: ["fulfilled"],
    to: "same",
    by: ["roastery"],
    only: "pickup",
    neverLeft: "only",
  },
  {
    action: "undo_hand_over",
    from: ["fulfilled"],
    to: "ready",
    by: ["roastery"],
    only: "pickup",
    saidSo: false,
    undoMinutes: UNDO_MINUTES,
  },
  // "I have my coffee" (App C.6): in a rush nobody behind the counter has a hand free. It is as true as the tap of the shop.
  {
    action: "say_got_it",
    from: ["placed"],
    to: "fulfilled",
    by: ["customer"],
    only: "pickup",
    needsRoast: false,
  },
  { action: "say_got_it", from: ["roasted", "ready"], to: "fulfilled", by: ["customer"], only: "pickup" },
  {
    action: "say_got_it",
    from: ["expired"],
    to: "fulfilled",
    by: ["customer"],
    only: "pickup",
    withinDays: KEEP_AFTER_HOLD_DAYS,
  },
  {
    action: "undo_got_it",
    from: ["fulfilled"],
    to: "ready",
    by: ["customer"],
    only: "pickup",
    saidSo: true,
    undoMinutes: UNDO_MINUTES,
  },
  // The customer has forgotten it on the table, or it was somebody else after all. It goes back on the shelf.
  {
    action: "left_here",
    from: ["fulfilled"],
    to: "ready",
    by: ["roastery"],
    only: "pickup",
    withinDays: AFTER_PICKUP_DAYS,
  },
  // "They gave it to somebody else", and then the bag stands on the shelf after all (Web 14.2).
  { action: "found_again", from: ["fulfilled"], to: "ready", by: ["us"], only: "pickup" },
  // Its roast was stopped before the bag left the shop. A new bag is on its way, so this order is over.
  {
    action: "replace",
    from: ["placed", "scheduled", "roasted", "ready", "expired"],
    to: "fulfilled",
    by: ["us"],
  },
  { action: "expire_hold", from: ["ready"], to: "expired", by: ["clock"], only: "pickup" },
  // The order becomes a parcel, so it can happen once. A bag that stood on the shelf waits for its label now, like every box after its roast. If it
  // stayed "ready", its customer would read "Come by".
  {
    action: "ship_instead",
    from: ["placed", "scheduled", "roasted"],
    to: "same",
    by: ["customer", "us"],
    only: "pickup",
  },
  { action: "ship_instead", from: ["ready"], to: "roasted", by: ["customer", "us"], only: "pickup" },
  {
    action: "ship_instead",
    from: ["expired"],
    to: "roasted",
    by: ["customer", "us"],
    only: "pickup",
    withinDays: KEEP_AFTER_HOLD_DAYS,
  },
  // The carrier has the box. That is true whatever was pressed before: a bag that was ready never
  // saw a roast, and somebody may have forgotten "All roasted".
  { action: "scan", from: [...LIVE, "expired"], to: "shipped", by: ["clock"], only: "shipping" },
  { action: "return_to_roastery", from: ["shipped"], to: "roasted", by: ["clock"], only: "shipping" },
  // The box is at the shop again (Web 3.20). It goes out once more, or it waits there like any pickup:
  // then the shop marks it ready and the seven days start. Without an answer in time it waits there.
  {
    action: "send_again",
    from: ["roasted"],
    to: "same",
    by: ["customer", "us"],
    only: "shipping",
    cameBack: true,
  },
  {
    action: "pickup_instead",
    from: ["roasted"],
    to: "same",
    by: ["customer", "us", "clock"],
    only: "shipping",
    cameBack: true,
  },
  { action: "deliver", from: ["shipped"], to: "fulfilled", by: ["clock"], only: "shipping" },
  // All of it: the order is over. Some of the bags: the rest goes on as before.
  {
    action: "refund",
    from: [...LIVE, "shipped", "fulfilled", "expired"],
    to: "refunded",
    by: ["us"],
    neverLeft: "also",
  },
  {
    action: "refund_part",
    from: [...LIVE, "shipped", "fulfilled", "expired"],
    to: "same",
    by: ["us"],
    neverLeft: "also",
  },
];

export interface OrderState {
  readonly status: OrderStatus;
  readonly fulfillment: Fulfillment;
  /** The order-by time of its roast. null: the bag was roasted before it was sold. */
  readonly changeUntil: Date | null;
  /** Its box has one, or will in a moment. It may be in the mailbox already, and then only the shop knows. */
  readonly hasLabel?: boolean;
  /** The last thing the carrier did was to bring the box back to the shop. */
  readonly cameBack?: boolean;
  /** It replaces a bag that went wrong. Nothing was paid for it. */
  readonly isNewBag?: boolean;
  /** A gift, and nobody has said where it goes. Nothing is roasted and nothing leaves before that (Web 12.12). */
  readonly waitsForAddress?: boolean;
  /** Nobody can find any bag of it, or make one, and the customer has not said yet what they want instead. */
  readonly isMissing?: boolean;
  /** The customer said it, and not the shop. */
  readonly saidSo?: boolean;
  /** It is over, and nobody has picked it up or got it by mail: another bag goes out instead. */
  readonly neverLeft?: boolean;
  /** Somebody else picked it up, or no box was at their door, and we believed them. Another bag comes instead. */
  readonly neverCame?: boolean;
  /** That other bag does not come either: it was cancelled, or its money went back. */
  readonly newBagIsOff?: boolean;
  /** When the current status began. Undo is measured from here. */
  readonly statusSince: Date;
}

/** What can happen to an order that has no address yet. */
const WITHOUT_ADDRESS: readonly OrderAction[] = [
  "pay",
  "change",
  "cancel",
  "move_roast",
  "cannot_make",
  "refund",
  "refund_part",
];

/**
 * An "Undo" takes back what was done in the minutes before it was pressed. One that waited for a signal leaves alone what somebody did after it. One
 * minute more, because the step may have been on its way to us when it was pressed.
 */
export const takenBackBy = (pressed: Date, minutes: number) => ({
  since: new Date(pressed.getTime() - minutes * 60_000),
  until: new Date(pressed.getTime() + 60_000),
});
const isTakenBack = (step: Date, pressed: Date, minutes: number): boolean => {
  const { since, until } = takenBackBy(pressed, minutes);
  return step >= since && step <= until;
};

const allows = (rule: Rule, order: OrderState, actor: Actor, now: Date): boolean =>
  (order.waitsForAddress !== true || WITHOUT_ADDRESS.includes(rule.action)) &&
  rule.by.includes(actor) &&
  rule.from.includes(order.status) &&
  (rule.only === undefined || rule.only === order.fulfillment) &&
  // Without an order-by time: until the shop has put the bag aside, for somebody who comes or in a box.
  (rule.before === undefined ||
    (order.changeUntil === null ? order.hasLabel !== true : now < order.changeUntil)) &&
  (rule.needsRoast === undefined || rule.needsRoast === (order.changeUntil !== null)) &&
  (rule.cameBack === undefined || order.cameBack === true) &&
  (rule.newBag === undefined || order.isNewBag === true) &&
  (rule.withoutAddress === undefined || order.waitsForAddress === true) &&
  (rule.saidSo === undefined || rule.saidSo === (order.saidSo === true)) &&
  (order.neverLeft === true ? rule.neverLeft !== undefined : rule.neverLeft !== "only") &&
  (rule.undoMinutes === undefined || isTakenBack(order.statusSince, now, rule.undoMinutes)) &&
  (rule.withinDays === undefined ||
    now.getTime() - order.statusSince.getTime() <= rule.withinDays * 86_400_000);

/** What this actor may do right now. The API sends this list; screens show only these buttons. */
export function allowedActions(order: OrderState, actor: Actor, now: Date): OrderAction[] {
  return [...new Set(RULES.filter((rule) => allows(rule, order, actor, now)).map((rule) => rule.action))];
}

export class ActionNotAllowed extends Error {
  readonly code = "order_action_not_allowed";
  constructor(action: OrderAction, status: OrderStatus) {
    super(`"${action}" is not possible while the order is "${status}"`);
  }
}

/** The status after the action, or an error if it may not happen. */
export function applyAction(order: OrderState, action: OrderAction, actor: Actor, now: Date): OrderStatus {
  const rule = RULES.find((r) => r.action === action && allows(r, order, actor, now));
  if (!rule) throw new ActionNotAllowed(action, order.status);
  return rule.to === "same" ? order.status : rule.to;
}
