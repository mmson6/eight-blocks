import {
  type BusinessOrderNow,
  businessOrderNow,
  type Clock,
  coffeesIn,
  deviceName,
  type EveryWeeks,
  type GetsThere,
  HANDLING,
  isAllHeld,
  isAsked,
  isOwnTest,
  type MenuCoffee,
  NotFound,
  type OrderNow,
  type OrderRecord,
  type OrderStatus,
  type PlainDate,
  type ProblemKind,
  type RoastNow,
  roastNow,
  type Secrets,
  type TeamCan,
  type Who,
} from "@eightblocks/core";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu, loadShops } from "../menu";
import { heldBackIn } from "../open-matters";
import { ordersNow } from "../order-now";
import type { Role } from "../people";
import { type Machine, type PlannedCoffee, planned, STANDS } from "../roast-plan";
import { asSystem } from "../roles";
import { loadOrders } from "../stores/orders";
import { mustWorkAt } from "../stores/shops";
import { isStoppedLine } from "../stores/wholesale-orders";
import { regularsBehind } from "./regular";

// What the pages of a shop read on a normal day (Web group 7). Every function runs for one person of the team. The
// database says once more whether they work there, and only then our own code puts the page together.
// This file holds what several of these pages need; each kind has a file of its own beside it.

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
  readonly can: TeamCan;
}

/** Kinds of a problem that a shop sees one by one. */
export const SHOP_SEES = (Object.keys(HANDLING) as ProblemKind[]).filter(
  (k) => HANDLING[k].roasterySees === "all",
);
/** The customer is not done telling it: a tip to try first, a photo that is missing. */
export const NOT_TOLD_YET = ["tip_given", "waits_for_photo"] as const;
/** They never came back to it (`closed_because`). */
export const NEVER_TOLD = "unfinished" as const;

export interface LineOnPage {
  readonly order: OrderRecord;
  /** What is true about it right now. */
  readonly state: OrderNow;
  readonly label: boolean;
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
  readonly state: RoastNow;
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
  readonly state: BusinessOrderNow;
  /** Coffees in it whose roast was stopped. */
  readonly stopped: string[];
}

/** The same for an order that is loaded already (`STANDS`). */
export const stands = (o: Pick<OrderRecord, "isTest" | "isSample">): boolean => !isOwnTest(o);
export const NOBODY = "00000000-0000-0000-0000-000000000000";

export type WorkBase = ReturnType<typeof makeWorkBase>;
export function makeWorkBase({ database, clock, secrets }: WorkPageDeps) {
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
      const stateOf = await ordersNow(trx, orders, now);
      const held = await heldBackIn(trx, ids);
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
          state: stateOf(order.id),
          label: labels.some((l) => l.order_id === order.id && l.status === "label"),
          wasBoxed: order.fulfillment === "pickup" && labels.some((l) => l.order_id === order.id),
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
      .innerJoin("roastery as r", "r.id", "o.roastery_id")
      .innerJoin("market as m", "m.id", "r.market_id")
      .select([
        "o.id",
        "o.number",
        "c.name as company",
        "o.grind",
        "o.gets_there",
        "o.goes_out_on",
        "o.status",
        "o.kind",
        "o.roast_on",
        "o.open_until",
        "o.out_at",
        "m.timezone",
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
      .select(["l.order_id", "l.name", "l.bags", "l.roasted_on", isStoppedLine.as("is_stopped")])
      .where("l.order_id", "in", rows.length > 0 ? rows.map((r) => r.id) : [NOBODY])
      .orderBy("l.id")
      .execute();
    return rows.map((r) => {
      const lines = all.filter((l) => l.order_id === r.id);
      const facts = {
        kind: r.kind,
        status: r.status,
        roastOn: r.roast_on,
        goesOutOn: r.goes_out_on,
        openUntil: r.open_until,
        lines: lines.map((l) => ({ roasted: l.roasted_on, isStopped: l.is_stopped })),
        outAt: r.out_at,
        ended: null,
      };
      return {
        number: r.number,
        company: r.company,
        lines: lines.map((l) => ({ name: l.name, bags: l.bags })),
        grind: r.grind,
        getsThere: r.gets_there,
        state: businessOrderNow(facts, clock.now(), r.timezone, "shop"),
        stopped: lines.filter((l) => l.is_stopped).map((l) => l.name),
      };
    });
  }

  async function briefOf(
    trx: Scoped,
    now: Date,
    shopId: string,
    r: { id: string; roast_on: PlainDate; state: RoastNow; cutoff_at: Date },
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
      state: r.state,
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

  /** The roasts from this day on, and how each of them stands. */
  async function roastRows(
    trx: Scoped,
    shopId: string,
    o: { readonly now: Date; readonly today: PlainDate; readonly from?: PlainDate; readonly most: number },
  ) {
    const rows = await trx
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
      .where("roast_on", ">=", o.from ?? o.today)
      .where("status", "!=", "cancelled")
      .orderBy("roast_on")
      .limit(o.most)
      .execute();
    return rows.map(({ status, roasted_at, ...r }) => ({
      ...r,
      state: roastNow({
        on: r.roast_on,
        today: o.today,
        orderBy: r.cutoff_at,
        now: o.now,
        isClosed: status === "closed",
        roastedAt: roasted_at,
      }),
    }));
  }
  return { database, clock, secrets, read, shopOf, lines, idsOf, businessBags, briefOf, roastRows };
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

/** Roasted, or from the shelf, and it has to leave the shop. One that the mail brought back waits until its customer has said where it goes. */
export const isToShip = (l: LineOnPage): boolean =>
  l.order.fulfillment === "shipping" &&
  !l.stays &&
  !l.order.cameBack &&
  !l.order.items.some(isAsked) &&
  (l.order.status === "roasted" || (l.order.status === "placed" && l.order.roastId === null));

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

export const firstOf = (name: string | null): string =>
  (name ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";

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
