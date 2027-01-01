import {
  addDays,
  allowedActions,
  arrivesAt,
  type Clock,
  coffeesIn,
  HANDLING,
  KEEP_AFTER_HOLD_DAYS,
  localTime,
  type MenuCoffee,
  missingIn,
  NotFound,
  nameForShop,
  nextRoastOf,
  type OrderAction,
  type OrderRecord,
  type PlainDate,
  type ProblemKind,
  payoutDay,
  postageShown,
  type ReportStatus,
  type Secrets,
  type Tx,
  UNDO_MINUTES,
} from "@eightblocks/core";
import { sql } from "kysely";
import type { Scoped } from "../actor";
import { loadMenu } from "../menu";
import { NEW_BAG_STATE } from "../open-matters";
import { STANDS } from "../roast-plan";
import { asSystem } from "../roles";
import { COUNTER_NAME, counterNameOf } from "../stores/orders";
import { makeTx } from "../unit";
import { regularBehind } from "./regular";
import {
  type At,
  costOnShop,
  firstNamesOf,
  firstOf,
  type LineOnPage,
  NEVER_TOLD,
  NOT_TOLD_YET,
  SHOP_SEES,
  stands,
  type WorkBase,
} from "./work-base";

// One order, with everything that somebody at the shop can know about it and do with it.

export function oneOrderPage(base: WorkBase) {
  const { clock, secrets, read, lines } = base;
  return {
    order: (at: At, number: string) =>
      read(at, async (trx, now) => {
        const seen = await trx
          .selectFrom("orders")
          .select("id")
          .where("number", "=", number)
          .where("roastery_id", "=", at.shopId)
          .where("status", "!=", "draft")
          .executeTakeFirst();
        if (!seen) throw new NotFound("order");
        const [line] = await lines(trx, now, [seen.id]);
        if (!line) throw new NotFound("order");
        return asSystem(trx, () => orderOnPage(trx, at, line, now, clock, secrets));
      }),
  };
}

/**
 * "Ruth picked up at 10:00: the name next to it on the shelf" (roasters 3.22). When nobody finds a bag, it is often in the hands of somebody
 * whose name stood beside it.
 */
async function neighborOf(
  trx: Scoped,
  order: OrderRecord,
  today: PlainDate,
): Promise<{ readonly name: string; readonly at: Date } | null> {
  const { rows } = await sql<{ name: string; at: Date | null }>`
    select ${COUNTER_NAME} as name, o.fulfilled_at as at from orders o
    where o.roastery_id = ${order.shop.id} and o.fulfillment = 'pickup' and o.id <> ${order.id} and ${STANDS}
      and (o.status in ('ready', 'expired')
           or (o.status = 'fulfilled' and (o.fulfilled_at at time zone ${order.shop.timeZone})::date = ${today}::date))`.execute(
    trx,
  );
  const mine = order.counterName.toLowerCase();
  const sorted = rows
    .map((r) => ({ ...r, key: r.name.toLowerCase() }))
    .sort((a, b) => a.key.localeCompare(b.key));
  const before = sorted.filter((r) => r.key.localeCompare(mine) <= 0).at(-1);
  const after = sorted.find((r) => r.key.localeCompare(mine) > 0);
  const found = [before, after].find((r) => r?.at);
  return found?.at ? { name: found.name, at: found.at } : null;
}

const SHOP_STEPS: Readonly<Partial<Record<OrderAction, string>>> = {
  mark_ready: "mark_ready",
  hand_over: "hand_over",
  undo_hand_over: "undo_hand_over",
  cannot_make: "cannot_make",
  from_shelf: "from_shelf",
  left_here: "still_here",
};

/** The stop that keeps a bag of this order in the shop, and what its customer has said about it. */
async function stopOf(trx: Scoped, tx: Tx, orderId: string) {
  const why = await tx.stops.whyHeldBack(orderId);
  if (!why) return null;
  const { told_at, choice } = await trx
    .selectFrom("batch_stop as s")
    .leftJoin("batch_stop_order as b", (j) =>
      j.onRef("b.batch_stop_id", "=", "s.id").on("b.order_id", "=", orderId),
    )
    .select(["s.told_at", "b.choice"])
    .where("s.id", "=", why.stopId)
    .executeTakeFirstOrThrow();
  return { id: why.stopId, told: told_at !== null, choice };
}

async function orderOnPage(trx: Scoped, at: At, line: LineOnPage, now: Date, clock: Clock, secrets: Secrets) {
  const { order } = line;
  const { shop } = order;
  const today = localTime(now, shop.timeZone).day;
  const tx = makeTx(trx, { kind: "system" }, clock, secrets);
  const isPickup = order.fulfillment === "pickup";

  const row = await trx
    .selectFrom("orders as o")
    .innerJoin("roastery as r", "r.id", "o.roastery_id")
    .leftJoin("orders as first", "first.id", "o.replaces_order_id")
    .select(["o.fulfilled_at", "o.fee_bps", "r.pickup_proof", "first.number as first_number"])
    .where("o.id", "=", order.id)
    .executeTakeFirstOrThrow();
  const menu: MenuCoffee[] = await loadMenu(trx, now, {
    productIds: [...new Set(order.items.map((i) => i.productId))],
    everything: true,
  });
  const box = await boxFor(trx, order.id);
  const newBags = await trx
    .selectFrom("orders as n")
    .select(["n.number", NEW_BAG_STATE.as("state")])
    .where("n.replaces_order_id", "=", order.id)
    .where("n.status", "!=", "draft")
    .orderBy("n.number")
    .execute();
  const allowed = allowedActions(order, "roastery", now);
  const leavesOn = isPickup ? null : order.leavesOn;
  return {
    ...line,
    atBankSince: await atBankSince(trx, order),
    neighbor:
      order.status === "ready" || order.status === "expired" ? await neighborOf(trx, order, today) : null,
    today,
    now,
    name: nameForShop(order),
    can: await whatTheyCanDo(tx, line, box?.status ?? null, allowed, now),
    needsCode: row.pickup_proof === "code",
    emailFails: await emailFails(trx, order.id),
    undoUntil:
      order.status === "fulfilled" && isPickup && allowed.includes("undo_hand_over")
        ? new Date(order.statusSince.getTime() + UNDO_MINUTES * 60_000)
        : null,
    keptUntil:
      order.status === "expired"
        ? addDays(localTime(order.statusSince, shop.timeZone).day, KEEP_AFTER_HOLD_DAYS)
        : null,
    arrives: order.arrives ?? (leavesOn && (await arrivesAt(tx, order, leavesOn))),
    items: order.items.map((i) => ({
      item: i,
      coffee: menu.find((c) => c.id === i.productId) ?? null,
      stopped: line.held.has(i.id),
    })),
    history: await historyOf(trx, order.id),
    money: at.role === "staff" ? null : await moneyOf(trx, order, row.fee_bps, today),
    box: box && {
      status: box.status as Exclude<typeof box.status, "cancelled">,
      tracking: box.tracking_number,
      labelUrl: box.label_url,
      printedAt: box.status === "buying" ? null : box.created_at,
      news: box.last_news,
      expectedOn: box.expected_on,
      grams: box.grams ?? 0,
    },
    choice: await choiceOf(trx, order.id),
    next: anotherRoast(menu[0], order.roastId),
    problems: await problemsOf(trx, order.id),
    talk: await trx
      .selectFrom("support_message as m")
      .innerJoin("support_thread as t", "t.id", "m.thread_id")
      .select(["m.author", "m.body", "m.created_at as at"])
      .where("t.order_id", "=", order.id)
      .orderBy("m.created_at")
      .execute(),
    regular: (await regularBehind(trx, { orderId: order.id }))?.everyWeeks ?? null,
    replaces: row.first_number,
    newBags: newBags.map((n) => n.number),
    stop: line.held.size > 0 ? await stopOf(trx, tx, order.id) : null,
    // One that was stopped as well counts for nothing if the next one comes.
    newBagState: (newBags.findLast((n) => n.state !== "off") ?? newBags.at(-1))?.state ?? null,
    sameName: order.status === "ready" ? await sameNames(trx, order) : [],
    postage: postageShown(order),
  };
}

const boxFor = (trx: Scoped, orderId: string) =>
  trx
    .selectFrom("shipment")
    .selectAll()
    .where("order_id", "=", orderId)
    .where("status", "!=", "cancelled")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst()
    .then((box) => box ?? null);

/** The bank asks about the payment: this order, or all that was paid with it. */
async function atBankSince(trx: Scoped, order: OrderRecord): Promise<Date | null> {
  const dispute = await trx
    .selectFrom("bank_dispute")
    .select("created_at")
    .where((e) =>
      e.or([
        e("order_id", "=", order.id),
        e.and([e("order_id", "is", null), e("checkout_id", "=", order.checkoutId)]),
      ]),
    )
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return dispute?.created_at ?? null;
}

async function emailFails(trx: Scoped, orderId: string): Promise<boolean> {
  const bounced = await trx
    .selectFrom("message_sent")
    .select("id")
    .where("order_id", "=", orderId)
    .where("bounced_at", "is not", null)
    // The letter to a friend is not the one to the customer.
    .where("template", "not like", "gift_%")
    .limit(1)
    .executeTakeFirst();
  return bounced !== undefined;
}

async function choiceOf(trx: Scoped, orderId: string) {
  const choice = await trx
    .selectFrom("order_choice")
    .select(["kind", "answer_by", "chosen", "default_option"])
    .where("order_id", "=", orderId)
    .where("chosen", "is distinct from", "outdated")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return choice
    ? {
        kind: choice.kind,
        answerBy: choice.answer_by,
        withoutAnswer: choice.default_option,
        chosen: choice.chosen,
      }
    : null;
}

async function problemsOf(trx: Scoped, orderId: string) {
  const problems = await trx
    .selectFrom("problem_report")
    .select(["id", "reason", "status"])
    .where("order_id", "=", orderId)
    .where("reason", "in", SHOP_SEES)
    .where("status", "not in", [...NOT_TOLD_YET])
    .where("closed_because", "is distinct from", NEVER_TOLD)
    .orderBy("created_at")
    .execute();
  return problems.map((p) => ({
    id: p.id,
    kind: p.reason as ProblemKind,
    status: p.status as ReportStatus,
  }));
}

/** Others with this first name whose bags stand there, too. */
async function sameNames(trx: Scoped, order: OrderRecord): Promise<string[]> {
  const shelf = await trx
    .selectFrom("orders")
    .select(["number", "pickup_name", "name_for_counter", "hides_name"])
    .where("roastery_id", "=", order.shop.id)
    .where("status", "=", "ready")
    .where("hides_name", "=", false)
    .where("id", "!=", order.id)
    .execute();
  return shelf.map(counterNameOf).filter((name) => firstOf(name) === firstOf(order.counterName));
}

/** The next roast of this coffee that is not the one in which this order is. */
function anotherRoast(coffee: MenuCoffee | undefined, roastId: string | null) {
  if (!coffee) return null;
  const next = nextRoastOf(coffee);
  const other = coffee.roasts.find((r) => r.id !== roastId) ?? (next?.id !== roastId ? next : null);
  return other ? { on: other.roastOn, pickupFrom: other.pickupFrom } : null;
}

/**
 * What has happened with it. Who did not like a coffee is nobody's business but theirs, and the shop gets it only as a total (docs/PROBLEMS.md, part 9).
 * The money and the answer come in the same moment, and would give it away.
 */
async function historyOf(trx: Scoped, orderId: string) {
  const events = await trx
    .selectFrom("order_event")
    .select(["kind", "occurred_at", "actor_kind", "actor_user_id", "proof", "note"])
    .where("order_id", "=", orderId)
    .orderBy("occurred_at")
    .orderBy("id")
    .execute();
  const names = await firstNamesOf(
    trx,
    events.filter((e) => e.actor_kind === "roastery_member").map((e) => e.actor_user_id),
  );
  const isTheirs = (e: { readonly note: string | null }) =>
    e.note !== null && e.note in HANDLING && !SHOP_SEES.includes(e.note as ProblemKind);
  const hidden = new Set(events.filter(isTheirs).map((e) => e.occurred_at.getTime()));
  /** Begun, and not told to the end. */
  const unfinished = await trx
    .selectFrom("problem_report")
    .select(["reason", "created_at"])
    .where("order_id", "=", orderId)
    .where((e) => e.or([e("status", "in", [...NOT_TOLD_YET]), e("closed_because", "=", NEVER_TOLD)]))
    .execute();
  const isUnfinished = (e: (typeof events)[number]) =>
    e.kind === "problem_reported" &&
    unfinished.some((r) => r.reason === e.note && r.created_at.getTime() === e.occurred_at.getTime());
  const givesAway = (e: (typeof events)[number]) =>
    ["problem_decided", "refunded"].includes(e.kind) && hidden.has(e.occurred_at.getTime());
  const by = (e: (typeof events)[number]) => {
    if (e.actor_kind === "customer") return "customer";
    return e.actor_kind === "roastery_member" ? (names.get(e.actor_user_id ?? "") ?? "the shop") : null;
  };
  return events
    .filter((e) => !isTheirs(e) && !isUnfinished(e) && !givesAway(e))
    .map((e) => ({ what: e.kind, at: e.occurred_at, by: by(e), proof: e.proof, note: e.note }));
}

/** `box`: how far its box is. null: it has none. */
async function whatTheyCanDo(
  tx: Tx,
  line: LineOnPage,
  box: string | null,
  allowed: readonly OrderAction[],
  now: Date,
): Promise<string[]> {
  const { order } = line;
  const steps = allowed.flatMap((a) => SHOP_STEPS[a] ?? []);
  if (order.fulfillment === "pickup" && allowed.includes("none_left")) steps.push("bag_wrong");
  if (needsLabel(order, box, now)) steps.push("print_label");
  if (box === "label") steps.push("cancel_label");
  if (!stands(order) && ["placed", "scheduled"].includes(order.status)) steps.push("roast_test");
  // Nothing of a stopped roast leaves the shop. And a customer who chooses already is not asked the same again.
  const missing = missingIn(await tx.choices.openOf(order.id));
  const isAsked = order.items.length > 0 && order.items.every((i) => missing.includes(i.id));
  const not = line.stays
    ? ["mark_ready", "hand_over", "print_label", "bag_wrong", "cannot_make"]
    : isAsked
      ? ["bag_wrong", "cannot_make"]
      : [];
  // The only bags of it are from a roast that was stopped, often the one that this bag comes for (`makeFromShelf`).
  if (steps.includes("from_shelf"))
    for (const i of order.items)
      if (!(await tx.roasts.lastOf(i.productId, coffeesIn(i)))) not.push("from_shelf");
  return steps.filter((s) => !not.includes(s));
}
function needsLabel(order: OrderRecord, box: string | null, now: Date): boolean {
  const isInTheShop = ["placed", "scheduled", "roasted", "ready", "expired"].includes(order.status);
  if (order.fulfillment !== "shipping" || !isInTheShop) return false;
  const isClosed = order.changeUntil === null || order.changeUntil <= now;
  // An owner who tries it out does not wait for the day of the roast.
  if (!isClosed && !(order.isTest && order.status === "roasted")) return false;
  // Asked for, and USPS is making it: the same page shows it as soon as it is there.
  if (box === null || box === "buying") return true;
  // The mail brought it back, and it goes out once more. The first label has done its work.
  return box === "returned" && !order.cameBack;
}

/** What the shop gets for it. */
async function moneyOf(trx: Scoped, order: OrderRecord, feeBps: number, today: PlainDate) {
  const label = await costOnShop(trx, [order.id], ["label", "label_cancelled"]);
  const dayOf = (moment: Date) => localTime(moment, order.shop.timeZone).day;
  const earnedOn = order.releasedAt
    ? dayOf(order.releasedAt)
    : (order.holdUntil ?? order.arrives?.from ?? order.roastOn ?? today);
  const same = {
    coffee: order.coffee,
    commission: order.commission,
    commissionBps: feeBps,
    cardFee: order.cardFee,
    label,
    ours: order.ours,
    paidOn: payoutDay(earnedOn),
  };
  if (order.newBag) {
    const bought = -(await costOnShop(trx, [order.id], ["new_bag"]));
    return { ...same, because: "new_bag" as const, back: 0, receive: bought - label };
  }
  const { back } = await trx
    .selectFrom("refund")
    .select(sql<string>`coalesce(sum(coffee_cents - fee_back_cents - card_fee_back_cents), 0)`.as("back"))
    .where("order_id", "=", order.id)
    .where("undoes_sale", "=", true)
    .executeTakeFirstOrThrow();
  return {
    ...same,
    because: order.acquisition === "roastery" ? ("own" as const) : order.orderSeq,
    back: Number(back),
    receive: order.coffee - order.commission - order.cardFee - label - Number(back),
  };
}
