import {
  atLocal,
  awaitedOn,
  canAs,
  canSellAgain,
  isAsked,
  isAtTheCounter,
  localTime,
  mailTakesIt,
  mayWriteAs,
  type NobodysBecause,
  NotFound,
  newTimes,
  nobodysBags,
  overdue,
  type ProblemKind,
  plainDate,
  planOf,
  shopNow,
  toKeep,
  type Who,
  windowsOn,
} from "@eightblocks/core";
import { sql } from "kysely";
import { type Scoped, withLook } from "../actor";
import { loadShops } from "../menu";
import { boxesThatStay, CAME_BACK } from "../open-matters";
import { asSystem } from "../roles";
import { nameAtShop, setAsideOf } from "../stores/orders";
import { roleFor } from "../team-role";
import { makeTx } from "../unit";
import { notKeptYet, packedBags } from "./bench";
import { type At, firstNamesOf, isToShip, type LineOnPage, stands, type WorkBase } from "./work-base";

// The frame of a shop’s pages, and what stands on them today.

/** A stopped roast stands on the Today page for so long, if nobody says that its bags are off the shelf. */
const STOP_STANDS_DAYS = 14;
/** A bag that belongs to nobody anymore is looked for so far back. */
const LEFT_DAYS = 60;

export function todayPages(base: WorkBase) {
  const { database, clock, secrets, read, shopOf, lines, idsOf, businessBags, briefOf, roastRows } = base;
  return {
    /** The frame around every page of the shop. */
    frame: (at: At) =>
      withLook(database, at.who, async (trx) => {
        const now = clock.now();
        const userId = at.who.kind === "user" ? at.who.userId : null;
        // A tablet of the shop can do what staff can, and for ten minutes what somebody can who has said "It is me".
        const member =
          at.isUs || userId === null
            ? { role: null, sees_review: false, answers_customers: false }
            : await trx
                .selectFrom("roastery_member")
                .select(["role", "sees_review", "answers_customers"])
                .where("roastery_id", "=", at.shopId)
                .where("user_id", "=", userId)
                .executeTakeFirst();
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
            state: shopNow({
              status: shop.status,
              takesOrders: shop.takesOrders,
              accepts: r.accepts_orders,
              held: r.held_because && {
                because: r.held_because,
                note: r.held_because === "us" ? r.held_note : null,
                licenseEnded: license?.end ? plainDate(license.end) : null,
              },
              pause: { since: r.paused_at, until: shop.pausedUntil, note: r.pause_reason },
              lastOrderOn: notice ? plainDate(notice.last_order_on) : null,
              leftOn: null,
            }),
            leavesOn: notice && r.accepts_orders ? plainDate(notice.last_order_on) : null,
            isPublic: typed === undefined,
            mayReview: at.can.numbers || member.sees_review,
            // A tablet of the shop asks who it is, and then it counts for that person.
            mayWrite:
              member.role !== null &&
              (member.role === "device" || mayWriteAs(member.role, member.answers_customers)),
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
          .select(["r.id", "r.slug", "r.name", "m.role"])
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
            can: canAs(roleFor(r.role)),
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
        const roasts = await roastRows(trx, at.shopId, { now, today, most: 3 });
        const first = roasts[0];
        const ofToday = first?.roast_on === today ? first : null;
        const after = roasts.find((r) => r.roast_on > today && r.state.is !== "roasted");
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
  };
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
