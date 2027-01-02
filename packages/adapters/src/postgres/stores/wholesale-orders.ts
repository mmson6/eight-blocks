import {
  cents,
  type EveryWeeks,
  plainDate,
  type TakenOut,
  type WholesaleBook,
  type WholesaleLine,
  type WholesaleOrder,
  type WholesaleRegular,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import { asSystem } from "../roles";
import type { WholesaleOrderLineTable, WholesaleOrderTable, WholesaleRegularTable } from "../schema";
import { hold, only } from "./wholesale-rows";

/** The roast of a line `l` of an order `o` is stopped. */
export const isStoppedLine = sql<boolean>`exists (select 1 from batch_stop s where s.product_id = l.product_id
  and s.roasted_on = coalesce(l.roasted_on, o.roast_on) and s.reopened_at is null)`;

/** Everybody who changes orders of a company holds it first, always in the same order. */
export const holdCompaniesIn = (trx: Scoped, roastId: string) =>
  sql`select id from company where id in (select company_id from wholesale_order where roast_id = ${roastId})
    order by id for no key update`.execute(trx);

/** The bags of cafés that this roast makes, or has made (`wholesale_order_line` l, `wholesale_order` o). */
export const isFromRoast = (roastId: string) =>
  sql<boolean>`(l.made_in = ${roastId} or (l.made_in is null and o.roast_id = ${roastId}))`;

type LineRow = Selectable<WholesaleOrderLineTable> & { readonly is_stopped: boolean };

const lineOf = (l: LineRow): WholesaleLine => ({
  rowId: l.coffee_id,
  productId: l.product_id,
  name: l.name,
  bags: l.bags,
  grams: l.grams,
  price: cents(l.price_cents),
  roasted: l.roasted_on && l.said_roasted_at && { on: l.roasted_on, at: l.said_roasted_at, in: l.made_in },
  stopId: l.stop_id,
  isStopped: l.is_stopped,
});

/** As it lies in the table: a line, and the stop that has taken it out. */
interface TakenOutRow {
  readonly stop: string;
  readonly kind: TakenOut["kind"];
  readonly day: string;
  readonly row: string;
  readonly product: string | null;
  readonly name: string;
  readonly bags: number;
  readonly grams: number;
  readonly cents: number;
  readonly said: string | null;
}

const takenOutFrom = (json: unknown): TakenOut[] =>
  (json as readonly TakenOutRow[]).map((t) => ({
    stopId: t.stop,
    kind: t.kind,
    roastedOn: plainDate(t.day),
    line: {
      rowId: t.row,
      productId: t.product,
      name: t.name,
      bags: t.bags,
      grams: t.grams,
      price: cents(t.cents),
      roasted: t.said === null ? null : { on: plainDate(t.day), at: new Date(t.said), in: null },
    },
  }));

const takenOutRow = ({ stopId, kind, roastedOn, line: l }: TakenOut): TakenOutRow => ({
  stop: stopId,
  kind,
  day: roastedOn,
  row: l.rowId,
  product: l.productId,
  name: l.name,
  bags: l.bags,
  grams: l.grams,
  cents: l.price,
  said: l.roasted?.at.toISOString() ?? null,
});

const orderFrom = (o: Selectable<WholesaleOrderTable>, lines: readonly LineRow[]): WholesaleOrder => ({
  id: o.id,
  number: o.number,
  accountId: o.account_id,
  shopId: o.roastery_id,
  companyId: o.company_id,
  kind: o.kind,
  status: o.status,
  regularId: o.regular_id,
  plannedOn: o.planned_on,
  roastId: o.roast_id,
  roastOn: o.roast_on,
  openUntil: o.open_until,
  getsThere: o.gets_there,
  goesOutOn: o.goes_out_on,
  grind: o.grind,
  shipTo: o.ship_to as unknown as WholesaleOrder["shipTo"],
  event: o.event_on && { on: o.event_on, people: o.people },
  words: o.words,
  lines: lines.filter((l) => l.order_id === o.id).map(lineOf),
  takenOut: takenOutFrom(o.taken_out),
  coffee: cents(o.coffee_cents),
  taxBps: o.tax_bps,
  tax: cents(o.tax_cents),
  taxFiledBy: o.tax_filed_by,
  feeBps: o.fee_bps,
  fee: cents(o.fee_cents),
  placedBy: o.placed_by,
  placedAt: o.placed_at,
  toldAt: o.told_at,
  askedOutAt: o.asked_out_at,
  outAt: o.out_at,
  tracking: o.tracking,
  ended: o.ended_at && o.ended_by && { at: o.ended_at, by: o.ended_by, because: o.because },
  billId: o.bill_id,
  createdAt: o.created_at,
});
/** Their orders and their regular orders. */
export function businessOrderRows(trx: Scoped) {
  const linesOf = async (ids: readonly string[]) =>
    ids.length === 0
      ? []
      : trx
          .selectFrom("wholesale_order_line as l")
          .innerJoin("wholesale_order as o", "o.id", "l.order_id")
          .selectAll("l")
          .select(isStoppedLine.as("is_stopped"))
          .where("l.order_id", "in", [...ids])
          .orderBy("l.id")
          .execute();
  const withLines = async (rows: readonly Selectable<WholesaleOrderTable>[]): Promise<WholesaleOrder[]> => {
    const lines = await linesOf(rows.map((r) => r.id));
    return rows.map((r) => orderFrom(r, lines));
  };
  const writeLines = async (orderId: string, lines: readonly WholesaleLine[]) => {
    if (lines.length === 0) return;
    await trx
      .insertInto("wholesale_order_line")
      .values(
        lines.map((l) => ({
          order_id: orderId,
          coffee_id: l.rowId,
          product_id: l.productId,
          name: l.name,
          bags: l.bags,
          grams: l.grams,
          price_cents: l.price,
          roasted_on: l.roasted?.on ?? null,
          said_roasted_at: l.roasted?.at ?? null,
          made_in: l.roasted?.in ?? null,
          stop_id: l.stopId ?? null,
        })),
      )
      .execute();
  };
  const regularsFrom = async (
    rows: readonly Selectable<WholesaleRegularTable>[],
  ): Promise<WholesaleRegular[]> => {
    if (rows.length === 0) return [];
    const lines = await trx
      .selectFrom("wholesale_regular_line")
      .selectAll()
      .where(
        "regular_id",
        "in",
        rows.map((r) => r.id),
      )
      .orderBy("coffee_id")
      .execute();
    return rows.map((r) => ({
      id: r.id,
      accountId: r.account_id,
      shopId: r.roastery_id,
      companyId: r.company_id,
      everyWeeks: r.every_weeks as EveryWeeks,
      anchor: r.anchor_on,
      status: r.status,
      pausedUntil: r.paused_until,
      lines: lines.filter((l) => l.regular_id === r.id).map((l) => ({ rowId: l.coffee_id, bags: l.bags })),
    }));
  };
  return {
    // ---- orders -----------------------------------------------------------------------------------

    order: (ref) =>
      asSystem(trx, async () => {
        const all = trx.selectFrom("wholesale_order").selectAll();
        const query = "id" in ref ? all.where("id", "=", ref.id) : all.where("number", "=", ref.number);
        const row = await hold(trx, () => query.executeTakeFirst());
        return row ? ((await withLines([row]))[0] ?? null) : null;
      }),

    orders: (o) =>
      asSystem(trx, async () => {
        if (o.billIds?.length === 0) return [];
        let query = trx.selectFrom("wholesale_order").selectAll();
        if (o.shopId) query = query.where("roastery_id", "=", o.shopId);
        if (o.companyId) query = query.where("company_id", "=", o.companyId);
        if (o.accountId) query = query.where("account_id", "=", o.accountId);
        if (o.billIds) query = query.where("bill_id", "in", [...o.billIds]);
        if (o.roastId) query = query.where("roast_id", "=", o.roastId);
        if (o.statuses) query = query.where("status", "in", [...o.statuses]);
        query = o.billIds
          ? query.orderBy("out_at").orderBy("number")
          : query.orderBy("created_at", "desc").orderBy("number", "desc");
        if (o.last) query = query.limit(o.last);
        return withLines(await query.execute());
      }),

    withCoffee: (o) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("wholesale_order as o")
          .selectAll("o")
          .where("o.roastery_id", "=", o.shopId)
          .where("o.status", "in", ["placed", "out"])
          .where((e) =>
            e.exists(
              e
                .selectFrom("wholesale_order_line as l")
                .select("l.id")
                .whereRef("l.order_id", "=", "o.id")
                .where("l.product_id", "=", o.productId)
                .where(sql<boolean>`coalesce(l.roasted_on, o.roast_on) = ${o.roastedOn}`),
            ),
          )
          .orderBy("o.number")
          .execute();
        return withLines(rows);
      }),

    sayRoasted: ({ roastId, of, on, at }) =>
      asSystem(trx, async () => {
        await holdCompaniesIn(trx, roastId);
        const waits = sql`l.roasted_on is null and o.id = l.order_id and o.roast_id = ${roastId} and o.status in ('placed', 'out')`;
        const { rows } = await sql<{ product: string | null }>`
          update wholesale_order_line l set said_roasted_at = ${at}, made_in = ${roastId},
            -- Stopped on its planned day: then it stays that day, as with the bags of everybody else (makeRoasted).
            roasted_on = case when exists (select 1 from batch_stop s where s.product_id = l.product_id
              and s.roasted_on = o.roast_on and s.reopened_at is null) then o.roast_on else ${on}::date end
          from wholesale_order o
          where ${waits} and (${of === null} or coalesce(l.product_id, l.coffee_id) = any (${[...(of ?? [])]}::uuid[]))
          returning l.product_id as product`.execute(trx);
        const left = await sql<{ n: number }>`
          select count(*)::int as n from wholesale_order_line l, wholesale_order o where ${waits}`.execute(
          trx,
        );
        return {
          coffees: [...new Set(rows.flatMap((r) => r.product ?? []))],
          left: left.rows[0]?.n ?? 0,
        };
      }),

    takeRoastedBack: ({ roastId, since, until }) =>
      asSystem(trx, async () => {
        const { rows } = await sql`
          update wholesale_order_line l set roasted_on = null, said_roasted_at = null, made_in = null
          where l.made_in = ${roastId} and l.said_roasted_at between ${since} and ${until}
            and not exists (select 1 from batch_stop s
              where s.product_id = l.product_id and s.roasted_on = l.roasted_on and s.reopened_at is null)
          returning l.id`.execute(trx);
        return rows.length;
      }),

    addOrder: (o) =>
      asSystem(trx, async () => {
        const row = await trx
          .insertInto("wholesale_order")
          .values({
            account_id: o.accountId,
            roastery_id: o.shopId,
            company_id: o.companyId,
            kind: o.kind,
            status: o.status,
            regular_id: o.regularId,
            planned_on: o.plannedOn,
            roast_id: o.roastId,
            roast_on: o.roastOn,
            open_until: o.openUntil,
            gets_there: o.getsThere,
            goes_out_on: o.goesOutOn,
            grind: o.grind,
            ship_to: JSON.stringify(o.shipTo),
            event_on: o.event?.on ?? null,
            people: o.event?.people ?? null,
            words: o.words,
            coffee_cents: o.coffee,
            tax_bps: o.taxBps,
            tax_cents: o.tax,
            tax_filed_by: o.taxFiledBy,
            fee_bps: o.feeBps,
            placed_by: o.placedBy,
            placed_at: o.placedAt,
            created_at: o.createdAt,
          })
          .returning(["id", "number"])
          .executeTakeFirstOrThrow();
        await writeLines(row.id, o.lines);
        return row;
      }),

    saveOrder: (id, o) =>
      asSystem(trx, async () => {
        const set = only({
          status: o.status,
          roast_id: o.roastId,
          roast_on: o.roastOn,
          open_until: o.openUntil,
          goes_out_on: o.goesOutOn,
          gets_there: o.getsThere,
          ship_to: o.shipTo && JSON.stringify(o.shipTo),
          coffee_cents: o.coffee,
          tax_bps: o.taxBps,
          tax_cents: o.tax,
          fee_bps: o.feeBps,
          fee_cents: o.fee,
          placed_at: o.placedAt,
          told_at: o.toldAt,
          asked_out_at: o.askedOutAt,
          out_at: o.outAt,
          tracking: o.tracking,
          bill_id: o.billId,
          ended_at: o.ended === undefined ? undefined : (o.ended?.at ?? null),
          ended_by: o.ended === undefined ? undefined : (o.ended?.by ?? null),
          because: o.ended === undefined ? undefined : (o.ended?.because ?? null),
          taken_out: o.takenOut && JSON.stringify(o.takenOut.map(takenOutRow)),
        });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_order").set(set).where("id", "=", id).execute();
        if (o.lines) {
          await trx.deleteFrom("wholesale_order_line").where("order_id", "=", id).execute();
          await writeLines(id, o.lines);
        }
      }),

    // ---- regular orders ---------------------------------------------------------------------------

    regular: (id) =>
      asSystem(trx, async () => {
        const row = await hold(trx, () =>
          trx.selectFrom("wholesale_regular").selectAll().where("id", "=", id).executeTakeFirst(),
        );
        return row ? ((await regularsFrom([row]))[0] ?? null) : null;
      }),

    regulars: (of) =>
      asSystem(trx, async () => {
        let query = trx.selectFrom("wholesale_regular").selectAll().where("status", "!=", "stopped");
        query =
          "shopId" in of
            ? query.where("roastery_id", "=", of.shopId)
            : query.where("company_id", "=", of.companyId);
        return regularsFrom(await query.orderBy("created_at").execute());
      }),

    addRegular: (r, at) =>
      asSystem(trx, async () => {
        const { id } = await trx
          .insertInto("wholesale_regular")
          .values({
            account_id: r.accountId,
            roastery_id: r.shopId,
            company_id: r.companyId,
            every_weeks: r.everyWeeks,
            anchor_on: r.anchor,
            created_at: at,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        await trx
          .insertInto("wholesale_regular_line")
          .values(r.lines.map((l) => ({ regular_id: id, coffee_id: l.rowId, bags: l.bags })))
          .execute();
        return id;
      }),

    saveRegular: (id, r) =>
      asSystem(trx, async () => {
        const set = only({
          every_weeks: r.everyWeeks,
          anchor_on: r.anchor,
          status: r.status,
          paused_until: r.pausedUntil,
          stopped_at: r.stoppedAt,
        });
        if (!changesNothing(set))
          await trx.updateTable("wholesale_regular").set(set).where("id", "=", id).execute();
        if (r.lines) {
          await trx.deleteFrom("wholesale_regular_line").where("regular_id", "=", id).execute();
          await trx
            .insertInto("wholesale_regular_line")
            .values(r.lines.map((l) => ({ regular_id: id, coffee_id: l.rowId, bags: l.bags })))
            .execute();
        }
      }),

    turns: (regularId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("wholesale_order")
          .selectAll()
          .where("regular_id", "=", regularId)
          .orderBy("planned_on", "desc")
          .limit(60)
          .execute();
        // One that nobody has said a word about is over like one that went out.
        const isOver = (r: (typeof rows)[number]) =>
          r.status === "out" || (r.status === "placed" && r.asked_out_at !== null);
        const open = rows.find((r) => r.status === "placed" && !isOver(r));
        const last = rows.find(isOver);
        return {
          open: open ? ((await withLines([open]))[0] ?? null) : null,
          last: last?.planned_on ? { plannedOn: last.planned_on, roastOn: last.roast_on } : null,
          known: rows.flatMap((r) => (r.planned_on ? [r.planned_on] : [])),
        };
      }),

    dropTurn: (orderId) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("wholesale_order")
          .where("id", "=", orderId)
          .where("status", "=", "placed")
          .where("regular_id", "is not", null)
          .execute();
      }),
  } satisfies Partial<WholesaleBook>;
}
