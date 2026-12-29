import {
  addDays,
  allowedActions,
  arrival,
  arrivesAt,
  atLocal,
  type BagInOrder,
  bagsOfLine,
  batchesFor,
  bestDays,
  boxOf,
  boxPrice,
  type Clock,
  canSellAgain,
  coffeesIn,
  deviceName,
  type EveryWeeks,
  findByName,
  type GetsThere,
  inPackingOrder,
  KEEP_AFTER_HOLD_DAYS,
  LOSS_OF_LEVEL_BPS,
  type LossRange,
  localTime,
  type MenuCoffee,
  mailTakesIt,
  NotFound,
  nameForShop,
  newTimes,
  nextRoastOf,
  nobodysBag,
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
  UNDO_MINUTES,
  USUAL_BOXES,
  type Who,
  windowsOn,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu, loadShops } from "../menu";
import { STOP_COUNTS } from "../open-matters";
import type { Role } from "../people";
import { asSystem } from "../roles";
import { counterNameOf, loadOrders, partsFrom } from "../stores/orders";
import { mustWorkAt } from "../stores/shops";
import { roleFor } from "../team-role";
import { makeTx } from "../unit";
import { type BatchOnBench, benchOf, packedBags } from "./bench";
import { regularBagsIn, regularBehind, regularsBehind } from "./regular";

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

export interface LineOnPage {
  readonly order: OrderRecord;
  readonly label: boolean;
  readonly asks: boolean;
  readonly stopped: boolean;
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
export interface Places {
  readonly website: number;
  readonly wholesale: number;
  readonly shelf: number;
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
}
export interface PlannedCoffee {
  readonly id: string;
  readonly name: string;
  readonly orders: number;
  readonly bags: number;
  readonly hereGrams: number;
  readonly extra: Places;
  /** For businesses that order here, in bags of five pounds. */
  readonly businessGrams: number;
  /** A blend for one business. It is no coffee of the shop, so nobody can add bags of it or weigh it. */
  readonly isBlend: boolean;
  readonly lastTime: Places | null;
  readonly grams: number;
  readonly lossBps: number;
  readonly lossKnown: boolean;
  readonly greenGrams: number;
  readonly batches: {
    readonly count: number;
    readonly eachGrams: number;
    readonly extraGrams: number;
  } | null;
  readonly madeOf: readonly { readonly name: string; readonly shareBps: number }[];
  readonly roasted: boolean;
  readonly stepGrams: number;
  /** null: a blend for one business. */
  readonly coffee: MenuCoffee | null;
}
/** A coffee of the plan, with everything that has happened to it already. */
export interface CoffeeAtWork extends PlannedCoffee {
  readonly done: readonly BatchOnBench[];
  readonly range: LossRange | null;
  /** Sold out for this roast only. */
  readonly without: boolean;
}

const GRAMS_PER_POUND = 453.59237;
/** One more on a plus button is one more of the smallest bag they sell. */
const smallestBag = (c: MenuCoffee): number =>
  Math.min(...c.sizes.flatMap((s) => (s.grams ? [s.grams] : [])), 454);
const NOTHING: Places = { website: 0, wholesale: 0, shelf: 0 };
const OPEN: readonly OrderStatus[] = ["placed", "scheduled", "roasted", "ready"];
const PAGE = 20;
/** So far back somebody is found by the sound of a name. */
const HEARD_DAYS = 60;
/** A bag that belongs to nobody any more is looked for so far back. */
const LEFT_DAYS = 60;
/** So long somebody waits beside the printer. After that the page says that labels do not work right now. */
const LATE_LABEL_MS = 60_000;
/** A code of an order that is over is known for so long. */
const CODE_DAYS = 30;

export function makeWorkPages({ database, clock, secrets }: WorkPageDeps) {
  /** As the person, after the database said that they work there. */
  const read = <T>(at: At, work: (trx: Scoped, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId);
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
      const stopped = await trx
        .selectFrom("batch_stop_order as b")
        .innerJoin("batch_stop as s", "s.id", "b.batch_stop_id")
        .select("b.order_id")
        .where("b.order_id", "in", [...ids])
        .where(sql<boolean>`(s.reopened_at is null or ${STOP_COUNTS})`)
        .execute();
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
          wasBoxed: order.fulfillment === "pickup" && labels.some((l) => l.order_id === order.id),
          asks: choices.some((c) => c.order_id === order.id),
          stopped: stopped.some((s) => s.order_id === order.id),
          readyAt: ready.find((r) => r.id === order.id)?.ready_at ?? null,
          coffees,
          everyWeeks: regular.get(order.id) ?? null,
          friend: friends.some((f) => f.order_id === order.id),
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

  /** How much of what goes into this roast. What only the team knows is read as the person who asks. */
  async function planned(
    trx: Scoped,
    now: Date,
    shopId: string,
    roastId: string,
  ): Promise<{ readonly coffees: PlannedCoffee[]; readonly machine: Machine | null }> {
    const machine = await machineOf(trx, shopId);
    const extra = await trx
      .selectFrom("roast_extra_line")
      .select(["product_id", "place", "grams"])
      .where("roast_id", "=", roastId)
      .execute();
    const losses = await trx
      .selectFrom("coffee_loss")
      .select(["product_id", "loss_bps"])
      .where("roastery_id", "=", shopId)
      .execute();
    const made = await trx
      .selectFrom("coffee_made_of as m")
      .innerJoin("green_lot as g", "g.id", "m.green_lot_id")
      .select(["m.product_id", "m.share_bps", "g.name"])
      .where("m.roastery_id", "=", shopId)
      .orderBy("m.share_bps", "desc")
      .execute();
    return asSystem(trx, async () => {
      const sold = await trx
        .selectFrom("order_item as i")
        .innerJoin("orders as o", "o.id", "i.order_id")
        .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
        .select(["v.product_id", "i.order_id", "i.quantity", "i.grams", "i.roasted_on", "i.made_of"])
        .where("i.roast_id", "=", roastId)
        // Nobody knows yet whether this bag is in it.
        .where("o.waits_for_address", "=", false)
        .where("o.status", "in", [
          "placed",
          "scheduled",
          "roasted",
          "ready",
          "shipped",
          "fulfilled",
          "expired",
        ])
        .where("o.is_test", "=", false)
        .execute();
      // Nobody roasts a set. The plan says how much of each coffee in it.
      const items = sold.flatMap((i) => {
        const parts = partsFrom(i.made_of);
        return parts.length === 0
          ? [i]
          : parts.map((p) => ({ ...i, product_id: p.productId, grams: p.grams }));
      });
      const business = await trx
        .selectFrom("wholesale_order_line as l")
        .innerJoin("wholesale_order as o", "o.id", "l.order_id")
        .select(["l.product_id", "l.coffee_id", "l.name", "l.bags", "l.grams"])
        .where("o.roast_id", "=", roastId)
        .where("o.status", "in", ["placed", "out"])
        .execute();
      const gramsOf = (rows: readonly { readonly bags: number; readonly grams: number }[]) =>
        rows.reduce((n, l) => n + l.bags * l.grams, 0);
      const before = await trx
        .selectFrom("roast as r")
        .innerJoin("roast as me", (j) => j.on("me.id", "=", roastId))
        .innerJoin("roast_extra_line as x", "x.roast_id", "r.id")
        .select("r.id")
        .whereRef("r.roastery_id", "=", "me.roastery_id")
        .whereRef("r.roast_on", "<", "me.roast_on")
        .orderBy("r.roast_on", "desc")
        .limit(1)
        .executeTakeFirst();
      const last = before
        ? await trx
            .selectFrom("roast_extra_line")
            .select(["product_id", "place", "grams"])
            .where("roast_id", "=", before.id)
            .execute()
        : [];
      const ids = [
        ...new Set([
          ...items.map((i) => i.product_id),
          ...extra.map((x) => x.product_id),
          ...business.flatMap((l) => (l.product_id ? [l.product_id] : [])),
        ]),
      ];
      const menu = await loadMenu(trx, now, { productIds: ids, everything: true });
      const greenFor = (grams: number, lossBps: number) => {
        const greenGrams = Math.round(grams / (1 - lossBps / 10_000));
        const b = machine
          ? batchesFor(greenGrams / GRAMS_PER_POUND, machine.largestLb, machine.smallestLb)
          : null;
        return {
          greenGrams,
          batches: b && {
            count: b.count,
            eachGrams: Math.round(b.eachLb * GRAMS_PER_POUND),
            extraGrams: Math.round(b.extraLb * GRAMS_PER_POUND * (1 - lossBps / 10_000)),
          },
        };
      };
      const coffees = menu.map((c): PlannedCoffee => {
        const mine = items.filter((i) => i.product_id === c.id);
        const places = placesOf(extra.filter((x) => x.product_id === c.id));
        const hereGrams = mine.reduce((n, i) => n + (i.grams ?? 0) * i.quantity, 0);
        const businessGrams = gramsOf(business.filter((l) => l.product_id === c.id));
        const grams = hereGrams + businessGrams + places.website + places.wholesale + places.shelf;
        const known = losses.find((l) => l.product_id === c.id)?.loss_bps;
        const lossBps = known ?? LOSS_OF_LEVEL_BPS[c.roastLevel ?? "medium"];
        return {
          id: c.id,
          name: c.name,
          orders: new Set(mine.map((i) => i.order_id)).size,
          bags: mine.reduce((n, i) => n + i.quantity, 0),
          hereGrams,
          extra: places,
          businessGrams,
          isBlend: false,
          lastTime: before ? placesOf(last.filter((x) => x.product_id === c.id)) : null,
          grams,
          lossBps,
          lossKnown: known !== undefined,
          ...greenFor(grams, lossBps),
          madeOf: made
            .filter((m) => m.product_id === c.id)
            .map((m) => ({ name: m.name, shareBps: m.share_bps })),
          roasted: mine.length > 0 && mine.every((i) => i.roasted_on !== null),
          stepGrams: smallestBag(c),
          coffee: c,
        };
      });
      const blends = new Map(business.filter((l) => l.product_id === null).map((l) => [l.coffee_id, l.name]));
      for (const [id, name] of blends) {
        const grams = gramsOf(business.filter((l) => l.coffee_id === id));
        coffees.push({
          id,
          name,
          orders: 0,
          bags: 0,
          hereGrams: 0,
          extra: NOTHING,
          businessGrams: grams,
          isBlend: true,
          lastTime: null,
          grams,
          lossBps: LOSS_OF_LEVEL_BPS.medium,
          lossKnown: false,
          ...greenFor(grams, LOSS_OF_LEVEL_BPS.medium),
          madeOf: [],
          roasted: false,
          stepGrams: 454,
          coffee: null,
        });
      }
      return { coffees: coffees.sort((a, b) => b.grams - a.grams || a.name.localeCompare(b.name)), machine };
    });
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
      .selectFrom("wholesale_order_line")
      .select(["order_id", "name", "bags"])
      .where("order_id", "in", rows.length > 0 ? rows.map((r) => r.id) : [NOBODY])
      .orderBy("id")
      .execute();
    return rows.map((r) => ({
      number: r.number,
      company: r.company,
      lines: all.filter((l) => l.order_id === r.id).map((l) => ({ name: l.name, bags: l.bags })),
      grind: r.grind,
      getsThere: r.gets_there,
      goesOutOn: r.goes_out_on,
      isOut: r.status === "out",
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
        .where("o.is_test", "=", false)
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
            ? { role: at.role, sees_review: at.role === "accountant" }
            : await trx
                .selectFrom("roastery_member")
                .select("sees_review")
                .where("roastery_id", "=", at.shopId)
                .where("user_id", "=", userId)
                .executeTakeFirst()
                .then((m) => m && { role: at.role, sees_review: m.sees_review });
        if (!member) throw new NotFound("roastery");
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
            role: member.role,
            seesReview: member.sees_review,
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
            .where("is_test", "=", false)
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
          const plan = l.order.isTest ? null : planOf(l.order, now);
          const state = plan ? overdue(plan, hours, now) : "on_time";
          if (!plan || state === "on_time") return [];
          const waits = l.order.status !== "roasted";
          const what = state === "ask_shop" ? "roast" : l.order.fulfillment === "pickup" ? "ready" : "box";
          return [
            {
              ...l,
              what: (waits && what !== "roast" && l.order.roastId ? "roast" : what) as
                | "roast"
                | "ready"
                | "box",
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
            .select(["r.id", "r.reason", "q.answer_by", "o.pickup_name"])
            .where("q.roastery_id", "=", at.shopId)
            .where("q.answer", "is", null)
            .orderBy("q.answer_by")
            .execute(),
        );
        const newest = await trx
          .selectFrom("orders")
          .select("number")
          .where("roastery_id", "=", at.shopId)
          .where("is_test", "=", false)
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
        const real = all.filter((l) => !l.order.isTest);
        // A shop can close at noon and open again. The shelf is counted before the last time.
        const closes = shop.pickup ? Math.max(0, ...windowsOn(shop, today).map((x) => x.closes)) : 0;
        const countedAt = counter.shelf_counted_at;
        const countedToday = countedAt !== null && localTime(countedAt, shop.timeZone).day === today;
        const counters = countedToday
          ? await asSystem(trx, () => firstNamesOf(trx, [counter.shelf_counted_by]))
          : null;
        const shelf = (l: LineOnPage) => l.order.roastId === null && ["placed"].includes(l.order.status);
        const left = await trx
          .selectFrom("orders")
          .select("id")
          .where("roastery_id", "=", at.shopId)
          .where("fulfillment", "=", "pickup")
          .where("status", "in", ["cancelled", "refunded", "expired"])
          .where("fulfilled_at", "is", null)
          .where("off_shelf_at", "is", null)
          .where("ready_at", ">", new Date(now.getTime() - LEFT_DAYS * 86_400_000))
          .orderBy("ready_at")
          .execute();
        const leftThere = await lines(
          trx,
          now,
          left.map((x) => x.id),
        );
        return {
          today,
          fresh: !newest && !forBusiness,
          newest: newest?.number ?? null,
          sound: bell?.enabled ?? true,
          needsCode: counter.pickup_proof === "code",
          offShelf: leftThere.flatMap((l) => {
            const because = nobodysBag(l.order, now);
            return because
              ? [
                  {
                    ...l,
                    because,
                    sellable: l.stopped
                      ? 0
                      : canSellAgain(l.order, today).reduce((n, i) => n + i.quantity, 0),
                  },
                ]
              : [];
          }),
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
          testOrder: all.find((l) => l.order.isTest)?.order.number ?? (await lastTest(trx, at.shopId)),
          late,
          newTimes: late.some((l) => l.what === "ready") ? newTimes(shop, now) : [],
          questions: questions.map((q) => ({
            id: q.id,
            name: q.pickup_name ?? "",
            kind: q.reason as ProblemKind,
            answerBy: q.answer_by,
          })),
          roast: ofToday && (await briefOf(trx, now, at.shopId, ofToday)),
          toSetAside: real.filter(
            (l) =>
              l.order.fulfillment === "pickup" && (l.order.status === "roasted" || shelf(l)) && !l.stopped,
          ),
          pickups: real.filter(
            (l) =>
              l.order.fulfillment === "pickup" &&
              (l.order.status === "ready" ||
                (l.order.status === "expired" &&
                  addDays(localTime(l.order.statusSince, shop.timeZone).day, KEEP_AFTER_HOLD_DAYS) >= today)),
          ),
          toShip: real.filter((l) => isToShip(l) && !l.order.cameBack),
          forBusinesses: await asSystem(trx, () => businessBags(trx, at.shopId, { leavesBy: today })),
          cameBack: real.filter((l) => l.order.cameBack === true),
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
              .where("o.is_test", "=", false)
              .where((e) =>
                e.exists(
                  e
                    .selectFrom("order_item as i")
                    .select("i.id")
                    .whereRef("i.order_id", "=", "o.id")
                    .where("i.roast_id", "=", r.id),
                ),
              )
              .orderBy("o.pickup_name")
              .execute()
          ).map((x) => x.id),
        );
        const roastIds = await asSystem(trx, () =>
          trx
            .selectFrom("order_item")
            .select(["id", "roast_id"])
            .where("order_id", "in", inIt.length > 0 ? inIt.map((l) => l.order.id) : [NOBODY])
            .execute(),
        );
        const inRoast = new Set(roastIds.filter((x) => x.roast_id === r.id).map((x) => x.id));
        const movedBefore = await asSystem(trx, () =>
          trx
            .selectFrom("order_choice")
            .select((e) => e.fn.count<number>("order_id").distinct().as("n"))
            .where("order_id", "in", inIt.length > 0 ? inIt.map((l) => l.order.id) : [NOBODY])
            .where("kind", "=", "moved")
            .executeTakeFirstOrThrow(),
        );
        const undoUntil = r.roasted_at ? new Date(r.roasted_at.getTime() + UNDO_MINUTES * 60_000) : null;
        const later = around.filter((x) => x.roast_on > r.roast_on);
        const shown = around.filter((x) => x.roast_on >= today || x.id === r.id).slice(0, 8);
        const bagsOn = await bagsIn(
          trx,
          shown.map((x) => x.id),
        );
        const regular = await asSystem(trx, () => regularBagsIn(trx, r.id));
        const gifts = await asSystem(trx, () => giftBagsIn(trx, r.id));
        const bench = await benchOf(trx, at.shopId, { id: r.id, on: r.roast_on, timeZone: shop.timeZone });
        // As they roast it. What nobody has sorted yet comes in the order of the plan: the largest first.
        const plan = brief.plan
          .map((c, i) => ({ c, place: bench.places.get(c.id) ?? 1000 + i }))
          .sort((a, b) => a.place - b.place)
          .map(
            ({ c }): CoffeeAtWork => ({
              ...c,
              done: bench.batches.get(c.id) ?? [],
              range: bench.ranges.get(c.id) ?? null,
              without: bench.without.has(c.id),
            }),
          );
        const placeOf = new Map(plan.map((c, i) => [c.id, i]));
        const bags = inPackingOrder(
          inIt.flatMap((l) =>
            l.order.items
              .filter((i) => inRoast.has(i.id))
              .flatMap((i) => bagsOfLine(l.order.id, nameForShop(l.order), i)),
          ),
          (id) => placeOf.get(id),
        );
        const packed = await packedBags(trx, [...new Set(bags.map((b) => b.itemId))]);
        const doers = await asSystem(trx, () =>
          firstNamesOf(trx, [
            ...plan.flatMap((c) => c.done.map((b) => b.by)),
            ...[...packed.values()].map((p) => p.by),
          ]),
        );
        const planned = new Set(brief.plan.map((c) => c.id));
        const others = await asSystem(trx, () => loadMenu(trx, now, { roasteryIds: [at.shopId] }));
        const byId = new Map(inIt.map((l) => [l.order.id, l]));
        return {
          ...brief,
          plan,
          minutes:
            brief.batches && bench.batchesAnHour
              ? Math.round((brief.batches / bench.batchesAnHour) * 60)
              : null,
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
                    packed: packed.get(`${b.itemId}:${b.bag}`) ?? null,
                  },
                ]
              : [];
          }),
          nameOf: (userId: string): string | null => doers.get(userId) ?? null,
          addable: others
            .filter((c) => c.kind === "coffee" && !planned.has(c.id))
            .map((c) => ({ id: c.id, name: c.name, stepGrams: smallestBag(c) })),
          today,
          pickupFrom: r.pickup_from,
          roastedAt: r.roasted_at,
          undoUntil: undoUntil && undoUntil > now ? undoUntil : null,
          movedFrom: r.moved_from,
          pack: inIt.flatMap((l) =>
            l.order.items
              .filter((i) => inRoast.has(i.id))
              .map((i) => ({ order: l.order, item: i, roasted: i.roastedOn !== null })),
          ),
          toSetAside: inIt
            .filter((l) => l.order.fulfillment === "pickup" && l.order.status === "roasted")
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
          query = query.where("o.is_test", "=", false).where((e) =>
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
          const inRoast = roastOf && new Set(roastOf.map((x) => x.id));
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
          const names = orders.map((o) => nameForShop(o).toLowerCase());
          return {
            shop,
            on: wish.roast ?? orders[0]?.roastOn ?? null,
            withAddress: own?.sticker_with_address ?? null,
            address: own?.legal_name && own.legal_address ? `${own.legal_name}, ${own.legal_address}` : null,
            bags: bags.flatMap((bag) => {
              const order = byId.get(bag.orderId);
              const item = order?.items.find((i) => i.id === bag.itemId);
              if (!order || !item) return [];
              const coffee = menu.find((c) => c.id === bag.productId) ?? null;
              const day = item.roastedOn ?? order.roastOn;
              return [
                {
                  order,
                  bag,
                  size: item.madeOf.length === 0 ? item.size : sizeLabel(bag.grams),
                  coffee,
                  roastedOn: day,
                  best: coffee && day ? bestDays(coffee, day) : null,
                  sameName: names.filter((n) => n === nameForShop(order).toLowerCase()).length > 1,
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
            .where("o.is_test", "=", false)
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
            .orderBy("o.pickup_name")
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
      read(at, async (trx) => {
        const row = await trx
          .selectFrom("roastery")
          .select("link_name")
          .where("id", "=", at.shopId)
          .executeTakeFirst();
        return row?.link_name ?? null;
      }),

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
            const day = item.roastedOn ?? order.roastOn;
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
        readonly show: "open" | "today" | "next" | "waiting" | "to_ship" | "done";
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
          waiting: open.filter((x) => x.fulfillment === "pickup" && x.status === "ready"),
          to_ship: open.filter(
            (x) =>
              x.fulfillment === "shipping" &&
              (x.status === "roasted" || (waitsForRoast(x) && x.roast_date === null)),
          ),
        };
        const counts = Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, v.length])) as Record<
          keyof typeof kinds,
          number
        >;

        let ids: string[];
        let more = false;
        if (o.q || o.show === "done") {
          const words = `%${(o.q ?? "").replace(/[%_\\]/g, "\\$&")}%`;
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
          let query = trx
            .selectFrom("orders")
            .select(["id", "number"])
            .where("roastery_id", "=", at.shopId)
            .where("status", "!=", "draft")
            .orderBy("placed_at", "desc")
            .orderBy("number", "desc");
          query = o.q
            ? query.where((e) =>
                e.or([
                  e("number", "ilike", words),
                  e("pickup_name", "ilike", words),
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
            : query.where("status", "in", ["shipped", "fulfilled", "expired", "cancelled", "refunded"]);
          const spelled = await query.limit(500).execute();
          // As it is heard: Sean finds Shaun, and Bob finds Robert. What waits comes first, then the newest.
          const heard =
            o.q && !/\d/.test(o.q)
              ? findByName(
                  o.q,
                  await trx
                    .selectFrom("orders")
                    .select(["id", "number"])
                    .select(sql<string>`coalesce(pickup_name, ship_to ->> 'recipient', '')`.as("name"))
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
                )
              : [];
          const rows = [...new Map([...heard, ...spelled].map((x) => [x.id, x])).values()];
          const start = o.before ? rows.findIndex((r) => r.number === o.before) + 1 : 0;
          ids = rows.slice(start, start + PAGE).map((r) => r.id);
          more = rows.length > start + PAGE;
        } else {
          const rows = kinds[o.show];
          const start = o.before ? rows.findIndex((r) => r.number === o.before) + 1 : 0;
          ids = rows.slice(start, start + PAGE).map((r) => r.id);
          more = rows.length > start + PAGE;
        }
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
            // The picture names the order, also one of another shop. Four numbers alone mean this shop.
            .where((e) =>
              o.number
                ? e("number", "=", o.number.toUpperCase())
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
        const mine = all.filter((l) => !l.order.isTest && (isToShip(l) || l.label));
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
            boxes: mine.map(({ order }) => {
              const box = boxes.find((b) => b.order_id === order.id) ?? null;
              const { grams, ounces } = boxOf(order.items);
              const paid = left.get(order.id) ?? 0;
              const price = boxPrice(order.shop, grams);
              const printedOn = box?.status === "label" ? localTime(box.created_at, shop.timeZone).day : null;
              const hint =
                printedOn && printedOn <= addDays(today, -2)
                  ? "not_scanned"
                  : order.leavesOn && order.leavesOn < today && !printedOn
                    ? "late"
                    : again.get(order.id) === "send_again"
                      ? "new_address"
                      : again.get(order.id) === "ship_instead"
                        ? "after_all"
                        : null;
              return {
                order,
                hint: hint as "not_scanned" | "late" | "new_address" | "after_all" | null,
                grams: box?.grams ?? grams,
                ounces: box?.grams ? Math.ceil(box.grams / 28.349523125) : ounces,
                cents: paid > 0 ? paid : (price?.price ?? 0),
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

/** One bag on the packing table. */
export interface BagOnBench extends Omit<BagInOrder, "coffee"> {
  readonly line: LineOnPage;
  readonly coffee: MenuCoffee | null;
  readonly coffeeName: string;
  readonly packed: { readonly at: Date; readonly by: string } | null;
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
        where o.status not in ('draft', 'cancelled', 'refunded') and not o.is_test
          and o.placed_at > b.cutoff_at - (me.cutoff_at - ${now}::timestamptz) and o.placed_at <= b.cutoff_at
          and not exists (select 1 from subscription_turn t where t.order_id = o.id)), 0) as bags`.execute(
    trx,
  );
  const [r] = rows;
  return r && r.roasts >= USUAL_ROASTS / 2 ? Math.round(r.bags / r.roasts) : null;
}

const NOBODY = "00000000-0000-0000-0000-000000000000";

interface Machine {
  readonly largestLb: number;
  readonly smallestLb: number;
}
async function machineOf(trx: Scoped, shopId: string): Promise<Machine | null> {
  const m = await trx
    .selectFrom("roaster_machine")
    .select(["largest_batch_lb", "smallest_batch_lb"])
    .where("roastery_id", "=", shopId)
    .executeTakeFirst();
  return m ? { largestLb: Number(m.largest_batch_lb), smallestLb: Number(m.smallest_batch_lb) } : null;
}

const placesOf = (rows: readonly { place: string; grams: number }[]): Places => {
  const of = (place: string) => rows.filter((r) => r.place === place).reduce((n, r) => n + r.grams, 0);
  return rows.length === 0
    ? NOTHING
    : { website: of("website"), wholesale: of("wholesale"), shelf: of("shelf") };
};

/** Roasted, or from the shelf, and it has to leave the shop. */
const isToShip = (l: LineOnPage): boolean =>
  l.order.fulfillment === "shipping" &&
  !l.stopped &&
  (l.order.status === "roasted" ||
    l.order.status === "ready" ||
    l.order.status === "expired" ||
    (l.order.status === "placed" && l.order.roastId === null));

const bagsIn = (trx: Scoped, roastIds: readonly string[]): Promise<ReadonlyMap<string | null, number>> =>
  asSystem(trx, async () => {
    const rows = await trx
      .selectFrom("order_item as i")
      .innerJoin("orders as o", "o.id", "i.order_id")
      .select((e) => ["i.roast_id", e.fn.sum<number>("i.quantity").as("n")])
      .where("i.roast_id", "in", roastIds.length > 0 ? [...roastIds] : [NOBODY])
      .where("o.is_test", "=", false)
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
    select coalesce(o.name_for_counter, o.pickup_name, o.number) as name, o.fulfilled_at as at from orders o
    where o.roastery_id = ${order.shop.id} and o.fulfillment = 'pickup' and o.id <> ${order.id} and not o.is_test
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
    .select(["kind", "answer_by", "chosen"])
    .where("order_id", "=", order.id)
    .where("chosen", "is distinct from", "outdated")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  const problems = await trx
    .selectFrom("problem_report")
    .select(["id", "reason", "status"])
    .where("order_id", "=", order.id)
    .where("reason", "not in", ["not_my_taste", "charged_twice", "refund_missing", "discount_missing"])
    .orderBy("created_at")
    .execute();
  const newBags = await trx
    .selectFrom("orders")
    .select("number")
    .where("replaces_order_id", "=", order.id)
    .where("status", "not in", ["draft", "cancelled"])
    .orderBy("number")
    .execute();
  const talk = await trx
    .selectFrom("support_message as m")
    .innerJoin("support_thread as t", "t.id", "m.thread_id")
    .select(["m.author", "m.body", "m.created_at"])
    .where("t.order_id", "=", order.id)
    .orderBy("m.created_at")
    .execute();
  const stopped = await trx
    .selectFrom("batch_stop_order as b")
    .innerJoin("batch_stop as s", "s.id", "b.batch_stop_id")
    .select(["s.product_id", "s.roasted_on"])
    .where("b.order_id", "=", order.id)
    .where(sql<boolean>`(s.reopened_at is null or ${STOP_COUNTS})`)
    .execute();
  const shelf =
    order.status === "ready"
      ? await trx
          .selectFrom("orders")
          .select(["number", "pickup_name"])
          .where("roastery_id", "=", shop.id)
          .where("status", "=", "ready")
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
  const can = allowed.flatMap((a) => SHOP_STEPS[a] ?? []);
  if (order.fulfillment === "pickup" && allowed.includes("none_left")) can.push("bag_wrong");
  const closed = order.changeUntil === null || order.changeUntil <= now;
  if (
    order.fulfillment === "shipping" &&
    !order.isTest &&
    closed &&
    ["placed", "scheduled", "roasted", "ready", "expired"].includes(order.status) &&
    !box?.label_ref
  )
    can.push("print_label");
  if (box?.status === "label") can.push("cancel_label");
  if (order.isTest && ["placed", "scheduled"].includes(order.status)) can.push("roast_test");

  const label = await costOnShop(trx, [order.id], ["label", "label_cancelled"]);
  const back = order.newBag ? -(await costOnShop(trx, [order.id], ["new_bag"])) : 0;
  const mayMoney = at.role !== "staff";
  const receive = order.newBag ? back - label : order.coffee - order.commission - order.cardFee - label;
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
      stopped: stopped.some((s) => coffeesIn(i).includes(s.product_id) && s.roasted_on === i.roastedOn),
    })),
    history: events.map((e) => ({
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
          printedAt: box.label_ref ? box.created_at : null,
          news: box.last_news,
          grams: box.grams ?? 0,
        }
      : null,
    choice: choice ? { kind: choice.kind, answerBy: choice.answer_by, chosen: choice.chosen } : null,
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
    sameName: shelf
      .filter((s) => firstOf(s.pickup_name) === firstOf(order.pickupName) && firstOf(s.pickup_name) !== "")
      .map((s) => s.pickup_name ?? ""),
    postage: postageShown(order),
  };
}
