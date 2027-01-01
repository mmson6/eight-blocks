import {
  addDays,
  allowedActions,
  arrival,
  arrivesAt,
  atLocal,
  awaitedOn,
  type BagInOrder,
  bagsOfLine,
  batchesAfter,
  bestDays,
  boxOf,
  boxPrice,
  type Clock,
  canSellAgain,
  coffeesIn,
  dayOfBag,
  deviceName,
  type EveryWeeks,
  findByName,
  type GetsThere,
  HANDLING,
  inPackingOrder,
  isAllHeld,
  isAsked,
  isAtTheCounter,
  isAwaited,
  isOwnTest,
  KEEP_AFTER_HOLD_DAYS,
  type LossRange,
  localTime,
  type MenuCoffee,
  mailTakesIt,
  missingIn,
  type NobodysBecause,
  NotFound,
  nameForShop,
  newTimes,
  nextRoastOf,
  nobodysBags,
  OFTEN_WRONG,
  type OrderAction,
  type OrderRecord,
  type OrderStatus,
  overdue,
  type PlainDate,
  type ProblemKind,
  payoutDay,
  plainDate,
  planOf,
  postageShown,
  type ReportStatus,
  type Secrets,
  sizeLabel,
  type Tx,
  toKeep,
  UNDO_MINUTES,
  USUAL_BOXES,
  type Who,
  windowsOn,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu, loadShops } from "../menu";
import { boxesOf, boxesThatStay, CAME_BACK, heldBackIn, NEW_BAG_STATE, stoppedIn } from "../open-matters";
import type { Role } from "../people";
import {
  GRAMS_PER_POUND,
  inGrams,
  type Machine,
  type PlannedCoffee,
  planned,
  STANDS,
  smallestBag,
} from "../roast-plan";
import { asSystem } from "../roles";
import {
  COUNTER_NAME,
  counterNameOf,
  loadOrders,
  nameAtShop,
  STATUS_SINCE,
  setAsideOf,
} from "../stores/orders";
import { mustWorkAt } from "../stores/shops";
import { roleFor } from "../team-role";
import { makeTx } from "../unit";
import { type BatchOnBench, benchOf, notKeptYet, packedBags } from "./bench";
import { regularBagsIn, regularBehind, regularsBehind } from "./regular";

const isSame = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
/** The same for an order that is loaded already (`STANDS`). */
const stands = (o: Pick<OrderRecord, "isTest" | "isSample">): boolean => !isOwnTest(o);

// What the pages of a shop read on a normal day (Web group 7). Every function runs for one person of the team. The
// database says once more whether they work there, and only then our own code puts the page together.

export interface WorkPageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}
export interface At {
  /** One of us, who looks while an owner allows it (support), or types a shop in for its owner. Nobody on the team. */
  readonly isUs?: true;
  readonly who: Who & { readonly kind: "user" | "support" };
  readonly shopId: string;
  readonly role: Role;
}

/** Kinds of a problem that a shop sees one by one. */
export const SHOP_SEES = (Object.keys(HANDLING) as ProblemKind[]).filter(
  (k) => HANDLING[k].roasterySees === "all",
);
/** The customer is not done telling it: a tip to try first, a photo that is missing. */
export const NOT_TOLD_YET = ["tip_given", "waits_for_photo"] as const;
/** A stopped roast stands on the Today page for so long, if nobody says that its bags are off the shelf. */
const STOP_STANDS_DAYS = 14;
/** They never came back to it (`closed_because`). */
export const NEVER_TOLD = "unfinished" as const;

export interface LineOnPage {
  readonly order: OrderRecord;
  readonly label: boolean;
  /** Where its box is, once the mail has it. */
  readonly box: Awaited<ReturnType<typeof boxesOf>> extends ReadonlyMap<string, infer Box>
    ? Box | null
    : never;
  readonly asks: boolean;
  /** The lines whose bags are from a stopped roast: they stay in the shop, and the others may go. */
  readonly held: ReadonlySet<string>;
  /** Every bag of it is one of those. So nobody can call it ready, and it is not late. */
  readonly stays: boolean;
  readonly readyAt: Date | null;
  /** What is in it, with its colors. Also the coffees of a set. */
  readonly coffees: ReadonlyMap<string, MenuCoffee>;
  /** They get it every so many weeks. */
  readonly everyWeeks: EveryWeeks | null;
  /** Somebody else picks it up. */
  readonly friend: boolean;
  /** It had a label once, and somebody picks it up after all. */
  readonly wasBoxed: boolean;
  /** Who has given it away, and how it was known whose it is. */
  readonly handed: {
    readonly at: Date;
    readonly by: string | null;
    readonly how: "name" | "code" | "qr" | "count" | "customer" | null;
  } | null;
}
export interface RoastOnPage {
  readonly id: string;
  readonly on: PlainDate;
  readonly status: "open" | "closed" | "roasted" | "cancelled";
  readonly orderBy: Date;
  readonly orders: number;
  readonly bags: number;
  readonly hereGrams: number;
  readonly businessGrams: number;
  readonly grams: number;
  readonly batches: number | null;
}
/** 5 lb bags for a café or an office, as somebody packs them (Web 13.6). */
export interface BusinessBags {
  readonly number: string;
  readonly company: string;
  readonly lines: { name: string; bags: number }[];
  readonly grind: string;
  readonly getsThere: GetsThere;
  readonly goesOutOn: PlainDate | null;
  readonly isOut: boolean;
  /** Coffees in it whose roast was stopped. */
  readonly stopped: string[];
}
/** A coffee of the plan, with everything that has happened to it already. */
export interface CoffeeAtWork extends PlannedCoffee {
  readonly done: readonly BatchOnBench[];
  readonly range: LossRange | null;
  /** Sold out for this roast only. */
  readonly without: boolean;
}

const OPEN: readonly OrderStatus[] = ["placed", "scheduled", "roasted", "ready"];
const PAGE = 20;
/** So far back somebody is found by the sound of a name. */
const HEARD_DAYS = 60;
/** A bag that belongs to nobody anymore is looked for so far back. */
const LEFT_DAYS = 60;
/** So long somebody waits beside the printer. After that the page says that labels do not work right now. */
const LATE_LABEL_MS = 60_000;
/** A code of an order that is over is known for so long. */
const CODE_DAYS = 30;

export function makeWorkPages({ database, clock, secrets }: WorkPageDeps) {
  /** As the person, after the database said that they work there. */
  const read = <T>(
    at: At,
    work: (trx: Scoped, now: Date) => Promise<T>,
    /** "member": whoever does the taxes sees it, too. */
    as: "staff" | "member" = "staff",
  ): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId, as);
      return work(trx, clock.now());
    });

  async function shopOf(trx: Scoped, now: Date, id: string) {
    const shop = (await loadShops(trx, now, [id])).get(id);
    if (!shop) throw new NotFound("roastery");
    return shop;
  }

  /** Orders with these conditions, as far as this person may see them. */
  async function lines(trx: Scoped, now: Date, ids: readonly string[]): Promise<LineOnPage[]> {
    if (ids.length === 0) return [];
    const orders = await loadOrders(trx, now, ids);
    return asSystem(trx, async () => {
      const labels = await trx
        .selectFrom("shipment")
        .select(["order_id", "status"])
        .where("order_id", "in", [...ids])
        .where("status", "in", ["label", "cancelled"])
        .execute();
      const choices = await trx
        .selectFrom("order_choice")
        .select("order_id")
        .where("order_id", "in", [...ids])
        .where("chosen", "is", null)
        .execute();
      const held = await heldBackIn(trx, ids);
      const boxes = await boxesOf(trx, ids);
      const ready = await trx
        .selectFrom("orders")
        .select(["id", "ready_at"])
        .where("id", "in", [...ids])
        .execute();
      const place = new Map(ids.map((id, i) => [id, i]));
      const menu = await loadMenu(trx, now, {
        productIds: [
          ...new Set(orders.flatMap((o) => o.items.flatMap((i) => [i.productId, ...coffeesIn(i)]))),
        ],
        everything: true,
      });
      const coffees = new Map(menu.map((c) => [c.id, c]));
      const regular = await regularsBehind(trx, ids);
      const friends = await trx
        .selectFrom("friend_pickup")
        .select("order_id")
        .where("order_id", "in", [...ids])
        .where("ended_at", "is", null)
        .execute();
      const over = orders.filter((o) => o.status === "fulfilled").map((o) => o.id);
      const handed =
        over.length === 0
          ? []
          : await trx
              .selectFrom("order_event")
              .distinctOn("order_id")
              .select(["order_id", "kind", "occurred_at", "actor_user_id", "proof"])
              .where("order_id", "in", over)
              .where("kind", "in", ["handed_over", "got_it"])
              .orderBy("order_id")
              .orderBy("occurred_at", "desc")
              .orderBy("id", "desc")
              .execute();
      const names = await firstNamesOf(
        trx,
        handed.filter((h) => h.kind === "handed_over").map((h) => h.actor_user_id),
      );
      return orders
        .sort((a, b) => (place.get(a.id) ?? 0) - (place.get(b.id) ?? 0))
        .map((order) => ({
          order,
          label: labels.some((l) => l.order_id === order.id && l.status === "label"),
          box: order.status === "shipped" ? (boxes.get(order.id) ?? null) : null,
          wasBoxed: order.fulfillment === "pickup" && labels.some((l) => l.order_id === order.id),
          asks: choices.some((c) => c.order_id === order.id),
          held: new Set(held.get(order.id) ?? []),
          stays: isAllHeld(order.items, held.get(order.id) ?? []),
          readyAt: ready.find((r) => r.id === order.id)?.ready_at ?? null,
          coffees,
          everyWeeks: regular.get(order.id) ?? null,
          // Since then it can have become a box.
          friend: order.fulfillment === "pickup" && friends.some((f) => f.order_id === order.id),
          handed: handedOver(
            handed.find((h) => h.order_id === order.id),
            names,
          ),
        }));
    });
  }

  async function idsOf(
    trx: Scoped,
    shopId: string,
    statuses: readonly OrderStatus[],
    o: { readonly get?: "pickup" | "shipping" } = {},
  ) {
    let query = trx
      .selectFrom("orders")
      .select("id")
      .where("roastery_id", "=", shopId)
      .where("status", "in", [...statuses]);
    if (o.get) query = query.where("fulfillment", "=", o.get);
    return (await query.orderBy("placed_at").orderBy("number").execute()).map((r) => r.id);
  }

  /** The bags of cafés and offices: those of one roast, or everything that should leave by a day. */
  async function businessBags(
    trx: Scoped,
    shopId: string,
    which: { readonly roastId: string } | { readonly leavesBy: PlainDate },
  ): Promise<BusinessBags[]> {
    const rows = await trx
      .selectFrom("wholesale_order as o")
      .innerJoin("company as c", "c.id", "o.company_id")
      .select([
        "o.id",
        "o.number",
        "c.name as company",
        "o.grind",
        "o.gets_there",
        "o.goes_out_on",
        "o.status",
      ])
      .where("o.roastery_id", "=", shopId)
      .where((e) =>
        "roastId" in which
          ? e.and([e("o.roast_id", "=", which.roastId), e("o.status", "in", ["placed", "out"])])
          : e.and([
              e("o.status", "=", "placed"),
              e("o.goes_out_on", "<=", which.leavesBy),
              e("o.roast_on", "<=", which.leavesBy),
            ]),
      )
      .orderBy("o.goes_out_on")
      .orderBy("c.name")
      .orderBy("o.number")
      .execute();
    const all = await trx
      .selectFrom("wholesale_order_line as l")
      .innerJoin("wholesale_order as o", "o.id", "l.order_id")
      .select(["l.order_id", "l.name", "l.bags"])
      .select(
        sql<boolean>`exists (select 1 from batch_stop s where s.product_id = l.product_id
          and s.roasted_on = coalesce(l.roasted_on, o.roast_on) and s.reopened_at is null)`.as("is_stopped"),
      )
      .where("l.order_id", "in", rows.length > 0 ? rows.map((r) => r.id) : [NOBODY])
      .orderBy("l.id")
      .execute();
    return rows.map((r) => ({
      number: r.number,
      company: r.company,
      lines: all.filter((l) => l.order_id === r.id).map((l) => ({ name: l.name, bags: l.bags })),
      grind: r.grind,
      getsThere: r.gets_there,
      goesOutOn: r.goes_out_on,
      isOut: r.status === "out",
      stopped: all.filter((l) => l.order_id === r.id && l.is_stopped).map((l) => l.name),
    }));
  }

  async function briefOf(
    trx: Scoped,
    now: Date,
    shopId: string,
    r: { id: string; roast_on: PlainDate; status: RoastOnPage["status"]; cutoff_at: Date },
  ): Promise<RoastOnPage & { readonly plan: PlannedCoffee[]; readonly machine: Machine | null }> {
    const { coffees, machine } = await planned(trx, now, shopId, r.id);
    const orders = await asSystem(trx, () =>
      trx
        .selectFrom("order_item as i")
        .innerJoin("orders as o", "o.id", "i.order_id")
        .select((e) => e.fn.count<number>("o.id").distinct().as("n"))
        .where("i.roast_id", "=", r.id)
        .where(STANDS)
        .where("o.waits_for_address", "=", false)
        .where("o.status", "not in", ["draft", "cancelled", "refunded"])
        .executeTakeFirstOrThrow(),
    );
    return {
      id: r.id,
      on: r.roast_on,
      status: r.status,
      orderBy: r.cutoff_at,
      orders: Number(orders.n),
      bags: coffees.reduce((n, c) => n + c.bags, 0),
      hereGrams: coffees.reduce((n, c) => n + c.hereGrams, 0),
      businessGrams: coffees.reduce((n, c) => n + c.businessGrams, 0),
      grams: coffees.reduce((n, c) => n + c.grams, 0),
      batches: machine ? coffees.reduce((n, c) => n + (c.batches?.count ?? 0), 0) : null,
      plan: coffees,
      machine,
    };
  }

  const roastRows = (trx: Scoped, shopId: string, from: PlainDate, count: number) =>
    trx
      .selectFrom("roast")
      .select([
        "id",
        "roast_on",
        "status",
        "cutoff_at",
        "pickup_from",
        "roasted_at",
        "moved_from",
        "ask_again_at",
      ])
      .where("roastery_id", "=", shopId)
      .where("roast_on", ">=", from)
      .where("status", "!=", "cancelled")
      .orderBy("roast_on")
      .limit(count)
      .execute();

  return {
    /** The frame around every page of the shop. */
    frame: (at: At) =>
      withLook(database, at.who, async (trx) => {
        const now = clock.now();
        const userId = at.who.kind === "user" ? at.who.userId : null;
        // A tablet of the shop can do what staff can, and for ten minutes what somebody can who has said "It is me".
        const member =
          at.isUs || userId === null
            ? { role: null, sees_review: at.role === "accountant", answers_customers: false }
            : await trx
                .selectFrom("roastery_member")
                .select(["role", "sees_review", "answers_customers"])
                .where("roastery_id", "=", at.shopId)
                .where("user_id", "=", userId)
                .executeTakeFirst();
        if (!member) throw new NotFound("roastery");
        const mayWrite = ["owner", "manager", "device"].includes(member.role ?? "");
        return asSystem(trx, async () => {
          const shop = await shopOf(trx, now, at.shopId);
          const r = await trx
            .selectFrom("roastery")
            .select(["held_because", "held_note", "paused_at", "pause_reason", "accepts_orders"])
            .where("id", "=", at.shopId)
            .executeTakeFirstOrThrow();
          const open = await trx
            .selectFrom("shop_question")
            .select((e) => e.fn.countAll<number>().as("n"))
            .where("roastery_id", "=", at.shopId)
            .where("answer", "is", null)
            .executeTakeFirstOrThrow();
          const { rows: supplies } = await sql<{ on: boolean; asks: number }>`
            select exists (select 1 from wholesale_shop where roastery_id = ${at.shopId}::uuid) as on,
              (select count(*)::int from wholesale_account a where a.roastery_id = ${at.shopId}::uuid
                 and (a.status = 'asked' or exists (select 1 from wholesale_order o
                                                    where o.account_id = a.id and o.status = 'asked'))) as asks`.execute(
            trx,
          );
          const typed = await trx
            .selectFrom("listing")
            .select("id")
            .where("roastery_id", "=", at.shopId)
            .where("status", "=", "prepared")
            .executeTakeFirst();
          const notice = await trx
            .selectFrom("roastery_notice")
            .select("last_order_on")
            .where("roastery_id", "=", at.shopId)
            .where("withdrawn_at", "is", null)
            .executeTakeFirst();
          const license =
            r.held_because === "license_ran_out"
              ? await trx
                  .selectFrom("roastery_license")
                  .select((e) => e.fn.max("valid_until").as("end"))
                  .where("roastery_id", "=", at.shopId)
                  .where("status", "=", "approved")
                  .where("kind", "=", "retail_food")
                  .executeTakeFirst()
              : null;
          const shops = await trx
            .selectFrom("roastery_member")
            .select((e) => e.fn.countAll<number>().as("n"))
            .where("user_id", "=", userId ?? "")
            .executeTakeFirstOrThrow();
          return {
            shop,
            isPublic: typed === undefined,
            heldBecause: r.held_because,
            heldNote: r.held_because === "us" ? r.held_note : null,
            licenseEnded: (license?.end ?? null) as PlainDate | null,
            pausedAt: r.paused_at,
            pauseNote: r.pause_reason,
            leaving: notice
              ? {
                  lastOrderOn: plainDate(notice.last_order_on),
                  isOver: !r.accepts_orders || shop.status === "offboarded",
                }
              : null,
            role: at.role,
            seesReview: member.sees_review,
            mayWrite: mayWrite || member.answers_customers,
            today: localTime(now, shop.timeZone).day,
            now,
            waiting: Number(open.n),
            wholesale: supplies[0] ?? { on: false, asks: 0 },
            others: Number(shops.n) > 1,
          };
        });
      }),

    mine: (who: Who & { readonly kind: "user" }) =>
      withLook(database, who, async (trx) => {
        const rows = await trx
          .selectFrom("roastery_member as m")
          .innerJoin("roastery as r", "r.id", "m.roastery_id")
          .select(["r.id", "r.slug", "r.name", "r.status", "m.role"])
          .where("m.user_id", "=", who.userId)
          .orderBy("r.name")
          .execute();
        return asSystem(trx, async () => {
          const shops = await loadShops(
            trx,
            clock.now(),
            rows.map((r) => r.id),
          );
          const waiting = await trx
            .selectFrom("orders")
            .select((e) => ["roastery_id", e.fn.countAll<number>().as("n")])
            .where(
              "roastery_id",
              "in",
              rows.length > 0 ? rows.map((r) => r.id) : ["00000000-0000-0000-0000-000000000000"],
            )
            .where("status", "in", ["roasted", "ready"])
            .where(sql<boolean>`(not is_test or is_sample)`)
            .groupBy("roastery_id")
            .execute();
          return rows.map((r) => ({
            slug: r.slug,
            name: r.name,
            role: roleFor(r.role),
            status: r.status,
            takesOrders: shops.get(r.id)?.takesOrders ?? false,
            neighborhood: shops.get(r.id)?.neighborhood?.name ?? null,
            waiting: Number(waiting.find((w) => w.roastery_id === r.id)?.n ?? 0),
          }));
        });
      }),

    today: (at: At) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const all = await lines(
          trx,
          now,
          await idsOf(trx, at.shopId, ["placed", "scheduled", "roasted", "ready", "expired"]),
        );
        const hours = shop.market.shopAnswerHours;
        const late = all.flatMap((l) => {
          const plan = stands(l.order) && !l.stays ? planOf(l.order, now) : null;
          const state = plan ? overdue(plan, hours, now) : "on_time";
          if (!plan || state === "on_time") return [];
          const waits = l.order.status !== "roasted";
          const isRoast = state === "ask_shop" || (waits && l.order.roastId !== null);
          const what = isRoast ? "roast" : l.order.fulfillment === "pickup" ? "ready" : "box";
          return [
            {
              ...l,
              what: what as "roast" | "ready" | "box",
              // With "one trip" it can be the first of two roasts that somebody has forgotten.
              roastOn: isRoast ? awaitedOn(l.order) : l.order.roastOn,
              since: state === "ask_shop" && plan.askIfRoastedAt ? plan.askIfRoastedAt : plan.promisedAt,
            },
          ];
        });
        const roasts = await roastRows(trx, at.shopId, today, 3);
        const first = roasts[0];
        const ofToday = first?.roast_on === today ? first : null;
        const after = roasts.find((r) => r.roast_on > today && r.status !== "roasted");
        const yesterday = new Date(now.getTime() - 24 * 3_600_000);
        const questions = await asSystem(trx, () =>
          trx
            .selectFrom("shop_question as q")
            .innerJoin("problem_report as r", "r.id", "q.problem_report_id")
            .innerJoin("orders as o", "o.id", "r.order_id")
            .select(["r.id", "r.reason", "q.answer_by"])
            .select(["o.number", "o.pickup_name", "o.name_for_counter", "o.hides_name", "o.ship_to"])
            .where("q.roastery_id", "=", at.shopId)
            .where("q.answer", "is", null)
            .orderBy("q.answer_by")
            .execute(),
        );
        const stops = await asSystem(trx, () =>
          trx
            .selectFrom("batch_stop as s")
            .innerJoin("product as p", "p.id", "s.product_id")
            .select(["s.id", "s.kind", "p.name as coffee", "s.roasted_on"])
            .where("s.roastery_id", "=", at.shopId)
            .where("s.reopened_at", "is", null)
            .where("s.stopped_at", ">=", new Date(now.getTime() - STOP_STANDS_DAYS * 86_400_000))
            .where((e) =>
              e.not(
                e.exists(
                  e
                    .selectFrom("batch_stop_step as x")
                    .select("x.step")
                    .whereRef("x.batch_stop_id", "=", "s.id")
                    .where("x.step", "=", "shelf"),
                ),
              ),
            )
            .orderBy("s.stopped_at", "desc")
            .execute(),
        );
        const newest = await trx
          .selectFrom("orders")
          .select("number")
          .where("roastery_id", "=", at.shopId)
          .where(sql<boolean>`(not is_test or is_sample)`)
          .where("status", "!=", "draft")
          .orderBy("placed_at", "desc")
          .limit(1)
          .executeTakeFirst();
        // Bags for a café are an order, too, also when nobody has bought in the shop yet.
        const forBusiness = await asSystem(trx, () =>
          trx
            .selectFrom("wholesale_order")
            .select("id")
            .where("roastery_id", "=", at.shopId)
            .where("status", "in", ["placed", "out"])
            .limit(1)
            .executeTakeFirst(),
        );
        const bell = await asSystem(trx, () =>
          trx
            .selectFrom("roastery_alert")
            .select("enabled")
            .where("roastery_id", "=", at.shopId)
            .where("user_id", "=", at.who.kind === "user" ? at.who.userId : "")
            .where("topic", "=", "browser_sound")
            .executeTakeFirst(),
        );
        const counter = await asSystem(trx, () =>
          trx
            .selectFrom("roastery")
            .select(["pickup_proof", "shelf_counted_at", "shelf_counted_by"])
            .where("id", "=", at.shopId)
            .executeTakeFirstOrThrow(),
        );
        const real = all.filter((l) => stands(l.order));
        // A shop can close at noon and open again. The shelf is counted before the last time.
        const closes = shop.pickup ? Math.max(0, ...windowsOn(shop, today).map((x) => x.closes)) : 0;
        const countedAt = counter.shelf_counted_at;
        const countedToday = countedAt !== null && localTime(countedAt, shop.timeZone).day === today;
        const counters = countedToday
          ? await asSystem(trx, () => firstNamesOf(trx, [counter.shelf_counted_by]))
          : null;
        const comes = shop.mailComesAt;
        const holidays = await makeTx(trx, at.who, clock, secrets).shopping.mailHolidays(today);
        const isMailToday =
          comes !== null && mailTakesIt(localTime(now, shop.timeZone), comes, holidays) === today;
        const shelf = (l: LineOnPage) => l.order.roastId === null && ["placed"].includes(l.order.status);
        const maybe = real.filter((l) => !l.stays && !l.label);
        const ticked = await packedBags(
          trx,
          maybe.flatMap((l) => toKeep(l.order).map((i) => i.id)),
        );
        const left = await trx
          .selectFrom("orders as o")
          .select("o.id")
          .where("o.roastery_id", "=", at.shopId)
          .where("o.status", "in", ["cancelled", "refunded", "expired", "fulfilled"])
          .where("o.fulfilled_at", "is", null)
          .where("o.off_shelf_at", "is", null)
          // "We mixed two bags up": somebody else has it, so there is none to look for.
          .where((e) =>
            e.not(
              e.exists(
                e
                  .selectFrom("problem_report as p")
                  .innerJoin("shop_question as q", "q.problem_report_id", "p.id")
                  .select("p.id")
                  .whereRef("p.order_id", "=", "o.id")
                  .where("q.answer", "=", "mixed_up"),
              ),
            ),
          )
          .where(
            sql<Date>`coalesce(o.ready_at, o.placed_at)`,
            ">",
            new Date(now.getTime() - LEFT_DAYS * 86_400_000),
          )
          .where((e) =>
            e.or([
              e("o.ready_at", "is not", null).and("o.fulfillment", "=", "pickup"),
              e("o.fulfillment", "=", "shipping").and(CAME_BACK),
              e.exists(
                e
                  .selectFrom("order_item as i")
                  .innerJoin("packed_bag as b", "b.order_item_id", "i.id")
                  .select("b.bag")
                  .whereRef("i.order_id", "=", "o.id"),
              ),
            ]),
          )
          .orderBy(sql`coalesce(o.ready_at, o.placed_at)`)
          .execute();
        const leftLines = await lines(
          trx,
          now,
          left.map((x) => x.id),
        );
        const stay = await asSystem(trx, () => boxesThatStay(trx, at.shopId));
        const leftThere: (LineOnPage & { readonly because: NobodysBecause })[] = [];
        for (const l of leftLines) {
          const there = nobodysBags(l.order, await setAsideOf(trx, l.order.id), now);
          if (there)
            leftThere.push({ ...l, because: there.because, order: { ...l.order, items: there.items } });
        }
        return {
          today,
          fresh: !newest && !forBusiness,
          newest: newest?.number ?? null,
          sound: bell?.enabled ?? true,
          needsCode: counter.pickup_proof === "code",
          offShelf: leftThere.map((l) => ({
            ...l,
            sellable: canSellAgain(
              l.order.items.filter((i) => !l.held.has(i.id)),
              l.order.shop,
              today,
            ).reduce((n, i) => n + i.quantity, 0),
          })),
          closing:
            closes === 0
              ? null
              : {
                  at: atLocal(today, closes, shop.timeZone),
                  counted:
                    countedToday && countedAt
                      ? { at: countedAt, by: counters?.get(counter.shelf_counted_by ?? "") ?? null }
                      : null,
                },
          mailAt: isMailToday ? atLocal(today, comes, shop.timeZone) : null,
          testOrder: all.find((l) => !stands(l.order))?.order.number ?? (await lastTest(trx, at.shopId)),
          late,
          newTimes: late.some((l) => l.what === "ready") ? newTimes(shop, now) : [],
          stops: stops.map((s) => ({ id: s.id, kind: s.kind, coffee: s.coffee, roastedOn: s.roasted_on })),
          questions: questions.map((q) => ({
            id: q.id,
            name: nameAtShop(q),
            kind: q.reason as ProblemKind,
            answerBy: q.answer_by,
          })),
          roast: ofToday && (await briefOf(trx, now, at.shopId, ofToday)),
          toSetAside: real.filter(
            (l) =>
              l.order.fulfillment === "pickup" &&
              (l.order.status === "roasted" || shelf(l)) &&
              !l.stays &&
              !l.order.items.some(isAsked),
          ),
          toKeep: notKeptYet(maybe, ticked),
          pickups: real.filter(
            (l) =>
              l.order.fulfillment === "pickup" &&
              // After its last day it can still be handed over for a week, to the minute (`nobodysBags`).
              (l.order.status === "ready" || (l.order.status === "expired" && isAtTheCounter(l.order, now))),
          ),
          toShip: real.filter(isToShip),
          forBusinesses: await asSystem(trx, () => businessBags(trx, at.shopId, { leavesBy: today })),
          cameBack: real.filter((l) => l.order.cameBack === true),
          keepBack: (await lines(trx, now, [...stay.keys()])).flatMap((l) => {
            const why = stay.get(l.order.id);
            return why ? [{ ...l, why }] : [];
          }),
          fresher: real
            .filter((l) => l.order.status === "placed" && (l.order.placedAt ?? now) >= yesterday && !shelf(l))
            .reverse(),
          next: after ? await briefOf(trx, now, at.shopId, after) : null,
        };
      }),

    /** The roast of this day, or the next one. */
    roast: (at: At, on: PlainDate | "next") =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const around = await roastRows(trx, at.shopId, on === "next" ? today : addDays(on, -8), 60);
        const r = on === "next" ? around[0] : around.find((x) => x.roast_on === on);
        if (!r) throw new NotFound("roast");
        const brief = await briefOf(trx, now, at.shopId, r);
        const inIt = await lines(
          trx,
          now,
          (
            await trx
              .selectFrom("orders as o")
              .select("o.id")
              .where("o.roastery_id", "=", at.shopId)
              .where("o.status", "not in", ["draft", "cancelled", "refunded"])
              .where("o.waits_for_address", "=", false)
              .where(STANDS)
              .where((e) =>
                e.exists(
                  e
                    .selectFrom("order_item as i")
                    .select("i.id")
                    .whereRef("i.order_id", "=", "o.id")
                    .where("i.roast_id", "=", r.id),
                ),
              )
              .execute()
          ).map((x) => x.id),
        );
        inIt.sort((a, b) => a.order.counterName.localeCompare(b.order.counterName));
        /** The day of another bag of this order that is still to come ("one trip", Web 2.8). */
        const otherRoast = (l: LineOnPage): PlainDate | null =>
          l.order.items
            .filter((i) => i.roastId !== r.id && isAwaited(i))
            .flatMap((i) => i.roastOn ?? [])
            .sort()
            .at(-1) ?? null;
        /** The day on a bag of this order that is here already, from another roast or from the shelf. */
        const otherBag = (l: LineOnPage): PlainDate | null =>
          l.order.items
            .filter((i) => i.roastId !== r.id)
            .flatMap((i) => i.roastedOn ?? [])
            .sort()
            .at(-1) ?? null;
        const movedBefore = await asSystem(trx, () =>
          trx
            .selectFrom("order_choice")
            .select((e) => e.fn.count<number>("order_id").distinct().as("n"))
            // Whoever waits for a later roast anyway hears nothing of this one.
            .where("order_id", "in", [
              NOBODY,
              ...inIt.filter((l) => l.order.roastId === r.id).map((l) => l.order.id),
            ])
            .where("kind", "=", "moved")
            .executeTakeFirstOrThrow(),
        );
        const said = inIt.flatMap((l) =>
          l.order.items.flatMap((i) => (i.roastId === r.id ? (i.saidRoastedAt ?? []) : [])),
        );
        const saidAt = Math.max(0, r.roasted_at?.getTime() ?? 0, ...said.map((x) => x.getTime()));
        const undoUntil = new Date(saidAt + UNDO_MINUTES * 60_000);
        const later = around.filter((x) => x.roast_on > r.roast_on);
        const shown = around.filter((x) => x.roast_on >= today || x.id === r.id).slice(0, 8);
        const bagsOn = await bagsIn(
          trx,
          shown.map((x) => x.id),
        );
        const regular = await asSystem(trx, () => regularBagsIn(trx, r.id));
        const gifts = await asSystem(trx, () => giftBagsIn(trx, r.id));
        const bench = await benchOf(trx, at.shopId, { id: r.id, on: r.roast_on, timeZone: shop.timeZone });
        const began = await trx
          .selectFrom("roast_began")
          .select(["coffee_id", "grams"])
          .where("roast_id", "=", r.id)
          .execute();
        /** Somebody has changed the amounts while it is roasted: only what is missing is divided anew (rule 16). */
        const batchesNow = (c: PlannedCoffee, done: readonly BatchOnBench[]): PlannedCoffee["batches"] => {
          const before = began.find((b) => b.coffee_id === c.id)?.grams;
          if (!brief.machine || done.length === 0 || before === undefined || before === c.grams)
            return c.batches;
          const went = done.map((b) => (b.greenGrams === null ? null : b.greenGrams / GRAMS_PER_POUND));
          return inGrams(batchesAfter(c.greenGrams / GRAMS_PER_POUND, went, brief.machine), c.lossBps);
        };
        // As they roast it. What nobody has sorted yet comes in the order of the plan: the largest first.
        const plan = brief.plan
          .map((c, i) => ({ c, place: bench.places.get(c.id) ?? 1000 + i }))
          .sort((a, b) => a.place - b.place)
          .map(
            ({ c }): CoffeeAtWork => ({
              ...c,
              batches: batchesNow(c, bench.batches.get(c.id) ?? []),
              // What only cafés get has no order here that could say it.
              // What only their own website or their shelf gets is roasted when the whole roast is.
              roasted: c.roasted || (c.bags === 0 && r.status === "roasted"),
              done: bench.batches.get(c.id) ?? [],
              range: bench.ranges.get(c.id) ?? null,
              without: bench.without.has(c.id),
            }),
          );
        const placeOf = new Map(plan.map((c, i) => [c.id, i]));
        /** Out of this roast, and not from one that was stopped: nobody packs a bag that has to stay. */
        const goes = (l: LineOnPage) => l.order.items.filter((i) => i.roastId === r.id && !l.held.has(i.id));
        const bags = inPackingOrder(
          inIt.flatMap((l) => goes(l).flatMap((i) => bagsOfLine(l.order.id, nameForShop(l.order), i))),
          (id) => placeOf.get(id),
        );
        const packed = await packedBags(trx, [...new Set(bags.map((b) => b.itemId))]);
        const ticks = packed.size > 0;
        const doers = await asSystem(trx, () =>
          firstNamesOf(trx, [
            ...plan.flatMap((c) => c.done.map((b) => b.by)),
            ...[...packed.values()].map((p) => p.by),
          ]),
        );
        const planned = new Set(brief.plan.map((c) => c.id));
        const others = await asSystem(trx, () => loadMenu(trx, now, { roasteryIds: [at.shopId] }));
        const byId = new Map(inIt.map((l) => [l.order.id, l]));
        const batches = brief.machine ? plan.reduce((n, c) => n + (c.batches?.count ?? 0), 0) : null;
        return {
          ...brief,
          plan,
          batches,
          minutes: batches && bench.batchesAnHour ? Math.round((batches / bench.batchesAnHour) * 60) : null,
          usualMore: r.status === "open" ? await asSystem(trx, () => usualMore(trx, r.id, now)) : null,
          askAgainAt: r.ask_again_at && r.ask_again_at > now ? r.ask_again_at : null,
          isClosing: r.status === "open" && r.cutoff_at <= now,
          bagsToPack: bags.flatMap((b): BagOnBench[] => {
            const line = byId.get(b.orderId);
            return line
              ? [
                  {
                    ...b,
                    line,
                    coffee: line.coffees.get(b.productId) ?? null,
                    coffeeName: b.coffee,
                    packed: packed.get(`${b.itemId}:${b.bag}`) ?? wasPacked(line, ticks),
                    waitsFor: otherRoast(line),
                    alsoFrom: otherBag(line),
                  },
                ]
              : [];
          }),
          nameOf: (userId: string | null): string | null => doers.get(userId ?? "") ?? null,
          addable: others
            .filter((c) => c.kind === "coffee" && !planned.has(c.id))
            .map((c) => ({ id: c.id, name: c.name, stepGrams: smallestBag(c) })),
          today,
          pickupFrom: r.pickup_from,
          roastedAt: r.roasted_at,
          undoUntil: undoUntil > now ? undoUntil : null,
          movedFrom: r.moved_from,
          pack: inIt.flatMap((l) =>
            goes(l).map((i) => ({ order: l.order, item: i, roasted: i.roastedOn !== null })),
          ),
          stopped: await asSystem(trx, () =>
            stoppedIn(
              trx,
              inIt.flatMap((l) => l.order.items.filter((i) => i.roastId === r.id && l.held.has(i.id))),
            ),
          ),
          toSetAside: inIt
            .filter((l) => l.order.fulfillment === "pickup" && l.order.status === "roasted" && !l.stays)
            .map((l) => l.order.number),
          toShip: inIt.filter(isToShip).map((l) => l.order.number),
          days: shown.map((x) => ({
            id: x.id,
            on: x.roast_on,
            status: x.status,
            bags: bagsOn.get(x.id) ?? 0,
          })),
          next: later[0]?.roast_on ?? null,
          businesses: await asSystem(trx, () => businessBags(trx, at.shopId, { roastId: r.id })),
          movedBefore: Number(movedBefore.n),
          regular,
          gifts,
        };
      }),

    stickers: (
      at: At,
      wish: { readonly roast?: PlainDate | undefined; readonly order?: string | undefined },
    ) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        let query = trx
          .selectFrom("orders as o")
          .select("o.id")
          .where("o.roastery_id", "=", at.shopId)
          .where("o.waits_for_address", "=", false)
          .where("o.status", "not in", ["draft", "cancelled", "refunded"]);
        if (wish.order) query = query.where("o.number", "=", wish.order);
        else {
          query = query.where(STANDS).where((e) =>
            e.exists(
              e
                .selectFrom("order_item as i")
                .innerJoin("roast as r", "r.id", "i.roast_id")
                .select("i.id")
                .whereRef("i.order_id", "=", "o.id")
                .where("r.roast_on", "=", wish.roast ?? localTime(now, shop.timeZone).day)
                .where("r.roastery_id", "=", at.shopId),
            ),
          );
        }
        const orders = await loadOrders(
          trx,
          now,
          (await query.orderBy("o.pickup_name").execute()).map((r) => r.id),
        );
        const places = await trx
          .selectFrom("roast_order")
          .select(["product_id", "place"])
          .where("roastery_id", "=", at.shopId)
          .execute();
        const own = await trx
          .selectFrom("roastery")
          .select(["sticker_with_address", "legal_name", "legal_address"])
          .where("id", "=", at.shopId)
          .executeTakeFirst();
        return asSystem(trx, async () => {
          const menu = await loadMenu(trx, now, {
            productIds: [
              ...new Set(orders.flatMap((o) => o.items.flatMap((i) => [i.productId, ...coffeesIn(i)]))),
            ],
            everything: true,
          });
          // For a roast only the bags that come out of it, and in the order in which somebody packs them.
          const roastOf =
            wish.order || orders.length === 0
              ? null
              : await trx
                  .selectFrom("order_item as i")
                  .innerJoin("roast as r", "r.id", "i.roast_id")
                  .select("i.id")
                  .where(
                    "i.order_id",
                    "in",
                    orders.map((o) => o.id),
                  )
                  .where("r.roast_on", "=", wish.roast ?? localTime(now, shop.timeZone).day)
                  .execute();
          // Whoever asks for the sticker of one order gets it. For a roast there is none for a bag that has to stay.
          const held = await heldBackIn(trx, wish.order ? [] : orders.map((o) => o.id));
          const inRoast =
            roastOf &&
            new Set(
              roastOf.map((x) => x.id).filter((id) => ![...held.values()].some((all) => all.includes(id))),
            );
          const placeOf = new Map(places.map((p) => [p.product_id, p.place]));
          const byId = new Map(orders.map((o) => [o.id, o]));
          const bags = inPackingOrder(
            orders.flatMap((o) =>
              o.items
                .filter((i) => !inRoast || inRoast.has(i.id))
                .flatMap((i) => bagsOfLine(o.id, nameForShop(o), i)),
            ),
            (id) => placeOf.get(id),
          );
          // Whoever else has a bag on the shelf, or gets one from the same roast: then two people can have the same short name.
          const day = wish.roast ?? orders[0]?.roastOn ?? null;
          const beside = await trx
            .selectFrom("orders as o")
            .select(["o.id", "o.pickup_name", "o.name_for_counter", "o.hides_name", "o.number"])
            .where("o.roastery_id", "=", at.shopId)
            .where("o.fulfillment", "=", "pickup")
            .where((e) =>
              e.or([
                e("o.status", "in", ["roasted", "ready"]),
                ...(day
                  ? [
                      e("o.status", "in", ["placed", "scheduled"]).and(
                        e.exists(
                          e
                            .selectFrom("order_item as i")
                            .innerJoin("roast as r", "r.id", "i.roast_id")
                            .select("i.id")
                            .whereRef("i.order_id", "=", "o.id")
                            .where("r.roast_on", "=", day),
                        ),
                      ),
                    ]
                  : []),
              ]),
            )
            .execute();
          const names = [
            ...orders.map((o) => nameForShop(o)),
            ...beside.filter((o) => !byId.has(o.id)).map(counterNameOf),
          ];
          return {
            shop,
            /** The whole names of everybody whose bag stands beside these. */
            names,
            on: day,
            withAddress: own?.sticker_with_address ?? null,
            address: own?.legal_name && own.legal_address ? `${own.legal_name}, ${own.legal_address}` : null,
            bags: bags.flatMap((bag) => {
              const order = byId.get(bag.orderId);
              const item = order?.items.find((i) => i.id === bag.itemId);
              if (!order || !item) return [];
              const coffee = menu.find((c) => c.id === bag.productId) ?? null;
              const day = dayOfBag(item, order);
              return [
                {
                  order,
                  bag,
                  size: item.madeOf.length === 0 ? item.size : sizeLabel(bag.grams),
                  coffee,
                  roastedOn: day,
                  best: coffee && day ? bestDays(coffee, day) : null,
                  sameName: names.filter((n) => isSame(n, nameForShop(order))).length > 1,
                },
              ];
            }),
          };
        });
      }),

    /** Customers here with a bag of this coffee from this day, for one batch of the roast log. */
    whoGot: (at: At, productId: string, on: PlainDate): Promise<string[]> =>
      read(at, (trx) =>
        asSystem(trx, async () => {
          const rows = await trx
            .selectFrom("order_item as i")
            .innerJoin("orders as o", "o.id", "i.order_id")
            .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
            .select(["o.pickup_name", "o.name_for_counter", "o.hides_name", "o.number"])
            .where("o.roastery_id", "=", at.shopId)
            .where("i.roasted_on", "=", on)
            .where("i.quantity", ">", 0)
            .where(STANDS)
            .where("o.status", "not in", ["draft", "cancelled", "refunded"])
            .where((e) =>
              e.or([
                e("v.product_id", "=", productId),
                e(
                  sql<boolean>`i.made_of @> jsonb_build_array(jsonb_build_object('product_id', ${productId}::text))`,
                  "=",
                  true,
                ),
              ]),
            )
            .orderBy(COUNTER_NAME)
            .execute();
          return rows.map((o) => counterNameOf(o));
        }),
      ),

    /** The names of people and tablets of this shop, for whatever they have done. */
    namesOf: (at: At, userIds: readonly string[]): Promise<ReadonlyMap<string, string>> =>
      read(at, (trx) => asSystem(trx, () => firstNamesOf(trx, userIds))),

    /** Green coffee on its way and what the shop has, without a price: for whoever unloads it. */
    green: (at: At) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const waits = await makeTx(trx, at.who, clock, secrets).numbers.greenOnItsWay(at.shopId);
        const { rows } = await sql<{ id: string; name: string; bag_lb: string }>`
          select * from app_green_we_have(${at.shopId})`.execute(trx);
        const { rows: arrived } = await sql<{
          lot_id: string;
          name: string;
          pounds: string;
          said_by: string | null;
        }>`
          select * from app_green_arrived_on(${at.shopId}, ${today}::date)`.execute(trx);
        const names = await asSystem(trx, () =>
          firstNamesOf(
            trx,
            arrived.map((a) => a.said_by),
          ),
        );
        return {
          today,
          waits,
          lots: rows.map((l) => ({ id: l.id, name: l.name, bagLb: Number(l.bag_lb) })),
          arrivedToday: arrived.map((a) => ({
            lot: a.lot_id,
            name: a.name,
            pounds: Number(a.pounds),
            by: names.get(a.said_by ?? "") ?? null,
          })),
        };
      }),

    /** The shop itself, for a link to one of its pages. */
    shopNow: (at: At) => read(at, (trx, now) => asSystem(trx, () => shopOf(trx, now, at.shopId))),

    /** The short address of the shop, which stands in its code. */
    code: (at: At) =>
      read(
        at,
        async (trx) => {
          const row = await trx
            .selectFrom("roastery")
            .select("link_name")
            .where("id", "=", at.shopId)
            .executeTakeFirst();
          return row?.link_name ?? null;
        },
        "member",
      ),

    /** The cards for the boxes of gifts. Not of one that waits for an address: somebody may still say no. */
    giftCards: (at: At, number: string | null) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        let query = trx
          .selectFrom("orders as o")
          .select("o.id")
          .where("o.roastery_id", "=", at.shopId)
          .where("o.is_gift", "=", true)
          .where("o.waits_for_address", "=", false);
        query = number
          ? query.where("o.number", "=", number).where("o.status", "!=", "draft")
          : query.where("o.status", "in", ["placed", "scheduled", "roasted"]);
        const orders = await loadOrders(
          trx,
          now,
          (await query.orderBy("o.roast_date").orderBy("o.placed_at").execute()).map((r) => r.id),
        );
        const menu = await asSystem(trx, () =>
          loadMenu(trx, now, {
            productIds: [...new Set(orders.flatMap((o) => o.items.map((i) => i.productId)))],
            everything: true,
          }),
        );
        return {
          shop,
          today: localTime(now, shop.timeZone).day,
          cards: orders.flatMap((order) => {
            const [item] = order.items;
            if (!order.gift || !item) return [];
            const day = dayOfBag(item, order);
            const coffee = menu.find((c) => c.id === item.productId);
            return [
              {
                order,
                gift: order.gift,
                item,
                roastedOn: day,
                best: coffee && day ? bestDays(coffee, day) : null,
              },
            ];
          }),
        };
      }),

    orders: (
      at: At,
      o: {
        readonly show: "open" | "today" | "next" | "to_roast" | "waiting" | "to_ship" | "done";
        readonly q: string | null;
        readonly before: string | null;
      },
    ) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const open = await trx
          .selectFrom("orders")
          .select(["id", "number", "status", "fulfillment", "roast_date", "waits_for_address"])
          .where("roastery_id", "=", at.shopId)
          .where("status", "in", [...OPEN])
          .orderBy("roast_date")
          .orderBy("placed_at")
          .execute();
        const next = open.map((x) => x.roast_date).find((d) => d !== null && d > today) ?? null;
        // A gift without an address may move to another roast.
        const waitsForRoast = (x: (typeof open)[number]) =>
          ["placed", "scheduled"].includes(x.status) && !x.waits_for_address;
        const kinds = {
          open,
          today: open.filter((x) => waitsForRoast(x) && x.roast_date === today),
          next: open.filter((x) => waitsForRoast(x) && next !== null && x.roast_date === next),
          to_roast: open.filter((x) => ["placed", "scheduled"].includes(x.status) && x.roast_date !== null),
          waiting: open.filter((x) => x.fulfillment === "pickup" && x.status === "ready"),
          to_ship: open.filter(
            (x) =>
              x.fulfillment === "shipping" &&
              (x.status === "roasted" || (waitsForRoast(x) && x.roast_date === null)),
          ),
        };
        const { to_roast: _, ...counted } = kinds;
        const counts = Object.fromEntries(Object.entries(counted).map(([k, v]) => [k, v.length])) as Record<
          keyof typeof counted,
          number
        >;

        /** What is over, the last one first: somebody can have ordered it weeks ago and picked it up a minute ago. */
        const over = () =>
          asSystem(trx, () =>
            trx
              .selectFrom(
                trx
                  .selectFrom("orders")
                  .select(["id", "number", "status", "placed_at", "created_at"])
                  .where("roastery_id", "=", at.shopId)
                  .where("status", "in", ["shipped", "fulfilled", "expired", "cancelled", "refunded"])
                  .orderBy("placed_at", "desc")
                  .limit(500)
                  .as("o"),
              )
              .select(["o.id", "o.number"])
              .orderBy(STATUS_SINCE, "desc")
              .orderBy("o.number", "desc")
              .execute(),
          );
        /** By a name or a number. */
        const like = async (q: string) => {
          const words = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
          // A gift that waits for an address stands on the lists with the name of whoever gets it.
          const forThem = await asSystem(trx, () =>
            trx
              .selectFrom("gift as g")
              .innerJoin("orders as x", "x.id", "g.order_id")
              .select("x.id")
              .where("x.roastery_id", "=", at.shopId)
              .where("x.waits_for_address", "=", true)
              .where("g.to_name", "ilike", words)
              .execute(),
          );
          const spelled = await trx
            .selectFrom("orders")
            .select(["id", "number"])
            .where("roastery_id", "=", at.shopId)
            .where("status", "!=", "draft")
            .where((e) =>
              e.or([
                e("number", "ilike", words),
                e("pickup_name", "ilike", words),
                e("name_for_counter", "ilike", words),
                e(sql<string>`ship_to ->> 'recipient'`, "ilike", words),
                ...(forThem.length > 0
                  ? [
                      e(
                        "id",
                        "in",
                        forThem.map((g) => g.id),
                      ),
                    ]
                  : []),
              ]),
            )
            .orderBy("placed_at", "desc")
            .orderBy("number", "desc")
            .limit(500)
            .execute();
          // As it is heard: Sean finds Shaun, and Bob finds Robert. What waits comes first, then the newest.
          const heard = /\d/.test(q)
            ? []
            : findByName(
                q,
                await trx
                  .selectFrom("orders")
                  .select(["id", "number"])
                  .select(
                    sql<string>`coalesce(name_for_counter, pickup_name, ship_to ->> 'recipient', '')`.as(
                      "name",
                    ),
                  )
                  .where("roastery_id", "=", at.shopId)
                  .where("status", "!=", "draft")
                  .where((e) =>
                    e.or([
                      e("status", "in", [...OPEN]),
                      e("placed_at", ">", new Date(now.getTime() - HEARD_DAYS * 86_400_000)),
                    ]),
                  )
                  .orderBy(sql`status = any(${sql.val([...OPEN])}::text[])`, "desc")
                  .orderBy("placed_at", "desc")
                  .limit(5_000)
                  .execute(),
                (x) => x.name,
              );
          return [...new Map([...heard, ...spelled].map((x) => [x.id, x])).values()];
        };
        const rows = o.q ? await like(o.q) : o.show === "done" ? await over() : kinds[o.show];
        const start = o.before ? rows.findIndex((r) => r.number === o.before) + 1 : 0;
        const ids = rows.slice(start, start + PAGE).map((r) => r.id);
        const more = rows.length > start + PAGE;
        const found = await lines(trx, now, ids);
        // A café asks for its bags by its own name.
        const cafes =
          o.q && !o.before
            ? findByName(
                o.q,
                await asSystem(trx, () => businessBags(trx, at.shopId, { leavesBy: addDays(today, 30) })),
                (b) => b.company,
              )
            : [];
        return {
          counts,
          today,
          lines: found,
          cafes,
          next: more ? (found.at(-1)?.order.number ?? null) : null,
        };
      }),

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

    /** Four numbers that somebody typed, or the picture on a phone. What waits comes first. */
    codeFound: (at: At, o: { readonly code: string; readonly number: string | null }) =>
      read(at, (trx, now) =>
        asSystem(trx, async () => {
          const rows = await trx
            .selectFrom("orders")
            .select(["id", "status"])
            .where("pickup_code", "=", o.code.trim().toUpperCase())
            .where("status", "!=", "draft")
            // The picture names the order, also one of another shop. Four numbers alone mean this shop. A new bag has the code of the first one,
            // and whoever comes for it may still show the picture of that one.
            .where((e) =>
              o.number
                ? e.or([
                    e("number", "=", o.number.toUpperCase()),
                    e(
                      "replaces_order_id",
                      "in",
                      e
                        .selectFrom("orders as first")
                        .select("first.id")
                        .where("first.number", "=", o.number.toUpperCase()),
                    ),
                  ])
                : e.and([
                    e("roastery_id", "=", at.shopId),
                    e.or([
                      e("status", "in", [...OPEN, "expired"]),
                      e("placed_at", ">", new Date(now.getTime() - CODE_DAYS * 86_400_000)),
                    ]),
                  ]),
            )
            .orderBy("placed_at", "desc")
            .limit(10)
            .execute();
          const found = await lines(
            trx,
            now,
            rows.map((x) => x.id),
          );
          const isOver = (l: LineOnPage) => ["fulfilled", "cancelled", "refunded"].includes(l.order.status);
          return found.sort((a, b) => Number(isOver(a)) - Number(isOver(b)));
        }),
      ),

    boxes: (at: At) =>
      read(at, async (trx, now) => {
        const shop = await asSystem(trx, () => shopOf(trx, now, at.shopId));
        const today = localTime(now, shop.timeZone).day;
        const all = await lines(
          trx,
          now,
          await idsOf(trx, at.shopId, ["placed", "scheduled", "roasted", "ready", "expired"], {
            get: "shipping",
          }),
        );
        const mine = all.filter((l) => isToShip(l) || l.label);
        const stay = await asSystem(trx, () => boxesThatStay(trx, at.shopId));
        const known = new Set(mine.map((l) => l.order.id));
        // Their orders are over, and the label is still on the box.
        mine.push(
          ...(await lines(
            trx,
            now,
            [...stay.keys()].filter((id) => !known.has(id)),
          )),
        );
        return asSystem(trx, async () => {
          const boxes = await trx
            .selectFrom("shipment")
            .selectAll()
            .where("order_id", "in", mine.length > 0 ? mine.map((l) => l.order.id) : [NOBODY])
            .where("status", "in", ["buying", "label"])
            .execute();
          const tx = makeTx(trx, { kind: "system" }, clock, secrets);
          const collect = await trx
            .selectFrom("carrier_pickup")
            .select(["on_date", "boxes"])
            .where("roastery_id", "=", at.shopId)
            .where("on_date", ">=", today)
            .where("cancelled_at", "is", null)
            .orderBy("on_date")
            .limit(1)
            .executeTakeFirst();
          const left = await tx.boxes.postageLeft(mine.map(({ order }) => order.id));
          // Mailed after all, or once more to another address.
          const again = new Map(
            (
              await trx
                .selectFrom("order_event")
                .select(["order_id", "note"])
                .where("order_id", "in", mine.length > 0 ? mine.map((l) => l.order.id) : [NOBODY])
                .where("note", "in", ["ship_instead", "send_again"])
                .orderBy("occurred_at")
                .execute()
            ).map((e) => [e.order_id, e.note]),
          );
          const holidays = await tx.shopping.mailHolidays(today);
          const mailDay = mailTakesIt(localTime(now, shop.timeZone), shop.mailComesAt, holidays);
          const measured = await tx.boxes.sizesOf(at.shopId);
          return {
            sizes: USUAL_BOXES.map((usual) => {
              const own = measured.find((b) => b.upToGrams === usual.upToGrams);
              return { ...(own ?? usual), isOurs: !own };
            }),
            collect: collect ? { on: collect.on_date, boxes: collect.boxes } : null,
            mail: { on: mailDay, at: shop.mailComesAt },
            weighThem:
              (await tx.boxes.correctedSince(
                at.shopId,
                new Date(now.getTime() - OFTEN_WRONG.days * 86_400_000),
              )) >= OFTEN_WRONG.boxes,
            // Nobody waits beside the printer for longer than that.
            labelsWaitSince:
              boxes
                .filter(
                  (b) => b.status === "buying" && now.getTime() - b.created_at.getTime() > LATE_LABEL_MS,
                )
                .map((b) => b.created_at)
                .sort((a, b) => a.getTime() - b.getTime())[0] ?? null,
            boxes: mine.map(({ order: whole, held, stays }) => {
              const why = stay.get(whole.id) ?? null;
              // With two coffees the box goes without the stopped one.
              const order = stays ? whole : { ...whole, items: whole.items.filter((i) => !held.has(i.id)) };
              const box = boxes.find((b) => b.order_id === order.id) ?? null;
              const { grams, ounces } = boxOf(order.items);
              const paid = left.get(order.id) ?? 0;
              const price = boxPrice(order.shop, grams);
              const printedOn = box?.status === "label" ? localTime(box.created_at, shop.timeZone).day : null;
              const hint =
                printedOn && printedOn <= addDays(today, -2)
                  ? ("not_scanned" as const)
                  : order.leavesOn && order.leavesOn < today && !printedOn
                    ? ("late" as const)
                    : again.get(order.id) === "send_again"
                      ? ("new_address" as const)
                      : again.get(order.id) === "ship_instead"
                        ? ("after_all" as const)
                        : null;
              return {
                order,
                hint: why ?? hint,
                stays: whole.items.filter((i) => held.has(i.id)).map((i) => i.name),
                grams: box?.grams ?? grams,
                ounces: box?.grams ? Math.ceil(box.grams / 28.349523125) : ounces,
                cents: order.isTest ? 0 : paid > 0 ? paid : (price?.price ?? 0),
                arrives: price && arrival(mailDay, { min: price.daysMin, max: price.daysMax }, holidays),
                paidBy: (paid > 0 ? "customer" : (order.labelOn ?? order.newBag?.on ?? "roastery")) as
                  | "customer"
                  | "roastery"
                  | "platform",
                status: (box?.status ?? "none") as "none" | "buying" | "label",
                labelUrl: box?.label_url ?? null,
                printedAt: box?.created_at ?? null,
              };
            }),
          };
        });
      }),
  };
}

/**
 * Many shops never tick a bag. What stands on the shelf, is in the mail, or is with its customer, was packed. `ticks`: this shop does tick them. Then a
 * label can come before the bag is in its box.
 */
const wasPacked = (l: LineOnPage, ticks: boolean): BagOnBench["packed"] =>
  ["ready", "expired", "shipped", "fulfilled"].includes(l.order.status) || (l.label && !ticks)
    ? { at: l.readyAt ?? l.order.statusSince, by: null }
    : null;

/** One bag on the packing table. */
export interface BagOnBench extends Omit<BagInOrder, "coffee"> {
  readonly line: LineOnPage;
  readonly coffee: MenuCoffee | null;
  readonly coffeeName: string;
  readonly packed: { readonly at: Date; readonly by: string | null } | null;
  /** Another bag of the same order comes out of another roast, on this day. */
  readonly waitsFor: PlainDate | null;
  /** Or it is here already, with this day on it. */
  readonly alsoFrom: PlainDate | null;
}

function handedOver(
  h:
    | {
        kind: string;
        occurred_at: Date;
        actor_user_id: string | null;
        proof: "name" | "code" | "qr" | "count" | null;
      }
    | undefined,
  names: ReadonlyMap<string, string>,
): LineOnPage["handed"] {
  if (!h) return null;
  return {
    at: h.occurred_at,
    by: h.kind === "handed_over" ? (names.get(h.actor_user_id ?? "") ?? null) : null,
    how: h.kind === "got_it" ? "customer" : h.proof,
  };
}

/** So many of the last roasts say how many orders still come before one closes. */
const USUAL_ROASTS = 8;
/**
 * "About 3 more by then, as on the last eight Thursdays" (roasters 4.11): what was ordered in as many hours before its orders closed. Regular
 * orders are not in it, because they are known already. null: too few roasts to say anything.
 */
async function usualMore(trx: Scoped, roastId: string, now: Date): Promise<number | null> {
  const { rows } = await sql<{ roasts: number; bags: number }>`
    with me as (select * from roast where id = ${roastId}),
    before as (
      select r.id, r.cutoff_at from roast r, me
      where r.roastery_id = me.roastery_id and r.roast_on < me.roast_on and r.status in ('roasted', 'closed')
        and extract(dow from r.roast_on) = extract(dow from me.roast_on)
      order by r.roast_on desc limit ${USUAL_ROASTS})
    select (select count(*)::int from before) as roasts,
      coalesce((select sum(i.quantity)::int from before b join order_item i on i.roast_id = b.id join orders o on o.id = i.order_id, me
        where o.status not in ('draft', 'cancelled', 'refunded') and ${STANDS}
          and o.placed_at > b.cutoff_at - (me.cutoff_at - ${now}::timestamptz) and o.placed_at <= b.cutoff_at
          and not exists (select 1 from subscription_turn t where t.order_id = o.id)), 0) as bags`.execute(
    trx,
  );
  const [r] = rows;
  return r && r.roasts >= USUAL_ROASTS / 2 ? Math.round(r.bags / r.roasts) : null;
}

const NOBODY = "00000000-0000-0000-0000-000000000000";

/** Roasted, or from the shelf, and it has to leave the shop. One that the mail brought back waits until its customer has said where it goes. */
const isToShip = (l: LineOnPage): boolean =>
  l.order.fulfillment === "shipping" &&
  !l.stays &&
  !l.order.cameBack &&
  !l.order.items.some(isAsked) &&
  (l.order.status === "roasted" || (l.order.status === "placed" && l.order.roastId === null));

const bagsIn = (trx: Scoped, roastIds: readonly string[]): Promise<ReadonlyMap<string | null, number>> =>
  asSystem(trx, async () => {
    const rows = await trx
      .selectFrom("order_item as i")
      .innerJoin("orders as o", "o.id", "i.order_id")
      .select((e) => ["i.roast_id", e.fn.sum<number>("i.quantity").as("n")])
      .where("i.roast_id", "in", roastIds.length > 0 ? [...roastIds] : [NOBODY])
      .where(STANDS)
      .where("o.waits_for_address", "=", false)
      .where("o.status", "not in", ["draft", "cancelled", "refunded"])
      .groupBy("i.roast_id")
      .execute();
    return new Map(rows.map((r) => [r.roast_id, Number(r.n)]));
  });

/** Gifts that wait for an address. Their place in the roast is kept, and nobody roasts for them yet. */
async function giftBagsIn(trx: Scoped, roastId: string): Promise<{ name: string; bags: number }[]> {
  const rows = await trx
    .selectFrom("order_item as i")
    .innerJoin("orders as o", "o.id", "i.order_id")
    .select((e) => ["i.name_snapshot as name", e.fn.sum<number>("i.quantity").as("bags")])
    .where("i.roast_id", "=", roastId)
    .where("o.waits_for_address", "=", true)
    .where("o.status", "=", "placed")
    .groupBy("i.name_snapshot")
    .orderBy("i.name_snapshot")
    .execute();
  return rows.map((r) => ({ name: r.name, bags: Number(r.bags) }));
}

const lastTest = async (trx: Scoped, shopId: string): Promise<string | null> => {
  const o = await trx
    .selectFrom("orders")
    .select("number")
    .where("roastery_id", "=", shopId)
    .where("is_test", "=", true)
    .where("is_sample", "=", false)
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return o?.number ?? null;
};

/** What the shop gets, or pays, on its account for these kinds of entries. Positive: it costs the shop. */
export async function costOnShop(
  trx: Scoped,
  orderIds: readonly string[],
  kinds: readonly string[],
): Promise<number> {
  if (orderIds.length === 0) return 0;
  const r = await trx
    .selectFrom("posting as p")
    .innerJoin("journal_entry as j", "j.id", "p.journal_entry_id")
    .innerJoin("account as a", "a.id", "p.account_id")
    .select((e) => e.fn.coalesce(e.fn.sum<number>("p.amount_cents"), e.lit(0)).as("cents"))
    .where("j.order_id", "in", [...orderIds])
    .where("a.code", "=", "roastery_payable")
    .where("j.kind", "in", [...kinds])
    .executeTakeFirstOrThrow();
  return Number(r.cents);
}

/** The same for each of them, so a list asks once. */
export async function costsOnShop(
  trx: Scoped,
  orderIds: readonly string[],
  kinds: readonly string[],
): Promise<ReadonlyMap<string | null, number>> {
  if (orderIds.length === 0) return new Map();
  const rows = await trx
    .selectFrom("posting as p")
    .innerJoin("journal_entry as j", "j.id", "p.journal_entry_id")
    .innerJoin("account as a", "a.id", "p.account_id")
    .select((e) => ["j.order_id", e.fn.sum<number>("p.amount_cents").as("cents")])
    .where("j.order_id", "in", [...orderIds])
    .where("a.code", "=", "roastery_payable")
    .where("j.kind", "in", [...kinds])
    .groupBy("j.order_id")
    .execute();
  return new Map(rows.map((r) => [r.order_id, Number(r.cents)]));
}

const firstOf = (name: string | null): string => (name ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";

export async function firstNamesOf(
  trx: Scoped,
  userIds: readonly (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((x): x is string => x !== null))];
  if (ids.length === 0) return new Map();
  const rows = await trx
    .selectFrom("auth_user")
    .select(["id", "name", "email"])
    .where("id", "in", ids)
    .execute();
  // A tablet of the shop has no first name. It has a place.
  const devices = await trx
    .selectFrom("shop_device")
    .select(["user_id", "kind", "place", "number"])
    .where("user_id", "in", ids)
    .execute();
  return new Map(
    rows.map((r) => {
      const device = devices.find((d) => d.user_id === r.id);
      return [
        r.id,
        device ? deviceName(device) : r.name.trim().split(/\s+/)[0] || (r.email.split("@")[0] ?? ""),
      ];
    }),
  );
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
  const zone = shop.timeZone;
  const today = localTime(now, zone).day;
  const tx = makeTx(trx, { kind: "system" }, clock, secrets);

  const row = await trx
    .selectFrom("orders as o")
    .innerJoin("roastery as r", "r.id", "o.roastery_id")
    .leftJoin("orders as first", "first.id", "o.replaces_order_id")
    .select(["o.fulfilled_at", "o.fee_bps", "r.pickup_proof", "first.number as first_number"])
    .where("o.id", "=", order.id)
    .executeTakeFirstOrThrow();
  const events = await trx
    .selectFrom("order_event")
    .select(["kind", "occurred_at", "actor_kind", "actor_user_id", "proof", "note"])
    .where("order_id", "=", order.id)
    .orderBy("occurred_at")
    .orderBy("id")
    .execute();
  const names = await firstNamesOf(
    trx,
    events.filter((e) => e.actor_kind === "roastery_member").map((e) => e.actor_user_id),
  );
  /**
   * Who did not like a coffee is nobody's business but theirs, and the shop gets it only as a total (docs/PROBLEMS.md, part 9). The money and the answer
   * come in the same moment, and would give it away.
   */
  const isTheirs = (e: { readonly note: string | null }) =>
    e.note !== null && e.note in HANDLING && !SHOP_SEES.includes(e.note as ProblemKind);
  const hidden = new Set(events.filter(isTheirs).map((e) => e.occurred_at.getTime()));
  /** Begun, and not told to the end. */
  const unfinished = await trx
    .selectFrom("problem_report")
    .select(["reason", "created_at"])
    .where("order_id", "=", order.id)
    .where((e) => e.or([e("status", "in", [...NOT_TOLD_YET]), e("closed_because", "=", NEVER_TOLD)]))
    .execute();
  const isUnfinished = (e: (typeof events)[number]) =>
    e.kind === "problem_reported" &&
    unfinished.some((r) => r.reason === e.note && r.created_at.getTime() === e.occurred_at.getTime());
  const said = events.filter(
    (e) =>
      !isTheirs(e) &&
      !isUnfinished(e) &&
      !(["problem_decided", "refunded"].includes(e.kind) && hidden.has(e.occurred_at.getTime())),
  );
  const box = await trx
    .selectFrom("shipment")
    .selectAll()
    .where("order_id", "=", order.id)
    .where("status", "!=", "cancelled")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const choice = await trx
    .selectFrom("order_choice")
    .select(["kind", "answer_by", "chosen", "default_option"])
    .where("order_id", "=", order.id)
    .where("chosen", "is distinct from", "outdated")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const problems = await trx
    .selectFrom("problem_report")
    .select(["id", "reason", "status"])
    .where("order_id", "=", order.id)
    .where("reason", "in", SHOP_SEES)
    .where("status", "not in", [...NOT_TOLD_YET])
    .where("closed_because", "is distinct from", NEVER_TOLD)
    .orderBy("created_at")
    .execute();
  const newBags = await trx
    .selectFrom("orders as n")
    .select(["n.number", NEW_BAG_STATE.as("state")])
    .where("n.replaces_order_id", "=", order.id)
    .where("n.status", "!=", "draft")
    .orderBy("n.number")
    .execute();
  const talk = await trx
    .selectFrom("support_message as m")
    .innerJoin("support_thread as t", "t.id", "m.thread_id")
    .select(["m.author", "m.body", "m.created_at"])
    .where("t.order_id", "=", order.id)
    .orderBy("m.created_at")
    .execute();
  const shelf =
    order.status === "ready"
      ? await trx
          .selectFrom("orders")
          .select(["number", "pickup_name", "name_for_counter", "hides_name"])
          .where("roastery_id", "=", shop.id)
          .where("status", "=", "ready")
          .where("hides_name", "=", false)
          .where("id", "!=", order.id)
          .execute()
      : [];
  const menu: MenuCoffee[] = await loadMenu(trx, now, {
    productIds: [...new Set(order.items.map((i) => i.productId))],
    everything: true,
  });

  const bounced = await trx
    .selectFrom("message_sent")
    .select("id")
    .where("order_id", "=", order.id)
    .where("bounced_at", "is not", null)
    // The letter to a friend is not the one to the customer.
    .where("template", "not like", "gift_%")
    .limit(1)
    .executeTakeFirst();

  const allowed = allowedActions(order, "roastery", now);
  const steps = allowed.flatMap((a) => SHOP_STEPS[a] ?? []);
  if (order.fulfillment === "pickup" && allowed.includes("none_left")) steps.push("bag_wrong");
  const closed = order.changeUntil === null || order.changeUntil <= now;
  // The mail brought it back, and it goes out once more. The first label has done its work.
  const isSentAgain = box?.status === "returned" && !order.cameBack;
  if (
    order.fulfillment === "shipping" &&
    // An owner who tries it out does not wait for the day of the roast.
    (closed || (order.isTest && order.status === "roasted")) &&
    ["placed", "scheduled", "roasted", "ready", "expired"].includes(order.status) &&
    // Asked for, and USPS is making it: the same page shows it as soon as it is there.
    (!box || box.status === "buying" || isSentAgain)
  )
    steps.push("print_label");
  if (box?.status === "label") steps.push("cancel_label");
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
  const can = steps.filter((s) => !not.includes(s));

  const label = await costOnShop(trx, [order.id], ["label", "label_cancelled"]);
  const back = order.newBag ? -(await costOnShop(trx, [order.id], ["new_bag"])) : 0;
  const mayMoney = at.role !== "staff";
  const undone = order.newBag
    ? 0
    : Number(
        (
          await trx
            .selectFrom("refund")
            .select(
              sql<string>`coalesce(sum(coffee_cents - fee_back_cents - card_fee_back_cents), 0)`.as("cents"),
            )
            .where("order_id", "=", order.id)
            .where("undoes_sale", "=", true)
            .executeTakeFirstOrThrow()
        ).cents,
      );
  const receive = order.newBag
    ? back - label
    : order.coffee - order.commission - order.cardFee - label - undone;
  const next = menu[0] ? nextRoastOf(menu[0]) : null;
  const nextOther =
    menu[0]?.roasts.find((r) => r.id !== order.roastId) ?? (next?.id !== order.roastId ? next : null);
  const released = order.releasedAt ? localTime(order.releasedAt, zone).day : null;
  const expected = order.releasedAt
    ? null
    : (order.holdUntil ?? order.arrives?.from ?? order.roastOn ?? today);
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
  return {
    ...line,
    atBankSince: dispute?.created_at ?? null,
    neighbor:
      order.status === "ready" || order.status === "expired" ? await neighborOf(trx, order, today) : null,
    today,
    now,
    name: nameForShop(order),
    can,
    needsCode: row.pickup_proof === "code",
    emailFails: bounced !== undefined,
    undoUntil:
      order.status === "fulfilled" && order.fulfillment === "pickup" && allowed.includes("undo_hand_over")
        ? new Date(order.statusSince.getTime() + UNDO_MINUTES * 60_000)
        : null,
    keptUntil:
      order.status === "expired"
        ? addDays(localTime(order.statusSince, zone).day, KEEP_AFTER_HOLD_DAYS)
        : null,
    arrives:
      order.arrives ??
      (order.fulfillment === "shipping" && order.leavesOn
        ? await arrivesAt(tx, order, order.leavesOn)
        : null),
    items: order.items.map((i) => ({
      item: i,
      coffee: menu.find((c) => c.id === i.productId) ?? null,
      stopped: line.held.has(i.id),
    })),
    history: said.map((e) => ({
      what: e.kind,
      at: e.occurred_at,
      by:
        e.actor_kind === "roastery_member"
          ? (names.get(e.actor_user_id ?? "") ?? "the shop")
          : e.actor_kind === "customer"
            ? "customer"
            : null,
      proof: e.proof,
      note: e.note,
    })),
    money: mayMoney
      ? {
          coffee: order.coffee,
          commission: order.commission,
          commissionBps: row.fee_bps,
          because: order.newBag
            ? ("new_bag" as const)
            : order.acquisition === "roastery"
              ? ("own" as const)
              : order.orderSeq,
          cardFee: order.cardFee,
          label,
          back: undone,
          receive,
          ours: order.ours,
          paidOn: released ? payoutDay(released) : expected ? payoutDay(expected) : null,
        }
      : null,
    box: box
      ? {
          status: box.status as Exclude<typeof box.status, "cancelled">,
          tracking: box.tracking_number,
          labelUrl: box.label_url,
          printedAt: box.status === "buying" ? null : box.created_at,
          news: box.last_news,
          expectedOn: box.expected_on,
          grams: box.grams ?? 0,
        }
      : null,
    choice: choice
      ? {
          kind: choice.kind,
          answerBy: choice.answer_by,
          withoutAnswer: choice.default_option,
          chosen: choice.chosen,
        }
      : null,
    next: nextOther ? { on: nextOther.roastOn, pickupFrom: nextOther.pickupFrom } : null,
    problems: problems.map((p) => ({
      id: p.id,
      kind: p.reason as ProblemKind,
      status: p.status as ReportStatus,
    })),
    talk: talk.map((t) => ({ author: t.author, body: t.body, at: t.created_at })),
    regular: (await regularBehind(trx, { orderId: order.id }))?.everyWeeks ?? null,
    replaces: row.first_number,
    newBags: newBags.map((n) => n.number),
    stop: line.held.size > 0 ? await stopOf(trx, tx, order.id) : null,
    // One that was stopped as well counts for nothing if the next one comes.
    newBagState: (newBags.findLast((n) => n.state !== "off") ?? newBags.at(-1))?.state ?? null,
    sameName: shelf.map(counterNameOf).filter((name) => firstOf(name) === firstOf(order.counterName)),
    postage: postageShown(order),
  };
}
