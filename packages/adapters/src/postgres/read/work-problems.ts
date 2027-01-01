import {
  allowedActions,
  disagreeUntil,
  localTime,
  mayShopAnswer,
  NotFound,
  nameFits,
  nextRoastOf,
  type PlainDate,
  type ProblemKind,
  payoutDay,
  plainDate,
  reportAtShop,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { loadMenu, loadShops } from "../menu";
import { reportFacts } from "../report-now";
import { asSystem } from "../roles";
import { counterNameOf, loadOrders, nameAtShop } from "../stores/orders";
import { mustWorkAt } from "../stores/shops";
import {
  type At,
  costOnShop,
  costsOnShop,
  firstNamesOf,
  NEVER_TOLD,
  NOBODY,
  NOT_TOLD_YET,
  SHOP_SEES,
  type WorkPageDeps,
} from "./work-base";
import { batchPages } from "./work-batch";

// Problems as the shop sees them (Web group 14, 7.13, 7.15). Taste reaches it as a total, never as a name.

// Problems as the shop sees them (Web group 14, 7.13, 7.15). Taste reaches it as a total, never as a name.

const MONTHS = 6;

export function makeWorkProblemPages(deps: WorkPageDeps) {
  const { database, clock } = deps;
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
  /** What each of these problems cost the shop: the money that went back, booked on the order that was paid, and the label of a new bag. */
  const costsOf = async (
    trx: Scoped,
    all: readonly { cost_on: string | null; order_id: string; id: string; new_bag_id: string | null }[],
  ): Promise<ReadonlyMap<string, number>> => {
    const theirs = all.filter((r) => r.cost_on === "roastery");
    const refunded = await trx
      .selectFrom("refund")
      .select(["problem_report_id as id", "order_id as paid"])
      .distinct()
      .where("problem_report_id", "in", theirs.length > 0 ? theirs.map((r) => r.id) : [NOBODY])
      .where("amount_cents", ">", 0)
      .execute();
    const back = await costsOnShop(
      trx,
      refunded.map((x) => x.paid),
      ["refund"],
    );
    const labels = await costsOnShop(
      trx,
      theirs.flatMap((r) => (r.new_bag_id ? [r.new_bag_id] : [])),
      ["label", "label_cancelled"],
    );
    return new Map(
      theirs.map((r) => {
        const paid = refunded.find((x) => x.id === r.id)?.paid;
        const refund = paid ? (back.get(paid) ?? 0) : 0;
        return [r.id, Math.max(0, (labels.get(r.new_bag_id) ?? 0) + refund)];
      }),
    );
  };
  return {
    ...batchPages(deps),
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
          const factsOf = await reportFacts(
            trx,
            rows.map((r) => r.id),
          );
          const problems = rows.map((r) => ({
            id: r.id,
            place: "eightblocks" as const,
            on: localTime(r.created_at, shop.timeZone).day,
            kind: r.reason as string,
            name: nameAtShop(r),
            coffee: r.name_snapshot,
            color: colorOf(r.product_id),
            roastedOn: r.roasted_on,
            solvedWith: null,
            cost: costs.get(r.id) ?? 0,
            onUs: r.cost_on === "platform" || r.cost_on === "carrier",
            state: reportAtShop(factsOf(r.id)),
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
              solvedWith: p.solved_with,
              cost: p.cost_cents,
              onUs: false,
              state: { is: "solved", given: "nothing" } as const,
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
          const item = [...order.items, ...order.gone].find((i) => i.id === r.order_item_id) ?? null;
          const items = item ? [item] : order.items;
          const menu = await loadMenu(trx, now, {
            productIds: items.map((i) => i.productId),
            everything: true,
          });
          const coffees = new Map(menu.map((c) => [c.id, c]));
          const coffee = (item && coffees.get(item.productId)) ?? null;

          const newBag = await newBagFor(trx, now, id);
          const refund = await refundFor(trx, id);
          const facts = (await reportFacts(trx, [id]))(id);
          const state = reportAtShop(facts);
          const isOnShop = r.cost_on === "roastery";
          const costs = await costsOf(trx, [
            { cost_on: r.cost_on, order_id: r.order_id, id, new_bag_id: newBag?.id ?? null },
          ]);
          const decidedOn = r.decided_at ? localTime(r.decided_at, zone).day : null;
          return {
            order,
            today: localTime(now, zone).day,
            id: r.id,
            kind: r.reason as ProblemKind,
            state,
            name: nameAtShop(r),
            at: r.created_at,
            note: r.note,
            photos: [...r.photo_keys, ...r.second_photo_keys],
            item,
            items,
            coffees,
            coffee,
            bags: r.bags,
            newBag,
            refund: refund || null,
            pays: r.cost_on,
            cost: isOnShop ? (costs.get(id) ?? 0) : 0,
            label: newBag ? await costOnShop(trx, [newBag.id], ["label", "label_cancelled"]) : 0,
            commissionBack: newBag && isOnShop ? -(await costOnShop(trx, [newBag.id], ["new_bag"])) : 0,
            paidOn: decidedOn && payoutDay(decidedOn),
            mayAnswer: mayShopAnswer(facts),
            disagreeBy: disagreeUntil(facts),
            agreedAt: facts.agreedAt,
            disagreedNote: r.roastery_disagrees_note,
            settledText: r.shop_settled_text,
            silentUntil: r.shop_answer === "no_answer" ? facts.shopAnswersBy : null,
            question:
              state.is === "asks_shop"
                ? {
                    handedOver: await handedOver(trx, order.id),
                    sameName: r.fulfilled_at
                      ? await sameNames(trx, { shop: at.shopId, order: order.id, zone }, r, r.fulfilled_at)
                      : [],
                    nextRoast: (coffee && nextRoastOf(coffee)?.roastOn) ?? null,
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
  };
}

// ---- The parts of one problem ----

/** The bags that they get for it. */
async function newBagFor(trx: Scoped, now: Date, report: string) {
  const newBag = await trx
    .selectFrom("orders")
    .select(["id", "number", "roast_date"])
    .where("replaces_report_id", "=", report)
    .where("status", "!=", "cancelled")
    .orderBy("created_at", "desc")
    .limit(1)
    .executeTakeFirst();
  if (!newBag) return null;
  const [order] = await loadOrders(trx, now, [newBag.id]);
  return {
    id: newBag.id,
    number: newBag.number,
    roastOn: newBag.roast_date,
    mayTakeFromShelf: order ? allowedActions(order, "roastery", now).includes("from_shelf") : false,
  };
}

async function refundFor(trx: Scoped, report: string): Promise<number> {
  const refund = await trx
    .selectFrom("refund")
    .select((e) => e.fn.sum<number>("amount_cents").as("n"))
    .where("problem_report_id", "=", report)
    .executeTakeFirst();
  return Number(refund?.n ?? 0);
}

async function handedOver(trx: Scoped, order: string) {
  const handed = await trx
    .selectFrom("order_event")
    .select(["occurred_at", "actor_user_id", "proof"])
    .where("order_id", "=", order)
    .where("kind", "=", "handed_over")
    .orderBy("occurred_at", "desc")
    .limit(1)
    .executeTakeFirst();
  if (!handed) return null;
  const names = await firstNamesOf(trx, [handed.actor_user_id]);
  return { at: handed.occurred_at, by: names.get(handed.actor_user_id ?? "") ?? null, proof: handed.proof };
}

/** Whoever picked something up on that day and is called like them: one of them may have the bag. */
async function sameNames(
  trx: Scoped,
  of: { readonly shop: string; readonly order: string; readonly zone: string },
  them: Parameters<typeof counterNameOf>[0],
  gotAt: Date,
) {
  const first = (name: string | null) => (name ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const theirs = first(counterNameOf(them));
  const others = await trx
    .selectFrom("orders")
    .select(["number", "pickup_name", "name_for_counter", "hides_name", "fulfilled_at"])
    .where("roastery_id", "=", of.shop)
    .where("id", "!=", of.order)
    .where("fulfillment", "=", "pickup")
    .where(sql<boolean>`(fulfilled_at at time zone ${of.zone})::date = ${localTime(gotAt, of.zone).day}`)
    .execute();
  return others.flatMap((o) => {
    const name = counterNameOf(o);
    const called = first(name);
    // Nora for Noor: whoever hands out a bag hears the name, and does not see it.
    const isLike = nameFits(theirs, called) !== null || nameFits(called, theirs) !== null;
    return o.fulfilled_at && isLike ? [{ name, at: o.fulfilled_at, isSame: called === theirs }] : [];
  });
}
