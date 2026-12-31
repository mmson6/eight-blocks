import {
  addDays,
  addressForGiver,
  allowedActions,
  answerBy,
  arrivesAt,
  bestDays,
  boughtAs,
  type Cents,
  type Clock,
  canReadAtCounter,
  cents,
  dayOfBag,
  type FlavorFamily,
  hasPostageBack,
  holdLonger,
  isAllHeld,
  isAwaited,
  isComingBack,
  isGivenUp,
  KEEP_AFTER_HOLD_DAYS,
  latenessOf,
  leavesNext,
  leftLate,
  localTime,
  type MenuCoffee,
  type MenuShop,
  missingDiscount,
  moneyForCoffee,
  NotFound,
  newBagFor,
  newBagsFor,
  nextRoastOf,
  type OpenChoice,
  type OrderAction,
  type OrderRecord,
  type OrderStatus,
  OUR_TIME_ZONE,
  type Overdue,
  openDaysOf,
  openLines,
  type PlainDate,
  type ProblemKind,
  plainDate,
  planFromOffers,
  planOf,
  postageShown,
  priceOfBags,
  type ReportStatus,
  SECOND_LOOK_HOURS,
  type Secrets,
  stayedThere,
  stoppedItems,
  TASTE_INSTEAD,
  type Tx,
  WARNING_DAYS,
  type Who,
  type Wish,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withActor, withLook } from "../actor";
import { ourAnswerHours } from "../cities";
import type { Database } from "../database";
import { loadMenu } from "../menu";
import { boxesOf, heldBackIn, labelledAt, NEW_BAG_STATE, STOP_COUNTS, unsafeWith } from "../open-matters";
import { asSystem } from "../roles";
import { loadOrders, setAsideOf } from "../stores/orders";
import { makeTx } from "../unit";
import { type RegularBehind, regularBehind } from "./regular";

// What the pages of an order read (Web group 3). The person decides which orders they may see. What stands in them is
// then put together with the same functions that decide, so a page never promises something that a button refuses.

export interface ReadDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

export interface Days {
  readonly from: PlainDate;
  readonly until: PlainDate;
}

export interface RefundOnPage {
  readonly amountCents: number;
  readonly status: "waiting" | "sent" | "arrived" | "failed";
  /** One of us has paid what came back. */
  readonly otherWay: { readonly at: Date; readonly how: string } | null;
  readonly reason: string;
  readonly at: Date;
  readonly statementBy: PlainDate;
}

export interface OrderOnPage {
  readonly order: OrderRecord;
  readonly today: PlainDate;
  readonly allowed: readonly OrderAction[];
  readonly code: string;
  readonly roastedAt: Date | null;
  readonly readyAt: Date | null;
  readonly shippedAt: Date | null;
  readonly gotItAt: Date | null;
  readonly keptUntil: PlainDate | null;
  readonly late: Overdue;
  readonly chooseFrom: Date | null;
  readonly items: readonly {
    readonly id: string;
    readonly coffee: MenuCoffee | null;
    readonly grinds: readonly string[];
    readonly best: Days | null;
    readonly stopped: boolean;
    readonly stayed: boolean;
    /** A bag of it stands apart already, with their name on it. */
    readonly isSetAside: boolean;
  }[];
  readonly payment: {
    readonly checkoutId: string;
    readonly number: string;
    readonly totalCents: number;
    readonly card: { readonly brand: string; readonly last4: string } | null;
    readonly withShops: readonly string[];
    /** The shops of the other orders that somebody still waits for. */
    readonly stillCome: readonly string[];
    readonly isGuest: boolean;
  };
  readonly box: {
    readonly tracking: string | null;
    readonly status: "label" | "in_transit" | "late" | "delivered" | "returning" | "returned";
    readonly news: string | null;
    readonly newsAt: Date | null;
    readonly expectedOn: PlainDate | null;
    readonly leftLate: boolean;
  } | null;
  readonly choice:
    | (OpenChoice & {
        /** What it is about, by name, and whether anything else is in the order. */
        readonly coffees: readonly string[];
        readonly isPart: boolean;
        readonly isGone: boolean;
        readonly refundCents: number;
        readonly holdUntil: PlainDate | null;
        readonly roastOn: PlainDate | null;
        readonly pickupFrom: Date | null;
        readonly arrives: Days | null;
      })
    | null;
  readonly refunds: readonly RefundOnPage[];
  readonly problems: readonly {
    readonly id: string;
    readonly kind: ProblemKind;
    readonly status: ReportStatus;
    readonly at: Date;
    readonly itemName: string | null;
  }[];
  readonly newBags: readonly {
    readonly number: string;
    readonly roastOn: PlainDate | null;
    readonly state: "comes" | "there" | "off";
    readonly bags: number;
  }[];
  readonly replaces: string | null;
  readonly regular: RegularBehind | null;
  readonly shipInstead: {
    readonly cents: number;
    readonly leavesOn: PlainDate | null;
    readonly arrives: Days | null;
  } | null;
  readonly planned: "pick_up" | "ship" | null;
  readonly stops: readonly {
    readonly id: string;
    readonly kind: "quality" | "safety";
    readonly coffee: string;
    readonly roastedOn: PlainDate;
    /** "settled": they had their money, or a new bag, before. */
    readonly choice: "new_bag" | "refund" | "settled" | null;
    readonly bags: number;
    readonly chooseBy: PlainDate | null;
    readonly fineAgain: boolean;
    /** They picked up the rest, and this bag stayed in the shop. */
    readonly stayed: boolean;
  }[];
  readonly talkId: string | null;
  readonly again: readonly Wish[];
  readonly askAbout: string | null;
  readonly newTime: { readonly was: Date | null } | null;
  readonly friend: { readonly since: Date; readonly email: string | null } | null;
  readonly counterName: { readonly says: string | null } | null;
}

/** After this many days we ask "Would you buy it again?". */
const ASK_AFTER_DAYS = 7;

export function makeOrderPages({ database, clock, secrets }: ReadDeps) {
  /** Runs for the person who asks, with the same functions a use case has. */
  const read = <T>(who: Who, work: (trx: Scoped, tx: Tx, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, who, (trx) => work(trx, makeTx(trx, who, clock, secrets), clock.now()));
  /** For the page that writes down that somebody has read it. */
  const readAndNote = <T>(who: Who, work: (trx: Scoped, tx: Tx, now: Date) => Promise<T>): Promise<T> =>
    withActor(database, who, (trx) => work(trx, makeTx(trx, who, clock, secrets), clock.now()));

  async function mine(trx: Scoped, number: string, now: Date): Promise<OrderRecord> {
    const seen = await trx
      .selectFrom("orders")
      .select("id")
      .where("number", "=", number)
      .where("status", "!=", "draft")
      .executeTakeFirst();
    const [order] = seen ? await loadOrders(trx, now, [seen.id]) : [];
    if (!order) throw new NotFound("order");
    return { ...order, shipTo: addressForGiver(order) };
  }

  return {
    /** The four letters and numbers of a pickup, for the page of a friend. */
    codeOf: (orderId: string): Promise<string | null> =>
      withLook(database, { kind: "system" }, async (trx) => {
        const o = await trx
          .selectFrom("orders")
          .select("pickup_code")
          .where("id", "=", orderId)
          .executeTakeFirst();
        return o?.pickup_code ?? null;
      }),
    one: (who: Who, number: string): Promise<OrderOnPage> =>
      read(who, async (trx, tx, now) => {
        const order = await mine(trx, number, now);
        return asSystem(trx, () => onPage(trx, tx, order, now));
      }),

    list: (who: Who & { readonly kind: "user" }, before: string | null) =>
      read(who, async (trx, _tx, now) => {
        const rows = await trx
          .selectFrom("orders as o")
          .select(["o.id", "o.status", "o.placed_at", "o.number"])
          .where("o.user_id", "=", who.userId)
          .where("o.status", "!=", "draft")
          .orderBy("o.placed_at", "desc")
          .orderBy("o.number", "desc")
          .execute();
        const open = rows.filter((r) => NOW.includes(r.status as OrderStatus));
        // The one at which the last page ended may have begun to move again. It keeps its place in the list.
        const after = before ? rows.slice(rows.findIndex((r) => r.number === before) + 1) : rows;
        const over = after.filter((r) => !NOW.includes(r.status as OrderStatus));
        const page = over.slice(0, PAGE);
        const ids = [...(before ? [] : open), ...page].map((r) => r.id);
        return asSystem(trx, async () => {
          const orders = await loadOrders(trx, now, ids);
          const { rows: waiting } = await sql<{ id: string }>`
            select order_id as id from order_choice where chosen is null and order_id = any(${ids})
            union select b.order_id from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id
              where b.order_id = any(${ids}) and s.told_at is not null and ${STOP_COUNTS}`.execute(trx);
          const asks = new Set(waiting.map((r) => r.id));
          const held = await heldBackIn(trx, ids);
          const boxes = await boxesOf(trx, ids);
          const unsafe = await unsafeWith(trx, ids, now);
          const menu = await loadMenu(trx, now, {
            variantIds: orders.flatMap((o) => o.items.map((i) => i.variantId)),
          });
          const brief = (id: string) => {
            const order = orders.find((o) => o.id === id);
            if (!order) return [];
            const first = order.items[0];
            return [
              {
                order,
                today: localTime(now, order.shop.timeZone).day,
                coffee: menu.find((c) => c.id === first?.productId) ?? null,
                asks: asks.has(id),
                isLate: latenessOf(order, now) !== "on_time" && !isAllHeld(order.items, held.get(id) ?? []),
                again: onceMore(order, menu),
                box: boxes.get(id) ?? null,
                doNotDrink: unsafe.has(id),
              },
            ];
          };
          // Another bag comes for a box that is lost, so it stands with those that are over.
          const isLost = (id: string) => orders.some((o) => o.id === id && isGivenUp(o, now));
          const current = before ? [] : open;
          return {
            now: current.filter((r) => !isLost(r.id)).flatMap((r) => brief(r.id)),
            earlier: [...current.filter((r) => isLost(r.id)), ...page].flatMap((r) => brief(r.id)),
            next: over.length > PAGE ? (page.at(-1)?.number ?? null) : null,
          };
        });
      }),

    report: (who: Who, number: string, id: string) =>
      read(who, async (trx, _tx, now) => {
        const order = await mine(trx, number, now);
        const seen = await trx
          .selectFrom("problem_report")
          .select("id")
          .where("id", "=", id)
          .where("order_id", "=", order.id)
          .executeTakeFirst();
        if (!seen) throw new NotFound("report");
        return asSystem(trx, () => reportOnPage(trx, order, id, now));
      }),

    payments: (who: Who, number: string) =>
      read(who, async (trx, tx, now) => {
        const order = await mine(trx, number, now);
        return asSystem(trx, async () => {
          const c = await trx
            .selectFrom("checkout")
            .select(["stripe_payment_intent_id", "total_cents", "card_brand", "card_last4", "paid_at"])
            .where("id", "=", order.checkoutId)
            .executeTakeFirstOrThrow();
          const orders = (await tx.orders.ofCheckout(order.checkoutId)).filter((o) => !o.newBag);
          const refunds = await refundsOf(
            trx,
            orders.map((o) => o.id),
          );
          const discounts = [];
          for (const o of orders) {
            const missing = await missingDiscount(tx, o, now);
            discounts.push({
              shop: o.shop.name,
              cents: o.ours > 0 ? o.ours : (missing?.amount ?? 0),
              state:
                o.ours > 0 ? ("taken_off" as const) : missing ? ("missing" as const) : ("not_first" as const),
            });
          }
          return {
            paymentId: c.stripe_payment_intent_id,
            card: c.card_last4 ? { brand: c.card_brand ?? "card", last4: c.card_last4 } : null,
            totalCents: c.total_cents,
            paidAt: c.paid_at,
            timeZone: order.shop.timeZone,
            today: localTime(now, order.shop.timeZone).day,
            refunds,
            discounts,
          };
        });
      }),

    /** For everybody if nobody should drink it, otherwise only for people who bought it. */
    stop: (who: Who, id: string) =>
      read(who, async (trx, _tx, now) => {
        const seen = await trx.selectFrom("batch_stop").select("id").where("id", "=", id).executeTakeFirst();
        if (!seen) throw new NotFound("stop");
        return asSystem(trx, () => stopOnPage(trx, id, now));
      }),

    myStop: (who: Who, number: string, id: string) =>
      readAndNote(who, async (trx, tx, now) => {
        const order = await mine(trx, number, now);
        return asSystem(trx, async () => {
          const row = await trx
            .selectFrom("batch_stop_order as b")
            .innerJoin("batch_stop as s", "s.id", "b.batch_stop_id")
            .select(["b.choice", "s.product_id", "s.roasted_on", "s.stopped_at"])
            .where("b.batch_stop_id", "=", id)
            .where("b.order_id", "=", order.id)
            .where("s.told_at", "is not", null)
            .executeTakeFirst();
          if (!row) throw new NotFound("stop");
          await trx
            .updateTable("batch_stop_order")
            .set({ read_at: now })
            .where("batch_stop_id", "=", id)
            .where("order_id", "=", order.id)
            .where("read_at", "is", null)
            .execute();
          const stopped = stoppedItems(order, { productId: row.product_id, roastedOn: row.roasted_on });
          const bad = openLines(stopped);
          const back = await moneyForCoffee(tx, order, priceOfBags(bad));
          const plan = bad.length > 0 ? await newBagsFor(tx, order, bad, now) : null;
          const card = await cardOf(trx, order.checkoutId);
          const isSettled = row.choice === "settled" || (row.choice === null && bad.length === 0);
          return {
            stop: await stopOnPage(trx, id, now),
            refundCents:
              row.choice === "refund" ? await givenAfterStop(trx, order.id, row.stopped_at) : back.amount,
            card,
            newBag: plan && {
              roastOn: plan.roast.roastOn,
              pickupFrom: plan.roast.pickupFrom,
              arrives: plan.arrives,
              bags: bad.reduce((n, b) => n + b.bags, 0),
            },
            choice: !isSettled
              ? (row.choice as "new_bag" | "refund" | null)
              : stopped.some((i) => i.replaced > 0)
                ? ("had_new_bag" as const)
                : ("had_money" as const),
          };
        });
      }),

    talkAbout: (who: Who, number: string) =>
      read(who, async (trx, _tx, now) => {
        const order = await mine(trx, number, now);
        const seen = await trx
          .selectFrom("support_thread")
          .select("id")
          .where("order_id", "=", order.id)
          .orderBy("created_at", "desc")
          .limit(1)
          .executeTakeFirst();
        if (!seen) throw new NotFound("conversation");
        return asSystem(trx, async () => {
          const [talk] = await talksOnPage(trx, [seen.id], now);
          if (!talk) throw new NotFound("conversation");
          return talk;
        });
      }),

    talks: (who: Who & { readonly kind: "user" }) =>
      read(who, (trx, _tx, now) =>
        asSystem(trx, async () => {
          const rows = await trx
            .selectFrom("support_thread")
            .select("id")
            .where("user_id", "=", who.userId)
            .orderBy("last_line_at", "desc")
            .limit(50)
            .execute();
          return talksOnPage(
            trx,
            rows.map((r) => r.id),
            now,
          );
        }),
      ),

    /** Nobody knows who asked on a tablet of the shop, so everybody who works there reads our answer. */
    shopTalks: (who: Who & { readonly kind: "user" }, shopId: string) =>
      read(who, (trx, _tx, now) =>
        asSystem(trx, async () => {
          const rows = await trx
            .selectFrom("support_thread as t")
            .select("t.id")
            .where("t.roastery_id", "=", shopId)
            .where("t.order_id", "is", null)
            .where((e) =>
              e.or([
                e("t.user_id", "=", who.userId),
                e.exists(
                  e
                    .selectFrom("shop_device as d")
                    .innerJoin("roastery_member as m", "m.roastery_id", "d.roastery_id")
                    .select("d.id")
                    .whereRef("d.user_id", "=", "t.user_id")
                    .where("d.roastery_id", "=", shopId)
                    .where("m.user_id", "=", who.userId)
                    .where("m.role", "!=", "accountant"),
                ),
              ]),
            )
            .orderBy("t.last_line_at", "desc")
            .limit(50)
            .execute();
          return talksOnPage(
            trx,
            rows.map((r) => r.id),
            now,
          );
        }),
      ),
  };
}

const PAGE = 10;
const NOW: readonly OrderStatus[] = ["placed", "scheduled", "roasted", "ready", "shipped"];

const cardOf = async (trx: Scoped, checkoutId: string) => {
  const c = await trx
    .selectFrom("checkout")
    .select(["card_brand", "card_last4"])
    .where("id", "=", checkoutId)
    .executeTakeFirst();
  return c?.card_last4 ? { brand: c.card_brand ?? "card", last4: c.card_last4 } : null;
};

/** For orders that were paid: everything that went back of them. For a new bag, whose money comes from there: what was for its bags. */
const refundsOf = async (
  trx: Scoped,
  orderIds: readonly string[],
  o: { readonly isNewBag?: boolean; readonly reportId?: string } = {},
): Promise<RefundOnPage[]> => {
  if (orderIds.length === 0) return [];
  let query = trx
    .selectFrom("refund")
    .selectAll()
    .where(o.isNewBag ? "new_bag_id" : "order_id", "in", [...orderIds]);
  if (o.reportId) query = query.where("problem_report_id", "=", o.reportId);
  const rows = await query.orderBy("created_at").execute();
  return rows.map((r) => ({
    amountCents: r.amount_cents,
    status: r.status,
    reason: r.reason,
    at: r.created_at,
    statementBy: r.statement_by,
    otherWay: r.other_way_at && r.other_way_how ? { at: r.other_way_at, how: r.other_way_how } : null,
  }));
};

async function onPage(trx: Scoped, tx: Tx, order: OrderRecord, now: Date): Promise<OrderOnPage> {
  const zone = order.shop.timeZone;
  const today = localTime(now, zone).day;
  const { id } = order;

  const row = await trx
    .selectFrom("orders as o")
    .innerJoin("checkout as c", "c.id", "o.checkout_id")
    .leftJoin("orders as first", "first.id", "o.replaces_order_id")
    .select([
      "o.pickup_code",
      "o.ready_at",
      "o.fulfilled_at",
      "c.number",
      "c.total_cents",
      "c.card_brand",
      "c.card_last4",
      "c.user_id",
      "first.number as first_number",
    ])
    .where("o.id", "=", id)
    .executeTakeFirstOrThrow();
  const events = await trx
    .selectFrom("order_event")
    .select(["kind", "occurred_at", "note"])
    .where("order_id", "=", id)
    .orderBy("occurred_at")
    .orderBy("id")
    .execute();
  const lastOf = (kind: string): Date | null => events.findLast((e) => e.kind === kind)?.occurred_at ?? null;
  // The hour before the newest one: another new hour, or that of the roast.
  const newTimes = events.flatMap((e) => (e.kind === "new_time" && e.note ? [e.note] : []));
  const roast =
    order.newTime && order.roastId
      ? await trx.selectFrom("roast").select("pickup_from").where("id", "=", order.roastId).executeTakeFirst()
      : null;
  const wasPromised = newTimes.at(-2) ?? roast?.pickup_from.toISOString() ?? null;
  const friend = await trx
    .selectFrom("friend_pickup")
    .select(["created_at", "email"])
    .where("order_id", "=", id)
    .where("ended_at", "is", null)
    .executeTakeFirst();
  const others = await trx
    .selectFrom("orders as o")
    .innerJoin("roastery as r", "r.id", "o.roastery_id")
    .select(["o.number", "o.roast_date", "o.replaces_order_id", "o.status", "r.name", "r.id"])
    .where("o.checkout_id", "=", order.checkoutId)
    .where("o.id", "!=", id)
    .where("o.status", "!=", "draft")
    .orderBy("o.number")
    .execute();
  const newBags = await trx
    .selectFrom("orders as n")
    .select((eb) => [
      "n.number",
      "n.roast_date",
      NEW_BAG_STATE.as("state"),
      eb
        .selectFrom("order_item as i")
        .select((i) => i.fn.sum<string>("i.quantity").as("bags"))
        .whereRef("i.order_id", "=", "n.id")
        .as("bags"),
    ])
    .where("n.replaces_order_id", "=", id)
    .where("n.status", "!=", "draft")
    .orderBy("n.number")
    .execute();
  const box = await trx
    .selectFrom("shipment")
    .selectAll()
    .where("order_id", "=", id)
    .where("status", "not in", ["buying", "cancelled"])
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const reports = await trx
    .selectFrom("problem_report")
    .select(["id", "reason", "status", "created_at", "order_item_id"])
    .where("order_id", "=", id)
    .where("closed_because", "is distinct from", "nothing_wrong")
    .orderBy("created_at", "desc")
    .execute();
  const stops = await trx
    .selectFrom("batch_stop_order as b")
    .innerJoin("batch_stop as s", "s.id", "b.batch_stop_id")
    .innerJoin("product as p", "p.id", "s.product_id")
    .select([
      "s.id",
      "s.kind",
      "s.roasted_on",
      "s.choose_by",
      "s.product_id",
      "s.reopened_at",
      "s.stopped_at",
      "p.name",
      "b.choice",
    ])
    .where("b.order_id", "=", id)
    .where("s.told_at", "is not", null)
    .where(sql<boolean>`(s.reopened_at is null or ${STOP_COUNTS})`)
    .execute();
  const talk = await trx
    .selectFrom("support_thread")
    .select("id")
    .where("order_id", "=", id)
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const held = await tx.stops.heldBack(id);
  const isStopped = (i: OrderRecord["items"][number]) => held.includes(i.id);
  const labelAt = await labelledAt(trx, id);
  const stayed = (s: (typeof stops)[number]) =>
    stayedThere(
      { get: order.fulfillment, gotItAt: row.fulfilled_at, labelAt },
      { stoppedAt: s.stopped_at, reopenedAt: s.reopened_at },
    );
  const ofStop = (s: (typeof stops)[number]) =>
    stoppedItems(order, { productId: s.product_id, roastedOn: s.roasted_on });
  // Before the last roast is done. After that nothing of it changes anymore.
  const setAside = order.status === "placed" ? await setAsideOf(trx, id) : [];
  const answered = await trx
    .selectFrom("taste_answer")
    .select("order_item_id")
    .where(
      "order_item_id",
      "in",
      order.items.map((i) => i.id),
    )
    .execute();
  const menu = await loadMenu(trx, now, { variantIds: order.items.map((i) => i.variantId) });

  // Once the friend has said where it goes, only the friend can say it anew. And a bag that stays in the shop goes in no box.
  const stays = isAllHeld(order.items, held);
  const allowed = allowedActions(order, "customer", now).filter(
    (a) =>
      (a !== "change" || order.gift?.answeredBy !== "friend") &&
      !(stays && (a === "ship_instead" || a === "send_again")),
  );
  const plan = planOf(order, now);
  const answerHours = order.shop.market.shopAnswerHours;
  const late = stays ? "on_time" : latenessOf(order, now);
  // Empty when its bag was stopped before it left the shop, and a new one goes out instead.
  const gotItAt = row.fulfilled_at;
  const open = await tx.choices.openOf(id);
  const back = isComingBack(order);
  const mayShip =
    allowed.includes("ship_instead") || allowed.includes("send_again") || (back && open?.kind === "returned");
  const postage = mayShip ? postageShown(order) : null;
  const leavesOn = back ? null : leavesNext(order, today);
  const shipInstead =
    postage === null
      ? null
      : { cents: postage, leavesOn, arrives: leavesOn && (await arrivesAt(tx, order, leavesOn)) };
  const last = back && !open ? await tx.choices.last(id) : null;
  const planned = last?.kind === "returned" ? (planFromOffers(last.offers)?.option ?? null) : null;
  // Nobody asks the giver how it was.
  const asked =
    order.gift === null &&
    daysAgo(gotItAt, zone, today) >= ASK_AFTER_DAYS &&
    order.status === "fulfilled" &&
    !order.isTest;

  return {
    order,
    today,
    allowed,
    code: row.pickup_code ?? "",
    roastedAt: lastOf("roasted"),
    readyAt: order.status === "placed" || order.status === "scheduled" ? null : row.ready_at,
    // After the mail brought it back it has not left yet, whatever was before.
    shippedAt:
      events.findLast((e) => e.kind === "shipped" || e.kind === "returned")?.kind === "returned"
        ? null
        : lastOf("shipped"),
    gotItAt,
    keptUntil:
      order.status === "expired"
        ? addDays(localTime(order.statusSince, zone).day, KEEP_AFTER_HOLD_DAYS)
        : null,
    late,
    chooseFrom:
      plan && late !== "on_time" ? new Date(plan.promisedAt.getTime() + answerHours * 3_600_000) : null,
    items: order.items.map((i) => {
      const coffee = menu.find((c) => c.id === i.productId) ?? null;
      // With "one trip" each bag has a day of its own (Web 2.8).
      const from = dayOfBag(i, order);
      return {
        id: i.id,
        coffee,
        grinds: coffee?.sizes.find((s) => s.variantId === i.variantId)?.grinds ?? [i.grind],
        best: coffee && from ? bestDays(coffee, from) : null,
        stopped: isStopped(i),
        stayed: stops.some((s) => stayed(s) && ofStop(s).includes(i)),
        isSetAside: setAside.includes(i.id),
      };
    }),
    payment: {
      checkoutId: order.checkoutId,
      number: `EB-${row.number}`,
      totalCents: row.total_cents,
      card: row.card_last4 ? { brand: row.card_brand ?? "card", last4: row.card_last4 } : null,
      // One payment can hold two orders of the same shop, too: from two of its roasts.
      withShops: [...new Set(others.filter((o) => o.replaces_order_id === null).map((o) => o.name))],
      // New bags, too: they are orders of their own.
      stillCome: others
        .filter((o) => !["cancelled", "refunded", "fulfilled", "expired"].includes(o.status))
        .map((o) => o.name),
      isGuest: row.user_id === null,
    },
    box: box
      ? {
          tracking: box.tracking_number,
          status: box.status as "label",
          news: box.last_news,
          newsAt: box.last_news_at,
          expectedOn: box.expected_on,
          leftLate: leftLate(order.leavesOn, box.first_scan_at, order.shop.timeZone),
        }
      : null,
    choice: open && (await choiceOnPage(tx, order, open, today, now)),
    refunds: await refundsOf(trx, [id], { isNewBag: order.newBag !== null }),
    problems: reports.map((r) => ({
      id: r.id,
      kind: r.reason as ProblemKind,
      status: r.status,
      at: r.created_at,
      itemName: [...order.items, ...order.gone].find((i) => i.id === r.order_item_id)?.name ?? null,
    })),
    newBags: newBags.map((n) => ({
      number: n.number,
      roastOn: n.roast_date,
      state: n.state,
      bags: Number(n.bags ?? 1),
    })),
    replaces: row.first_number,
    regular: await regularBehind(trx, { orderId: id }),
    shipInstead,
    planned,
    stops: stops.map((s) => ({
      id: s.id,
      kind: s.kind,
      coffee: boughtAs(order, { productId: s.product_id, roastedOn: s.roasted_on }, s.name),
      roastedOn: s.roasted_on,
      choice: s.choice,
      bags: ofStop(s).reduce((n, i) => n + i.quantity, 0),
      chooseBy: s.choose_by,
      fineAgain: s.reopened_at !== null,
      stayed: stayed(s),
    })),
    talkId: talk?.id ?? null,
    newTime: order.newTime ? { was: wasPromised ? new Date(wasPromised) : null } : null,
    friend: friend ? { since: friend.created_at, email: friend.email } : null,
    counterName:
      order.pickupName === null || canReadAtCounter(order.pickupName)
        ? null
        : { says: order.counterName === order.pickupName ? null : order.counterName },
    again: onceMore(order, menu),
    // Nobody asks how a coffee was whose roast was stopped.
    askAbout: asked
      ? (order.items.find((i) => !isStopped(i) && !answered.some((a) => a.order_item_id === i.id))?.id ??
        null)
      : null,
  };
}

const daysAgo = (at: Date | null, zone: string, today: PlainDate): number =>
  at === null ? -1 : (Date.parse(today) - Date.parse(localTime(at, zone).day)) / 86_400_000;

/** The same coffees, as far as they can be bought today. */
function onceMore(order: OrderRecord, menu: readonly MenuCoffee[]): Wish[] {
  return order.items.flatMap((i): Wish[] => {
    const coffee = menu.find((c) => c.id === i.productId);
    const size = coffee?.sizes.find((s) => s.variantId === i.variantId);
    if (!coffee || !size || coffee.status !== "published" || !coffee.shop.takesOrders) return [];
    const roast = size.available ? nextRoastOf(coffee) : null;
    const shelf = size.shelf;
    if (!roast && !shelf) return [];
    return [
      {
        variantId: size.variantId,
        grind: size.grinds.includes(i.grind) ? i.grind : (size.grinds[0] ?? "whole_bean"),
        quantity: shelf && !roast ? Math.min(i.quantity, shelf.bags) : i.quantity,
        from: roast ? "roast" : "shelf",
        saw: { priceCents: size.price, day: roast?.roastOn ?? shelf?.roastedOn ?? null },
      },
    ];
  });
}

/** What went back for the bags of a stopped roast. */
async function givenAfterStop(trx: Scoped, orderId: string, stoppedAt: Date): Promise<Cents> {
  const { rows } = await sql<{ cents: number }>`
    select coalesce(sum(f.amount_cents), 0)::int as cents from refund f
    where (f.new_bag_id = ${orderId} or (f.new_bag_id is null and f.order_id = ${orderId}))
      and f.reason in ('batch_stopped', 'problem') and f.created_at >= ${stoppedAt}`.execute(trx);
  return cents(rows[0]?.cents ?? 0);
}

async function choiceOnPage(tx: Tx, order: OrderRecord, c: OpenChoice, today: PlainDate, now: Date) {
  const ids = c.offers.items?.split(",") ?? order.items.map((i) => i.id);
  const items = order.items.filter((i) => ids.includes(i.id));
  const back = await moneyForCoffee(tx, order, priceOfBags(openLines(items)), hasPostageBack(c));
  // A bag from the shelf, or from another roast, waits for them. It does not roast on the new day.
  const moved = c.kind === "moved" ? items.filter((i) => isAwaited(i) && i.roastOn === c.offers.roastOn) : [];
  const plan = c.options.includes("new_bag")
    ? await newBagFor(tx, order, { item: null, bags: 1 }, now)
    : null;
  const ships = c.options.includes("ship");
  return {
    ...c,
    coffees: [...new Set((moved.length > 0 ? moved : items).map((i) => i.name))],
    isPart: items.length < openLines(order.items).length,
    isGone: c.offers.gone === "yes" || order.roastOn === null,
    refundCents: back.amount,
    holdUntil:
      c.kind === "shop_closed"
        ? holdLonger(order.holdUntil ?? today, order.shop.market.closedExtraDays, openDaysOf(order.shop))
        : null,
    roastOn: plan?.roast.roastOn ?? (c.offers.roastOn ? plainDate(c.offers.roastOn) : null),
    pickupFrom: plan?.roast.pickupFrom ?? (c.offers.pickupFrom ? new Date(c.offers.pickupFrom) : null),
    arrives: plan
      ? plan.arrives
      : ships && !isComingBack(order)
        ? await arrivesAt(tx, order, leavesNext(order, today))
        : null,
  };
}

async function reportOnPage(trx: Scoped, order: OrderRecord, id: string, now: Date) {
  const r = await trx
    .selectFrom("problem_report as r")
    .leftJoin("shop_question as q", "q.problem_report_id", "r.id")
    .selectAll("r")
    .select(["q.answer_by as shop_answer_by", "q.answer as shop_answer"])
    .where("r.id", "=", id)
    .executeTakeFirstOrThrow();
  const bag = await trx
    .selectFrom("orders as o")
    .leftJoin("roast as x", "x.id", "o.roast_id")
    .select(["o.number", "o.roast_date", "o.arrives_from", "o.arrives_until", "o.status"])
    .select(sql<Date | null>`coalesce(o.ready_by, x.pickup_from)`.as("pickup_from"))
    .where("o.replaces_report_id", "=", id)
    .orderBy("o.created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const paidId = order.newBag?.forOrderId ?? order.id;
  const refund = (await refundsOf(trx, [paidId], { reportId: id })).at(-1) ?? null;
  const item = [...order.items, ...order.gone].find((i) => i.id === r.order_item_id) ?? null;
  const answers = r.answers as unknown as Record<string, string>;
  const off = answers.off as keyof typeof TASTE_INSTEAD | undefined;
  const suggest: FlavorFamily | null =
    r.reason === "not_my_taste" && off && off in TASTE_INSTEAD ? (TASTE_INSTEAD[off][0] ?? null) : null;
  const waits = r.status === "open" || r.status === "second_look";
  const zone = order.shop.timeZone;
  const asked = r.status === "second_look" && r.second_look_at ? r.second_look_at : r.created_at;
  return {
    id: r.id,
    kind: r.reason as ProblemKind,
    status: r.status,
    at: r.created_at,
    bags: r.bags,
    itemId: r.order_item_id,
    itemName: item?.name ?? null,
    wants: r.wants,
    note: r.note,
    answers,
    decidedAt: r.decided_at,
    byItself: r.decided_by === "rule",
    answer: r.answer,
    amountCents: refund?.amountCents ?? r.amount_cents,
    answerBy: waits
      ? answerBy(asked, zone, r.status === "second_look" ? SECOND_LOOK_HOURS : order.shop.market.answerHours)
      : null,
    shopAnswersBy: r.status === "waits_for_shop" ? r.shop_answer_by : null,
    shopAnswer: r.shop_answer,
    mayAskAgain: r.status === "declined" && r.second_look_at === null,
    newBag: bag
      ? {
          number: bag.number,
          roastOn: bag.roast_date,
          pickupFrom: bag.pickup_from,
          arrives:
            bag.arrives_from && bag.arrives_until
              ? { from: bag.arrives_from, until: bag.arrives_until }
              : null,
          status: bag.status,
        }
      : null,
    refund,
    suggest,
    today: localTime(now, zone).day,
    order,
  };
}

async function stopOnPage(trx: Scoped, id: string, now: Date) {
  const s = await trx.selectFrom("batch_stop").selectAll().where("id", "=", id).executeTakeFirstOrThrow();
  const people = await trx
    .selectFrom("batch_stop_order")
    .select((e) => e.fn.countAll<number>().as("n"))
    .where("batch_stop_id", "=", id)
    .executeTakeFirstOrThrow();
  const [coffee] = await loadMenu(trx, now, { productIds: [s.product_id], everything: true });
  if (!coffee || !s.told_at) throw new NotFound("stop");
  return {
    id: s.id,
    kind: s.kind,
    shop: coffee.shop as MenuShop,
    coffee,
    roastedOn: s.roasted_on,
    message: s.message,
    toldAt: s.told_at,
    chooseBy: s.choose_by,
    people: Number(people.n),
    postedUntil: addDays(localTime(s.told_at, coffee.shop.timeZone).day, WARNING_DAYS),
    fineAgain: s.reopened_at !== null,
  };
}

async function talksOnPage(trx: Scoped, ids: readonly string[], now: Date) {
  if (ids.length === 0) return [];
  const rows = await trx
    .selectFrom("support_thread as t")
    .leftJoin("orders as o", "o.id", "t.order_id")
    .leftJoin("roastery as r", (j) => j.on(sql<boolean>`r.id = coalesce(t.roastery_id, o.roastery_id)`))
    .leftJoin("market as m", "m.id", "r.market_id")
    .selectAll("t")
    .select([
      "o.number",
      "r.name as shop",
      "r.slug as shop_slug",
      "r.timezone",
      "m.support_answer_hours as answer_hours",
    ])
    .select((e) =>
      e
        .selectFrom("order_item as i")
        .select("i.name_snapshot")
        .whereRef("i.order_id", "=", "o.id")
        .orderBy((x) => x("i.quantity", "=", 0))
        .orderBy("i.name_snapshot")
        .limit(1)
        .as("coffee"),
    )
    .where("t.id", "in", [...ids])
    .execute();
  const lines = await trx
    .selectFrom("support_message")
    .select(["thread_id", "author", "body", "created_at"])
    .where("thread_id", "in", [...ids])
    .orderBy("id")
    .execute();
  const ours = await ourAnswerHours(trx);
  return ids.flatMap((id) => {
    const t = rows.find((x) => x.id === id);
    if (!t) return [];
    const zone = t.timezone ?? OUR_TIME_ZONE;
    const mine = lines.filter((l) => l.thread_id === id);
    const lastAsked = mine.findLast((l) => l.author === "customer")?.created_at ?? t.created_at;
    return [
      {
        id: t.id,
        about: t.about,
        orderNumber: t.number,
        coffee: t.coffee,
        shop: t.shop,
        ofShop: t.roastery_id !== null && t.order_id === null ? t.shop_slug : null,
        timeZone: zone,
        today: localTime(now, zone).day,
        status: t.status,
        lines: mine.map((l) => ({ author: l.author, body: l.body, at: l.created_at })),
        startedAt: t.created_at,
        solvedAt: t.solved_at,
        wasAllRight: t.was_all_right,
        answerBy: t.status === "open" ? answerBy(lastAsked, zone, t.answer_hours ?? ours) : null,
      },
    ];
  });
}
