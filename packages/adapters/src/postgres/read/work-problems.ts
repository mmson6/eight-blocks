import {
  addDays,
  allowedActions,
  type Clock,
  DISAGREE_DAYS,
  localTime,
  type MenuCoffee,
  NotFound,
  nameFits,
  nextRoastOf,
  type PlainDate,
  type ProblemKind,
  payoutDay,
  plainDate,
  type ReportStatus,
  type Secrets,
  whatIsTold,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import type { Database } from "../database";
import { loadMenu, loadShops } from "../menu";
import { boxesThatStay } from "../open-matters";
import { asSystem } from "../roles";
import { counterNameOf, loadOrders, nameAtShop, partsFrom } from "../stores/orders";
import { mustWorkAt } from "../stores/shops";
import { type At, costOnShop, costsOnShop, firstNamesOf, NEVER_TOLD, NOT_TOLD_YET, SHOP_SEES } from "./work";

// Problems as the shop sees them (Web group 14, 7.13, 7.15). Taste reaches it as a total, never as a name.

export interface ProblemPageDeps {
  readonly database: Database;
  readonly clock: Clock;
  readonly secrets: Secrets;
}

const MONTHS = 6;
const NOBODY = "00000000-0000-0000-0000-000000000000";

export function makeWorkProblemPages({ database, clock }: ProblemPageDeps) {
  const read = <T>(at: At, work: (trx: Scoped, now: Date) => Promise<T>): Promise<T> =>
    withLook(database, at.who, async (trx) => {
      await mustWorkAt(trx, at.who, at.shopId);
      return work(trx, clock.now());
    });
  const zoneOf = async (trx: Scoped, now: Date, id: string) => {
    const shop = (await loadShops(trx, now, [id])).get(id);
    if (!shop) throw new NotFound("roastery");
    return shop;
  };
  const halfYear = (today: PlainDate): PlainDate => {
    const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    d.setUTCMonth(d.getUTCMonth() - (MONTHS - 1));
    return plainDate(d.toISOString().slice(0, 10));
  };

  /** Everything the shop may see one by one, from here. */
  const fromHere = (trx: Scoped, shopId: string, since: Date) =>
    trx
      .selectFrom("problem_report as r")
      .innerJoin("orders as o", "o.id", "r.order_id")
      .leftJoin("order_item as i", "i.id", "r.order_item_id")
      .leftJoin("product_variant as v", "v.id", "i.product_variant_id")
      .leftJoin("orders as n", (j) =>
        j.onRef("n.replaces_report_id", "=", "r.id").on("n.status", "!=", "cancelled"),
      )
      .select([
        "r.id",
        "r.reason",
        "r.status",
        "r.created_at",
        "r.cost_on",
        "r.closed_because",
        "r.roastery_disagreed_at",
        "r.shop_settled_at",
        "o.id as order_id",
        "o.number",
        "o.pickup_name",
        "o.name_for_counter",
        "o.hides_name",
        "o.ship_to",
        "i.name_snapshot",
        "v.product_id",
        "i.roasted_on",
        "n.id as new_bag_id",
        "n.new_bag_on",
      ])
      .where("o.roastery_id", "=", shopId)
      .where("r.reason", "in", SHOP_SEES)
      .where("r.created_at", ">=", since)
      .where("r.status", "not in", [...NOT_TOLD_YET])
      .where("r.closed_because", "is distinct from", NEVER_TOLD)
      .orderBy("r.created_at", "desc");

  /** What each of these problems cost the shop: the money that went back, and the label of a new bag. */
  const costsOf = async (
    trx: Scoped,
    all: readonly { cost_on: string | null; order_id: string; id: string; new_bag_id: string | null }[],
  ): Promise<ReadonlyMap<string, number>> => {
    const theirs = all.filter((r) => r.cost_on === "roastery");
    const refunded = await trx
      .selectFrom("refund")
      .select("problem_report_id as id")
      .distinct()
      .where("problem_report_id", "in", theirs.length > 0 ? theirs.map((r) => r.id) : [NOBODY])
      .where("amount_cents", ">", 0)
      .execute();
    const back = await costsOnShop(
      trx,
      theirs.filter((r) => refunded.some((x) => x.id === r.id)).map((r) => r.order_id),
      ["refund"],
    );
    const labels = await costsOnShop(
      trx,
      theirs.flatMap((r) => (r.new_bag_id ? [r.new_bag_id] : [])),
      ["label", "label_cancelled"],
    );
    return new Map(
      theirs.map((r) => {
        const refund = refunded.some((x) => x.id === r.id) ? (back.get(r.order_id) ?? 0) : 0;
        return [r.id, Math.max(0, (labels.get(r.new_bag_id) ?? 0) + refund)];
      }),
    );
  };

  return {
    list: (at: At) =>
      read(at, async (trx, now) => {
        // Their own ones are theirs to read.
        const own = await trx
          .selectFrom("own_problem as p")
          .leftJoin("product as c", "c.id", "p.product_id")
          .select([
            "p.id",
            "p.product_id",
            "p.place",
            "p.happened_on",
            "p.kind",
            "p.roasted_on",
            "p.solved_with",
            "p.cost_cents",
            "c.name",
          ])
          .where("p.roastery_id", "=", at.shopId)
          .orderBy("p.happened_on", "desc")
          .limit(300)
          .execute();
        return asSystem(trx, async () => {
          const shop = await zoneOf(trx, now, at.shopId);
          const today = localTime(now, shop.timeZone).day;
          const since = halfYear(today);
          const start = new Date(`${since}T00:00:00Z`);
          const rows = await fromHere(trx, at.shopId, start).execute();
          const orders = await trx
            .selectFrom("orders")
            .select((e) => e.fn.countAll<number>().as("n"))
            .where("roastery_id", "=", at.shopId)
            .where("is_test", "=", false)
            .where("replaces_order_id", "is", null)
            .where("status", "not in", ["draft", "cancelled"])
            .where("placed_at", ">=", start)
            .executeTakeFirstOrThrow();
          const questions = await trx
            .selectFrom("shop_question as q")
            .innerJoin("problem_report as r", "r.id", "q.problem_report_id")
            .innerJoin("orders as o", "o.id", "r.order_id")
            .select(["r.id", "r.reason", "q.answer_by", "o.fulfilled_at"])
            .select(["o.number", "o.pickup_name", "o.name_for_counter", "o.hides_name", "o.ship_to"])
            .where("q.roastery_id", "=", at.shopId)
            .where("q.answer", "is", null)
            .orderBy("q.answer_by")
            .execute();
          const stops = await trx
            .selectFrom("batch_stop as s")
            .innerJoin("product as p", "p.id", "s.product_id")
            .select(["s.id", "s.kind", "s.roasted_on", "p.name"])
            .where("s.roastery_id", "=", at.shopId)
            .where("s.reopened_at", "is", null)
            .where("s.stopped_at", ">=", new Date(now.getTime() - 45 * 86_400_000))
            .orderBy("s.stopped_at", "desc")
            .execute();
          const costs = await costsOf(trx, rows);
          const ids = [...new Set([...rows, ...own].flatMap((r) => (r.product_id ? [r.product_id] : [])))];
          const coffees =
            ids.length > 0 ? await loadMenu(trx, now, { productIds: ids, everything: true }) : [];
          const colorOf = (id: string | null) => coffees.find((c) => c.id === id)?.color ?? null;
          const problems = rows.map((r) => ({
            id: r.id,
            place: "eightblocks" as const,
            on: localTime(r.created_at, shop.timeZone).day,
            kind: r.reason as string,
            name: nameAtShop(r),
            coffee: r.name_snapshot,
            color: colorOf(r.product_id),
            roastedOn: r.roasted_on,
            solvedWith: r.new_bag_id ? "new_bag" : r.status === "approved" ? "refund" : null,
            cost: costs.get(r.id) ?? 0,
            onUs: r.cost_on === "platform" || r.cost_on === "carrier",
            status: (r.status === "waits_for_shop"
              ? "waits_for_shop"
              : r.status === "declined" || r.status === "closed"
                ? "nothing"
                : r.status !== "approved"
                  ? "waits_for_us"
                  : r.roastery_disagreed_at && !r.shop_settled_at
                    ? "disagreed"
                    : "solved") as "waits_for_shop" | "waits_for_us" | "solved" | "disagreed" | "nothing",
          }));
          const typed = own
            .filter((p) => p.happened_on >= since)
            .map((p) => ({
              id: p.id,
              place: p.place,
              on: p.happened_on,
              kind: p.kind as string,
              name: null,
              coffee: p.name,
              color: colorOf(p.product_id),
              roastedOn: p.roasted_on,
              solvedWith: p.solved_with as string | null,
              cost: p.cost_cents,
              onUs: false,
              status: "solved" as const,
            }));
          const all = [...problems, ...typed].sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0));
          const paidByUs = await trx
            .selectFrom("refund as f")
            .innerJoin("problem_report as r", "r.id", "f.problem_report_id")
            .innerJoin("orders as o", "o.id", "f.order_id")
            .select((e) => e.fn.coalesce(e.fn.sum<number>("f.amount_cents"), e.lit(0)).as("n"))
            .where("o.roastery_id", "=", at.shopId)
            .where("f.created_at", ">=", start)
            .where("r.cost_on", "in", ["platform", "carrier"])
            .executeTakeFirstOrThrow();
          const bagsByUs = await costOnShop(
            trx,
            rows.filter((r) => r.new_bag_on === "platform" && r.new_bag_id).map((r) => r.new_bag_id ?? ""),
            ["new_bag"],
          );
          return {
            since,
            timeZone: shop.timeZone,
            orders: Number(orders.n),
            questions: questions.map((q) => ({
              id: q.id,
              name: nameAtShop(q),
              kind: q.reason as ProblemKind,
              handedOverAt: q.fulfilled_at,
              answerBy: q.answer_by,
            })),
            stops: stops.map((s) => ({ id: s.id, kind: s.kind, coffee: s.name, roastedOn: s.roasted_on })),
            problems: all,
            shopPaid: all.reduce((n, p) => n + p.cost, 0),
            wePaid: Number(paidByUs.n) - bagsByUs,
          };
        });
      }),

    one: (at: At, id: string) =>
      read(at, (trx, now) =>
        asSystem(trx, async () => {
          const r = await trx
            .selectFrom("problem_report as r")
            .innerJoin("orders as o", "o.id", "r.order_id")
            .leftJoin("shop_question as q", "q.problem_report_id", "r.id")
            .selectAll("r")
            .select([
              "o.roastery_id",
              "o.number",
              "o.pickup_name",
              "o.name_for_counter",
              "o.hides_name",
              "o.ship_to",
              "o.fulfilled_at",
              "q.answer_by as shop_answer_by",
              "q.answer as shop_answer",
            ])
            .where("r.id", "=", id)
            .where("o.roastery_id", "=", at.shopId)
            .where("r.reason", "in", SHOP_SEES)
            .where("r.status", "not in", [...NOT_TOLD_YET])
            .where("r.closed_because", "is distinct from", NEVER_TOLD)
            .executeTakeFirst();
          if (!r) throw new NotFound("problem");
          const [order] = await loadOrders(trx, now, [r.order_id]);
          if (!order) throw new NotFound("order");
          const zone = order.shop.timeZone;
          const newBag = await trx
            .selectFrom("orders")
            .select(["id", "number", "roast_date", "status", "new_bag_on"])
            .where("replaces_report_id", "=", id)
            .where("status", "!=", "cancelled")
            .orderBy("created_at", "desc")
            .limit(1)
            .executeTakeFirst();
          const [bag] = newBag ? await loadOrders(trx, now, [newBag.id]) : [];
          const refund = await trx
            .selectFrom("refund")
            .select((e) => e.fn.sum<number>("amount_cents").as("n"))
            .where("problem_report_id", "=", id)
            .executeTakeFirst();
          const item = [...order.items, ...order.gone].find((i) => i.id === r.order_item_id) ?? null;
          const items = item ? [item] : order.items;
          const coffees = new Map(
            (await loadMenu(trx, now, { productIds: items.map((i) => i.productId), everything: true })).map(
              (c) => [c.id, c],
            ),
          );
          const coffee = item ? coffees.get(item.productId) : undefined;
          const label = newBag ? await costOnShop(trx, [newBag.id], ["label", "label_cancelled"]) : 0;
          const commissionBack = newBag ? -(await costOnShop(trx, [newBag.id], ["new_bag"])) : 0;
          const costs = await costsOf(trx, [
            { cost_on: r.cost_on, order_id: r.order_id, id, new_bag_id: newBag?.id ?? null },
          ]);
          const cost = costs.get(id) ?? 0;
          const decidedOn = r.decided_at ? localTime(r.decided_at, zone).day : null;
          const day = r.fulfilled_at ? localTime(r.fulfilled_at, zone).day : null;
          const handed = await trx
            .selectFrom("order_event")
            .select(["occurred_at", "actor_user_id", "proof"])
            .where("order_id", "=", order.id)
            .where("kind", "=", "handed_over")
            .orderBy("occurred_at", "desc")
            .limit(1)
            .executeTakeFirst();
          const names = await firstNamesOf(trx, [handed?.actor_user_id ?? null]);
          const others = day
            ? await trx
                .selectFrom("orders")
                .select(["number", "pickup_name", "name_for_counter", "hides_name", "fulfilled_at"])
                .where("roastery_id", "=", at.shopId)
                .where("id", "!=", order.id)
                .where("fulfilled_at", "is not", null)
                .where("fulfillment", "=", "pickup")
                .where(sql<boolean>`(fulfilled_at at time zone ${zone})::date = ${day}`)
                .execute()
            : [];
          const first = (name: string | null) => (name ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
          const theirs = first(counterNameOf(r));
          /** Nora for Noor: whoever hands out a bag hears the name, and does not see it. */
          const isLike = (name: string) => nameFits(theirs, name) !== null || nameFits(name, theirs) !== null;
          const next = coffee ? nextRoastOf(coffee) : null;
          return {
            order,
            today: localTime(now, zone).day,
            id: r.id,
            kind: r.reason as ProblemKind,
            status: r.status as ReportStatus,
            name: nameAtShop(r),
            at: r.created_at,
            note: r.note,
            photos: [...r.photo_keys, ...r.second_photo_keys],
            item,
            items,
            coffees,
            coffee: coffee ?? null,
            bags: r.bags,
            solvedWith: (newBag
              ? "new_bag"
              : Number(refund?.n ?? 0) > 0
                ? "refund"
                : r.status === "approved" || r.status === "declined" || r.status === "closed"
                  ? "nothing"
                  : null) as "new_bag" | "refund" | "nothing" | null,
            newBag: newBag
              ? {
                  number: newBag.number,
                  roastOn: newBag.roast_date,
                  status: newBag.status,
                  mayTakeFromShelf: bag ? allowedActions(bag, "roastery", now).includes("from_shelf") : false,
                }
              : null,
            refund: Number(refund?.n ?? 0) || null,
            pays: r.cost_on,
            cost: r.cost_on === "roastery" ? cost : 0,
            label,
            commissionBack: r.cost_on === "roastery" ? commissionBack : 0,
            paidOn: decidedOn ? payoutDay(decidedOn) : null,
            disagreeBy:
              r.cost_on === "roastery" && decidedOn && !r.roastery_disagreed_at
                ? addDays(decidedOn, DISAGREE_DAYS)
                : null,
            agreedAt: r.roastery_agreed_at,
            disagreedAt: r.roastery_disagreed_at,
            disagreedNote: r.roastery_disagrees_note,
            settled: r.shop_settled_at
              ? { at: r.shop_settled_at, right: r.shop_was_right ?? false, text: r.shop_settled_text }
              : null,
            question: r.shop_answer_by
              ? {
                  answerBy: r.shop_answer_by,
                  answer: r.shop_answer,
                  handedOver: handed
                    ? {
                        at: handed.occurred_at,
                        by: names.get(handed.actor_user_id ?? "") ?? null,
                        proof: handed.proof,
                      }
                    : null,
                  sameName: others
                    .map((x) => ({ name: counterNameOf(x), at: x.fulfilled_at }))
                    .filter((x): x is { name: string; at: Date } => x.at !== null && isLike(first(x.name)))
                    .map((x) => ({ ...x, isSame: first(x.name) === theirs })),
                  nextRoast: next?.roastOn ?? null,
                }
              : null,
          };
        }),
      ),

    quality: (at: At) =>
      read(at, async (trx, now) => {
        const tastes = await sql<{
          product_id: string;
          answers: number;
          again: number;
          too_sour: number;
          too_bitter: number;
          too_dark: number;
          too_light: number;
          tasted_old: number;
        }>`select * from app_taste_totals(${at.shopId}::uuid)`.execute(trx);
        const own = await trx
          .selectFrom("own_problem")
          .select(["kind", "happened_on"])
          .where("roastery_id", "=", at.shopId)
          .execute();
        return asSystem(trx, async () => {
          const shop = await zoneOf(trx, now, at.shopId);
          const today = localTime(now, shop.timeZone).day;
          const since = halfYear(today);
          const start = new Date(`${since}T00:00:00Z`);
          const rows = await fromHere(trx, at.shopId, start).execute();
          const seen = [
            ...rows
              .filter((r) => r.status !== "declined" && r.closed_because !== "turned_up")
              .map((r) => ({ kind: r.reason as string, on: localTime(r.created_at, shop.timeZone).day })),
            ...own
              .filter((p) => p.happened_on >= since)
              .map((p) => ({ kind: p.kind as string, on: p.happened_on })),
          ];
          const placed = await trx
            .selectFrom("orders")
            .select(["placed_at"])
            .where("roastery_id", "=", at.shopId)
            .where("is_test", "=", false)
            .where("replaces_order_id", "is", null)
            .where("status", "not in", ["draft", "cancelled"])
            .where("placed_at", ">=", start)
            .execute();
          const months: string[] = [];
          for (let i = 0; i < MONTHS; i++) {
            const d = new Date(start);
            d.setUTCMonth(d.getUTCMonth() + i);
            months.push(d.toISOString().slice(0, 7));
          }
          const kinds = new Map<string, number>();
          for (const p of seen) kinds.set(p.kind, (kinds.get(p.kind) ?? 0) + 1);
          const menu = await loadMenu(trx, now, { roasteryIds: [at.shopId] });
          return {
            since,
            kinds: [...kinds]
              .map(([kind, count]) => ({ kind, count }))
              .sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind)),
            months: months.map((m) => ({
              month: plainDate(`${m}-01`),
              problems: seen.filter((p) => p.on.startsWith(m)).length,
              orders: placed.filter(
                (o) => o.placed_at && localTime(o.placed_at, shop.timeZone).day.startsWith(m),
              ).length,
            })),
            tastes: menu
              .filter((c) => c.kind === "coffee")
              .map((c) => {
                const t = tastes.rows.find((x) => x.product_id === c.id);
                return {
                  coffee: c.name,
                  answers: t?.answers ?? 0,
                  again: t?.again ?? null,
                  why: t
                    ? {
                        too_sour: t.too_sour,
                        too_bitter: t.too_bitter,
                        too_light: t.too_light,
                        too_dark: t.too_dark,
                        tasted_old: t.tasted_old,
                      }
                    : null,
                };
              }),
          };
        });
      }),

    /** Where the bags of one roast are. */
    batch: (at: At, wish: { readonly product: string | null; readonly roasted: PlainDate | null }) =>
      read(at, async (trx, now) => {
        const extra = await trx
          .selectFrom("roast_extra_line as x")
          .innerJoin("roast as r", "r.id", "x.roast_id")
          .select(["x.product_id", "x.place", "x.grams", "r.roast_on", "r.roasted_at"])
          .where("r.roastery_id", "=", at.shopId)
          .execute();
        return asSystem(trx, async () => {
          const shop = await zoneOf(trx, now, at.shopId);
          const today = localTime(now, shop.timeZone).day;
          const from = addDays(today, -35);
          const menu = await loadMenu(trx, now, { roasteryIds: [at.shopId], everything: true });
          const lines = await trx
            .selectFrom("order_item as i")
            .innerJoin("orders as o", "o.id", "i.order_id")
            .innerJoin("product_variant as v", "v.id", "i.product_variant_id")
            .select([
              "v.product_id",
              "i.made_of",
              "i.roasted_on",
              "i.quantity",
              "i.unit_price_cents",
              "o.id",
              "o.user_id",
              "o.checkout_id",
            ])
            .where("o.roastery_id", "=", at.shopId)
            .where("o.is_test", "=", false)
            .where("o.status", "not in", ["draft", "cancelled", "refunded"])
            .where("i.roasted_on", ">=", from)
            .where("i.quantity", ">", 0)
            .execute();
          // Whoever has a coffee in a set has it too.
          const sold = lines.flatMap((l) => {
            const parts = partsFrom(l.made_of);
            return parts.length === 0 ? [l] : parts.map((p) => ({ ...l, product_id: p.productId }));
          });
          // A set is no roast: its bags stand under each coffee in it.
          const coffeesOf = (product: string): readonly string[] => {
            const parts = menu.find((c) => c.id === product)?.parts ?? [];
            return parts.length > 0 ? parts.map((p) => p.coffeeId) : [product];
          };
          const key = (product: string, day: string) => `${product} ${day}`;
          const found = new Map<string, { product: string; roastedOn: PlainDate; bags: number }>();
          const add = (product: string, day: PlainDate, bags: number) => {
            const k = key(product, day);
            const before = found.get(k);
            found.set(k, { product, roastedOn: day, bags: (before?.bags ?? 0) + bags });
          };
          for (const s of sold) if (s.roasted_on) add(s.product_id, s.roasted_on, s.quantity);
          const wholesale = await trx
            .selectFrom("wholesale_order as o")
            .innerJoin("wholesale_order_line as l", "l.order_id", "o.id")
            .innerJoin("company as c", "c.id", "o.company_id")
            .leftJoin("roast as r", "r.id", "o.roast_id")
            .select([
              "c.name as company",
              "l.product_id",
              "l.bags",
              "l.grams",
              "l.price_cents",
              "l.stop_id",
              "o.status",
            ])
            // The day on the bags. It can be another one than the day that was planned.
            .select(sql<PlainDate | null>`coalesce(l.roasted_on, o.roast_on)`.as("day"))
            .where("o.roastery_id", "=", at.shopId)
            .where("o.status", "in", ["placed", "out"])
            .where(sql<boolean>`coalesce(l.roasted_on, o.roast_on) >= ${from}`)
            .where((e) =>
              e.or([
                e("o.status", "=", "out"),
                e("r.roasted_at", "is not", null),
                e("l.roasted_on", "is not", null),
              ]),
            )
            .orderBy("c.name")
            .execute();
          for (const l of wholesale) if (l.product_id && l.day) add(l.product_id, l.day, l.bags);
          // Bags for their website or a market count, too, when nobody bought that coffee here.
          for (const x of extra)
            if (x.roasted_at && x.grams > 0 && x.roast_on >= from) add(x.product_id, x.roast_on, 0);
          for (const c of menu) {
            for (const s of c.sizes)
              if (s.shelf) for (const id of coffeesOf(c.id)) add(id, s.shelf.roastedOn, s.shelf.bags);
          }
          const name = (id: string) => menu.find((c: MenuCoffee) => c.id === id)?.name ?? "";
          const roasts = [...found.values()]
            .filter((r) => name(r.product) !== "")
            .sort((a, b) =>
              a.roastedOn === b.roastedOn
                ? name(a.product).localeCompare(name(b.product))
                : a.roastedOn < b.roastedOn
                  ? 1
                  : -1,
            );
          const pick =
            roasts.find(
              (r) =>
                (wish.product === null || r.product === wish.product) &&
                (wish.roasted === null || r.roastedOn === wish.roasted),
            ) ?? null;
          const mine = pick
            ? sold.filter((s) => s.product_id === pick.product && s.roasted_on === pick.roastedOn)
            : [];
          const business = wholesale.filter(
            (l) => l.product_id === pick?.product && l.day === pick?.roastedOn,
          );
          const theirs = (place: string) =>
            extra
              .filter(
                (x) => x.product_id === pick?.product && x.roast_on === pick?.roastedOn && x.place === place,
              )
              .reduce((n, x) => n + x.grams, 0);
          return {
            roasts: roasts.map((r) => ({ ...r, coffee: name(r.product) })),
            chosen: pick && {
              product: pick.product,
              coffee: name(pick.product),
              roastedOn: pick.roastedOn,
              shelf: menu
                .filter((c) => coffeesOf(c.id).includes(pick.product))
                .flatMap((c) => c.sizes)
                .filter((s) => s.shelf?.roastedOn === pick.roastedOn)
                .reduce((n, s) => n + (s.shelf?.bags ?? 0), 0),
              bags: mine.reduce((n, s) => n + s.quantity, 0),
              people: new Set(mine.map((s) => s.user_id ?? s.checkout_id)).size,
              paid: mine.reduce((n, s) => n + s.unit_price_cents * s.quantity, 0),
              website: theirs("website"),
              wholesale: theirs("wholesale") + business.reduce((n, l) => n + l.bags * l.grams, 0),
              /** They hear it from us, too. */
              businesses: [...new Set(business.map((l) => l.company))],
              /** Those who have it already. What is still here for the others stays here, and was never on an invoice. */
              cafesHave: [...new Set(business.filter((l) => l.status === "out").map((l) => l.company))],
              cafesCents: business
                .filter((l) => l.status === "out" && l.stop_id === null)
                .reduce((n, l) => n + l.bags * l.price_cents, 0),
              counter: theirs("shelf"),
            },
          };
        });
      }),

    stop: (at: At, id: string) =>
      read(at, async (trx, now) => {
        const steps = await trx
          .selectFrom("batch_stop_step")
          .select(["step", "note", "done_by", "done_at"])
          .where("batch_stop_id", "=", id)
          .execute();
        return asSystem(trx, async () => {
          const s = await trx
            .selectFrom("batch_stop as s")
            .innerJoin("product as p", "p.id", "s.product_id")
            .selectAll("s")
            .select("p.name")
            .where("s.id", "=", id)
            .where("s.roastery_id", "=", at.shopId)
            .executeTakeFirst();
          if (!s) throw new NotFound("stop");
          const shop = await zoneOf(trx, now, at.shopId);
          const people = await trx
            .selectFrom("batch_stop_order")
            .select(["order_id", "read_at", "choice"])
            .where("batch_stop_id", "=", id)
            .execute();
          const refunded = await trx
            .selectFrom("refund")
            .select((e) => e.fn.coalesce(e.fn.sum<number>("amount_cents"), e.lit(0)).as("n"))
            .where("order_id", "in", people.length > 0 ? people.map((p) => p.order_id) : [NOBODY])
            .where("created_at", ">=", s.stopped_at)
            .where("reason", "=", "batch_stopped")
            .executeTakeFirst();
          const reports = await trx
            .selectFrom("problem_report")
            .select((e) => e.fn.countAll<number>().as("n"))
            .where("product_id", "=", s.product_id)
            .where("roasted_on", "=", s.roasted_on)
            .where("created_at", "<", s.stopped_at)
            .executeTakeFirstOrThrow();
          const names = await firstNamesOf(
            trx,
            steps.map((x) => x.done_by),
          );
          const stay = await boxesThatStay(trx, at.shopId);
          const boxes = await trx
            .selectFrom("orders")
            .select(["id", "number", "pickup_name", "name_for_counter", "hides_name", "ship_to"])
            .where("id", "in", people.length > 0 ? people.map((p) => p.order_id) : [NOBODY])
            .where("id", "in", stay.size > 0 ? [...stay.keys()] : [NOBODY])
            .orderBy("number")
            .execute();
          const cafes = await trx
            .selectFrom("wholesale_order_line as l")
            .innerJoin("wholesale_order as o", "o.id", "l.order_id")
            .innerJoin("company as c", "c.id", "o.company_id")
            .select(["o.number", "c.name as company", "c.phone"])
            .where("o.roastery_id", "=", at.shopId)
            .where("o.status", "=", "out")
            .where("l.product_id", "=", s.product_id)
            .where(sql<boolean>`coalesce(l.roasted_on, o.roast_on) = ${s.roasted_on}`)
            .orderBy("c.name")
            .orderBy("o.number")
            .execute();
          return {
            id: s.id,
            kind: s.kind,
            coffee: s.name,
            roastedOn: s.roasted_on,
            ...whatIsTold({ message: s.message, toldAt: s.told_at }),
            stoppedAt: s.stopped_at,
            stoppedBy: s.stopped_by,
            toldAt: s.told_at,
            chooseBy: s.choose_by,
            reopenedAt: s.reopened_at,
            timeZone: shop.timeZone,
            people: people.length,
            read: people.filter((p) => p.read_at !== null).length,
            newBags: people.filter((p) => p.choice === "new_bag").length,
            refunds: people.filter((p) => p.choice === "refund").length,
            undecided: people.filter((p) => p.choice === null).length,
            boxes: boxes.flatMap((o) => {
              const why = stay.get(o.id);
              return why ? [{ number: o.number, name: nameAtShop(o), why }] : [];
            }),
            cafes,
            refunded: Number(refunded?.n ?? 0),
            reportsBefore: Number(reports.n),
            steps: (["shelf", "cafes", "own_website", "counter_sign", "written_down"] as const).map(
              (step) => {
                const done = steps.find((x) => x.step === step);
                return {
                  step,
                  done: done !== undefined,
                  by: done ? (names.get(done.done_by) ?? null) : null,
                  at: done?.done_at ?? null,
                  note: done?.note ?? null,
                };
              },
            ),
          };
        });
      }),
  };
}
