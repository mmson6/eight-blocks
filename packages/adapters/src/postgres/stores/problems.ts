import {
  localTime,
  NotFound,
  type Problems,
  plainDate,
  REPORTS_COUNT_DAYS,
  type Remedy,
  reportNow,
  type StopRecord,
  type Stops,
} from "@eightblocks/core";
import { type Selectable, sql } from "kysely";
import type { Scoped } from "../actor";
import { knownCustomer } from "../customer";
import { heldBackIn, IS_OF_STOP, isOf, linesFrom, STOP_COUNTS } from "../open-matters";
import { reportFacts } from "../report-now";
import { asSystem } from "../roles";
import type { DB } from "../schema";
import { talksNow } from "../talk-now";
import { tellLockScreens } from "./lock-screens";

const BEANS = ["old_date", "burnt_or_stale", "bad_smell_or_mold", "foreign_object"];

export function problemStore(trx: Scoped): Problems {
  return {
    counts: ({ person, productId, roastedOn, at, without }) =>
      asSystem(trx, async () => {
        const since = new Date(at.getTime() - REPORTS_COUNT_DAYS * 86_400_000);
        const { rows } = await sql<{ mine: number; roast: number; taste: Date | null }>`
          with theirs as (
            select o.id from orders o where o.customer_id = ${knownCustomer(person)})
          select
            (select count(*)::int from problem_report r
              where r.order_id in (select id from theirs) and r.created_at >= ${since}
                and r.status <> 'closed' and r.id is distinct from ${without}::uuid) as mine,
            (select count(distinct r.order_id)::int from problem_report r
              where r.product_id = ${productId}::uuid and r.roasted_on = ${roastedOn}::date
                and r.reason = any (${BEANS}) and r.status not in ('declined', 'closed')
                and r.id is distinct from ${without}::uuid) as roast,
            (select max(f.created_at) from refund f
              where f.order_id in (select id from theirs) and f.reason = 'taste') as taste
        `.execute(trx);
        const r = rows[0];
        return {
          byCustomer: r?.mine ?? 0,
          aboutRoast: r?.roast ?? 0,
          tasteRefundOn: r?.taste ? localTime(r.taste, "UTC").day : null,
        };
      }),

    openLike: (orderId, itemId, kind) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("problem_report")
          .select(["id", "photo_keys"])
          .where("order_id", "=", orderId)
          .where(sql<boolean>`order_item_id is not distinct from ${itemId}::uuid`)
          .where("reason", "=", kind)
          .where("status", "not in", ["approved", "declined", "closed"])
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!r) return null;
        return {
          id: r.id,
          state: reportNow((await reportFacts(trx, [r.id]))(r.id)),
          photos: r.photo_keys,
        };
      }),

    add: (r) =>
      asSystem(trx, async () =>
        trx
          .insertInto("problem_report")
          .values({
            order_id: r.order.id,
            order_item_id: r.item?.id ?? null,
            product_id: r.item?.productId ?? null,
            roasted_on: r.item?.roastedOn ?? null,
            reported_by: r.by.userId && r.by.userId !== "guest" ? r.by.userId : null,
            reason: r.kind,
            bags: r.bags,
            wants: r.wants,
            amount_cents: r.amount,
            note: r.note,
            photo_keys: [...r.photos],
            answers: JSON.stringify(r.answers),
            status: r.status,
            decided_by: r.decidedBy,
            decided_at: r.decidedBy ? r.at : null,
            first_answer_at: r.decidedBy ? r.at : null,
            cost_on: r.costOn,
            call_phone: r.phone,
            created_at: r.at,
            ...(r.status === "closed" ? { closed_because: "nothing_wrong" as const } : {}),
          })
          .returning("id")
          .executeTakeFirstOrThrow(),
      ),

    goOn: (id, c) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("problem_report")
          .set({
            status: c.status,
            bags: c.bags,
            wants: c.wants as Remedy,
            amount_cents: c.amount,
            ...(c.note ? { note: c.note } : {}),
            answers: sql`answers || ${JSON.stringify(c.answers)}::jsonb`,
            ...(c.photos.length > 0
              ? { photo_keys: sql`photo_keys || ${sql.val([...c.photos])}::text[]` }
              : {}),
            decided_by: c.decidedBy,
            decided_at: c.decidedBy ? c.at : null,
            ...(c.decidedBy ? { first_answer_at: c.at } : {}),
            cost_on: c.costOn,
            call_phone: c.phone,
          })
          .where("id", "=", id)
          .execute();
      }),

    get: async (id) => {
      // As the person who asks, so nobody opens the report of somebody else.
      const seen = await trx
        .selectFrom("problem_report")
        .select("id")
        .where("id", "=", id)
        .executeTakeFirst();
      if (!seen) throw new NotFound("report");
      return asSystem(trx, async () => {
        const r = await trx
          .selectFrom("problem_report")
          .select(["order_id", "reason", "order_item_id", "bags", "wants", "answers"])
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirstOrThrow();
        return {
          ...(await reportFacts(trx, [id]))(id),
          id,
          orderId: r.order_id,
          kind: r.reason,
          itemId: r.order_item_id,
          bags: r.bags,
          wants: r.wants,
          answers: r.answers as unknown as Record<string, string>,
        };
      });
    },

    decide: (id, d) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("problem_report")
          .set({
            status: d.status,
            decided_by: d.by,
            decided_at: d.status === "approved" || d.status === "declined" ? d.at : null,
            first_answer_at: sql`coalesce(first_answer_at, ${d.at})`,
            ...(d.costOn ? { cost_on: d.costOn } : {}),
            ...(d.answer === null ? {} : { answer: d.answer }),
            // "Only for this call": whoever closes the call takes the number out.
            call_phone: null,
          })
          .where("id", "=", id)
          .execute();
      }),

    lookAgain: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("problem_report")
          .set({
            status: "second_look",
            second_look_at: o.at,
            second_note: o.note,
            second_photo_keys: [...o.photos],
          })
          .where("id", "=", id)
          .execute();
      }),

    hasGiven: (id, look) =>
      asSystem(trx, async () => {
        const money = await trx
          .selectFrom("refund")
          .select("id")
          .where("problem_report_id", "=", id)
          .where("look", "=", look)
          .executeTakeFirst();
        if (money) return true;
        const bag = await trx
          .selectFrom("orders")
          .select("id")
          .where("replaces_report_id", "=", id)
          .where("status", "!=", "cancelled")
          .executeTakeFirst();
        return bag !== undefined;
      }),

    close: (id, why) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("problem_report")
          .set({ status: "closed", closed_because: why, call_phone: null })
          .where("id", "=", id)
          .execute();
        await trx
          .updateTable("shop_question")
          .set({ answer: "no_answer", answered_at: sql`now()` })
          .where("problem_report_id", "=", id)
          .where("answer", "is", null)
          .execute();
      }),

    quietSince: (since) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("problem_report")
          .select("id")
          .where("status", "in", ["tip_given", "waits_for_photo"])
          .where("created_at", "<", since)
          .limit(200)
          .execute();
        return rows.map((r) => r.id);
      }),

    waitForUs: (now) =>
      asSystem(trx, async () => {
        const waits = async (table: "problem_report" | "support_thread", status: readonly string[]) => {
          const { rows } = await sql<{ id: string }>`
            select id from ${sql.table(table)} where status = any(${[...status]}) order by created_at limit 200`.execute(
            trx,
          );
          return rows.map((r) => r.id);
        };
        const [reports, talks] = [
          await waits("problem_report", ["open", "second_look"]),
          await waits("support_thread", ["open"]),
        ];
        const [factsOf, stateOf] = [await reportFacts(trx, reports), await talksNow(trx, talks, now)];
        return [...reports.map((id) => reportNow(factsOf(id))), ...talks.map(stateOf)];
      }),

    askShop: (q) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("shop_question")
          .values({
            problem_report_id: q.reportId,
            roastery_id: q.roasteryId,
            asked_at: q.at,
            answer_by: q.answerBy,
          })
          .onConflict((c) => c.column("problem_report_id").doNothing())
          .execute();
      }),

    answerShop: (reportId, o) =>
      asSystem(trx, async () => {
        const done = await trx
          .updateTable("shop_question")
          .set({ answer: o.answer, note: o.note, answered_by: o.by, answered_at: o.at })
          .where("problem_report_id", "=", reportId)
          .where("answer", "is", null)
          .executeTakeFirst();
        return done.numUpdatedRows === 1n;
      }),

    unanswered: (now) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("shop_question")
          .select("problem_report_id")
          .where("answer", "is", null)
          .where("answer_by", "<=", now)
          .orderBy("answer_by")
          .limit(200)
          .execute();
        return rows.map((r) => r.problem_report_id);
      }),

    shopSays: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("problem_report")
          .set(
            o.agrees
              ? { roastery_agreed_at: o.at }
              : {
                  roastery_agreed_at: null,
                  roastery_disagreed_at: o.at,
                  roastery_disagrees_note: o.note,
                  roastery_photo_keys: [...o.photos],
                },
          )
          .where("id", "=", id)
          .execute();
      }),

    // As the person themselves: anybody on the team may add one.
    addOwn: (roasteryId, by, p, at) =>
      trx
        .insertInto("own_problem")
        .values({
          roastery_id: roasteryId,
          place: p.place,
          happened_on: p.on,
          kind: p.kind,
          product_id: p.productId,
          roasted_on: p.roastedOn,
          solved_with: p.solvedWith,
          cost_cents: p.cost,
          note: p.note,
          added_by: by,
          created_at: at,
        })
        .returning("id")
        .executeTakeFirstOrThrow(),
  };
}

const stopRecord = (s: Selectable<DB["batch_stop"]>): StopRecord => ({
  id: s.id,
  shopId: s.roastery_id,
  productId: s.product_id,
  roastedOn: s.roasted_on,
  kind: s.kind,
  message: s.message,
  stoppedAt: s.stopped_at,
  toldAt: s.told_at,
  chooseBy: s.choose_by,
  reopenedAt: s.reopened_at,
});

export function stopStore(trx: Scoped, now: () => Date): Stops {
  /** A bag that nobody shall drink leaves the lock screens at once, and comes back when the coffee is fine after all. */
  const tellThoseWith = (stopId: string) =>
    tellLockScreens(
      trx,
      sql`select i.order_id from batch_stop s
            join lateral ${linesFrom(sql.ref("s.roastery_id"), sql.ref("s.roasted_on"))} i on i.quantity > 0
            join product_variant v on v.id = i.product_variant_id
          where s.id = ${stopId} and ${isOf(sql.ref("s.product_id"))}`,
      now(),
    );
  return {
    running: (productId, roastedOn, kind) =>
      asSystem(trx, async () => {
        const s = await trx
          .selectFrom("batch_stop")
          .selectAll()
          .where("product_id", "=", productId)
          .where("roasted_on", "=", roastedOn)
          .where("kind", "=", kind)
          .where("reopened_at", "is", null)
          .executeTakeFirst();
        return s ? stopRecord(s) : null;
      }),

    add: (o) =>
      asSystem(trx, async () => {
        const stop = await trx
          .insertInto("batch_stop")
          .values({
            roastery_id: o.shop.id,
            product_id: o.productId,
            roasted_on: o.roastedOn,
            batch_numbers: [...(o.batchNumbers ?? [])],
            kind: o.kind,
            stopped_by: o.by,
            actor: o.actor,
            message: o.message,
            stopped_at: o.now,
          })
          .returningAll()
          .executeTakeFirstOrThrow();
        await tellThoseWith(stop.id);
        return stopRecord(stop);
      }),

    get: (id) =>
      asSystem(trx, async () => {
        const s = await trx
          .selectFrom("batch_stop")
          .selectAll()
          .where("id", "=", id)
          .forNoKeyUpdate()
          .executeTakeFirst();
        if (!s) throw new NotFound("stop");
        return stopRecord(s);
      }),

    takeOffShelf: (productId, roastedOn) =>
      asSystem(trx, async () => {
        await sql`
          update product_variant set ready_quantity = 0
          where ready_roasted_on = ${roastedOn}
            and (product_id = ${productId}
                 or product_id in (select x.set_id from product_set_item x where x.product_id = ${productId}))`.execute(
          trx,
        );
      }),

    isStopped: (productId, roastedOn) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ is: boolean }>`
          select exists (
            select 1 from batch_stop s where s.roasted_on = ${roastedOn} and s.reopened_at is null
              and (s.product_id = ${productId}
                   or s.product_id in (select x.product_id from product_set_item x where x.set_id = ${productId}))) as is`.execute(
          trx,
        );
        return rows[0]?.is ?? false;
      }),

    whoHasIt: (productId, roastedOn, { alsoRefunded }) =>
      asSystem(trx, async () => {
        // A bag that stayed in the shop when they came for the other one (`withoutTheStopped`) may have been in their hands all the same.
        const stayed = sql<boolean>`${alsoRefunded} and i.quantity = 0 and i.left_out_bags > 0
          and exists (select 1 from refund f where f.order_id = o.id and f.reason = 'batch_stopped')`;
        const { rows } = await sql<{ orderId: string; bags: number; open: number }>`
          select o.id as "orderId", sum(case when i.quantity > 0 then i.quantity else i.left_out_bags end) as bags,
            sum(greatest(0, i.quantity - i.money_back_bags - coalesce(
              (select sum(n.quantity) from order_item n where n.instead_of_id = i.id), 0))) as open
          from product p cross join lateral ${linesFrom(sql.ref("p.roastery_id"), sql`${roastedOn}::date`)} i
            join product_variant v on v.id = i.product_variant_id join orders o on o.id = i.order_id
          where p.id = ${productId} and (i.quantity > 0 or (${stayed})) and not o.is_test and ${isOf(productId)}
            and (o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped', 'fulfilled', 'expired')
                 -- Nobody has to have pressed anything: who tells us that a bag tastes burnt has it in the kitchen.
                 or (${alsoRefunded} and o.status = 'refunded' and i.roasted_on is not null))
          group by o.id order by o.id`.execute(trx);
        return rows;
      }),

    removeOrder: (stopId, orderId) =>
      asSystem(trx, async () => {
        await trx
          .deleteFrom("batch_stop_order")
          .where("batch_stop_id", "=", stopId)
          .where("order_id", "=", orderId)
          .execute();
      }),

    gaveAway: (orderId, isGone) =>
      asSystem(trx, async () => {
        if (!isGone) {
          const back = trx.updateTable("batch_stop_order").set({ left_all_the_same: false });
          await back.where("order_id", "=", orderId).execute();
          return;
        }
        await sql`
          insert into batch_stop_order (batch_stop_id, order_id, bags, left_all_the_same)
          select s.id, i.order_id, sum(i.quantity), true
          from order_item i join product_variant v on v.id = i.product_variant_id
            join batch_stop s on s.reopened_at is null and ${IS_OF_STOP}
          where i.order_id = ${orderId} and i.quantity > 0 group by s.id, i.order_id
          on conflict (batch_stop_id, order_id) do update set left_all_the_same = true`.execute(trx);
      }),

    addOrder: (stopId, orderId, bags) =>
      asSystem(trx, async () => {
        await trx
          .insertInto("batch_stop_order")
          .values({ batch_stop_id: stopId, order_id: orderId, bags })
          .onConflict((c) => c.doNothing())
          .execute();
      }),

    notCounted: () =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ stopId: string; orderId: string; bags: number; open: number }>`
          select s.id as "stopId", o.id as "orderId", sum(i.quantity) as bags,
            sum(greatest(0, i.quantity - i.money_back_bags - coalesce(
              (select sum(n.quantity) from order_item n where n.instead_of_id = i.id), 0))) as open
          from batch_stop s
          join lateral ${linesFrom(sql.ref("s.roastery_id"), sql.ref("s.roasted_on"))} i on i.quantity > 0
          join product_variant v on v.id = i.product_variant_id
          join orders o on o.id = i.order_id
          where s.reopened_at is null and not o.is_test
            and ${isOf(sql.ref("s.product_id"))}
            and o.status in ('placed', 'scheduled', 'roasted', 'ready', 'shipped', 'fulfilled', 'expired')
            and not exists (select 1 from batch_stop_order b where b.batch_stop_id = s.id and b.order_id = o.id)
          group by s.id, o.id
          -- Safe to drink, and settled before the stop: then nobody has to hear of it ("stopBatch").
          having s.kind = 'safety' or sum(greatest(0, i.quantity - i.money_back_bags - coalesce(
              (select sum(n.quantity) from order_item n where n.instead_of_id = i.id), 0))) > 0
          order by s.stopped_at, o.id`.execute(trx);
        return rows;
      }),

    told: (id, o) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("batch_stop")
          .set({ message: o.message, told_at: o.at, choose_by: o.chooseBy })
          .where("id", "=", id)
          .execute();
      }),

    toTell: (stopId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ orderId: string }>`
          select order_id as "orderId" from batch_stop_order
          where batch_stop_id = ${stopId} and (choice is null or choice = 'settled')`.execute(trx);
        return rows;
      }),

    notOpened: (since) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          stopId: string;
          orderId: string;
          kind: StopRecord["kind"];
          toldAt: Date;
          timeZone: string;
        }>`
          select s.id as "stopId", b.order_id as "orderId", s.kind, s.told_at as "toldAt", r.timezone as "timeZone"
          from batch_stop s join batch_stop_order b on b.batch_stop_id = s.id join roastery r on r.id = s.roastery_id
          where s.told_at > ${since} and s.reopened_at is null and b.read_at is null
            -- Money or a new bag does not make it safe to drink. Only whoever has chosen has read it.
            and (b.choice is null or (s.kind = 'safety' and b.choice <> 'other_roast' and (b.choice = 'settled' or b.chosen_by = 'time')))
          order by s.id, b.order_id`.execute(trx);
        return rows;
      }),

    runningOn: (orderId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<Selectable<DB["batch_stop"]>>`
          select s.* from batch_stop s where s.reopened_at is null and exists (
            select 1 from order_item i join product_variant v on v.id = i.product_variant_id
            where i.order_id = ${orderId} and i.quantity > 0 and ${IS_OF_STOP})`.execute(trx);
        return rows.map(stopRecord);
      }),

    whoWasTold: (stopId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{ id: string }>`
          select b.order_id as id from batch_stop_order b join batch_stop s on s.id = b.batch_stop_id
          where s.id = ${stopId} and s.told_at is not null
            and (b.choice is null or b.choice = 'settled' or b.chosen_at > s.told_at)
          order by b.order_id`.execute(trx);
        return rows.map((r) => r.id);
      }),

    choiceOf: (stopId, orderId) =>
      asSystem(trx, async () => {
        const r = await trx
          .selectFrom("batch_stop_order")
          .select("choice")
          .where("batch_stop_id", "=", stopId)
          .where("order_id", "=", orderId)
          .forNoKeyUpdate()
          .executeTakeFirst();
        return r?.choice ?? null;
      }),

    openOf: (orderId) =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("batch_stop as s")
          .innerJoin("batch_stop_order as b", "b.batch_stop_id", "s.id")
          .selectAll("s")
          .where("b.order_id", "=", orderId)
          .where("b.choice", "is", null)
          .orderBy("s.id")
          .forNoKeyUpdate("s")
          .execute();
        return rows.map(stopRecord);
      }),

    choose: (stopId, orderId, option, by, at) =>
      asSystem(trx, async () => {
        await trx
          .updateTable("batch_stop_order")
          .set({ choice: option, chosen_by: by, chosen_at: at })
          .where("batch_stop_id", "=", stopId)
          .where("order_id", "=", orderId)
          .where("choice", "is", null)
          .execute();
      }),

    waiting: () =>
      asSystem(trx, async () => {
        const rows = await trx
          .selectFrom("batch_stop_order as b")
          .innerJoin("batch_stop as s", "s.id", "b.batch_stop_id")
          .innerJoin("roastery as r", "r.id", "s.roastery_id")
          .select(["b.batch_stop_id", "b.order_id", "s.kind", "s.told_at", "s.choose_by", "r.timezone"])
          .where("b.choice", "is", null)
          .where("s.told_at", "is not", null)
          .execute();
        return rows.flatMap((r) =>
          r.told_at && r.choose_by
            ? [
                {
                  stopId: r.batch_stop_id,
                  orderId: r.order_id,
                  kind: r.kind,
                  toldAt: r.told_at,
                  chooseBy: plainDate(r.choose_by),
                  timeZone: r.timezone,
                },
              ]
            : [],
        );
      }),

    reopen: (id, at) =>
      asSystem(trx, async () => {
        await trx.updateTable("batch_stop").set({ reopened_at: at }).where("id", "=", id).execute();
        await tellThoseWith(id);
      }),

    whyHeldBack: (orderId) =>
      asSystem(trx, async () => {
        const { rows } = await sql<{
          id: string;
          kind: "safety" | "quality";
          stopped_at: Date;
          is_fine: boolean;
        }>`
          select s.id, s.kind, s.stopped_at, s.reopened_at is not null as is_fine from batch_stop s
          left join batch_stop_order b on b.batch_stop_id = s.id and b.order_id = ${orderId}
          where (s.reopened_at is null or (b.order_id is not null and ${STOP_COUNTS}))
            and exists (select 1 from order_item i join product_variant v on v.id = i.product_variant_id
                        where i.order_id = ${orderId} and i.quantity > 0 and ${IS_OF_STOP})
          order by s.reopened_at is not null, s.kind desc, s.stopped_at limit 1`.execute(trx);
        const [s] = rows;
        return s ? { stopId: s.id, kind: s.kind, stoppedAt: s.stopped_at, isFineAgain: s.is_fine } : null;
      }),

    heldBack: (orderId, before) =>
      asSystem(trx, async () => (await heldBackIn(trx, [orderId], before)).get(orderId) ?? []),

    // As the person themselves.
    tick: async (stop, step, o) => {
      await trx
        .deleteFrom("batch_stop_step")
        .where("batch_stop_id", "=", stop.id)
        .where("step", "=", step)
        .execute();
      if (!o.done) return;
      await trx
        .insertInto("batch_stop_step")
        .values({
          batch_stop_id: stop.id,
          roastery_id: stop.shopId,
          step,
          note: o.note,
          done_by: o.by,
          done_at: o.at,
        })
        .execute();
    },
  };
}
