import { firstOfMonth, type Numbers, type Who } from "@eightblocks/core";
import { type Insertable, sql, type Updateable } from "kysely";
import type { Scoped } from "../actor";
import { changesNothing } from "../changes";
import type { DB } from "../schema";
import { costRows } from "./numbers-costs";
import { fileRows } from "./numbers-files";
import { greenRows } from "./numbers-green";
import { peopleRows } from "./numbers-people";
import { readNumbers } from "./numbers-read";
import { ownRows } from "./numbers-rows";
import { mustWorkAt } from "./shops";
import { cutOutTyped } from "./typed-days";

/**
 * The owner's numbers. Every row is read and written as the person who asks. There is no `asSystem` around any of
 * these tables: the role of our own code has no right on them (docs/NUMBERS.md, part 5).
 */
export function numberStore(trx: Scoped, who: Who, now: () => Date): Numbers {
  const { save, forget } = ownRows(trx, who);

  return {
    ...readNumbers(trx, who, now),
    ...greenRows(trx, who),
    ...costRows(trx, who),
    ...fileRows(trx, who),
    ...peopleRows(trx, who, now),
    async start(shopId, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .insertInto("numbers_setting")
        .values({ roastery_id: shopId, started_at: at, updated_at: at })
        .onConflict((c) => c.doNothing())
        .execute();
    },

    async setting(shopId, set, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const change: Updateable<DB["numbers_setting"]> = {
        updated_at: at,
        ...(set.startDone ? { start_done_at: at } : {}),
        cash_floor_cents: set.cashFloor,
        income_tax_bps: set.incomeTaxBps,
        sales_tax_every: set.salesTaxEvery,
        wholesale_lb_cents: set.wholesaleLb,
        wholesale_bag_lb: set.wholesaleBagLb,
        wholesale_bag_cents: set.wholesaleBag,
        sells_drinks_too: set.sellsDrinks,
        drinks_cost_bps: set.drinksCostBps,
      };
      await trx
        .insertInto("numbers_setting")
        .values({ roastery_id: shopId, started_at: at, ...change } as Insertable<DB["numbers_setting"]>)
        .onConflict((c) => c.column("roastery_id").doUpdateSet(change))
        .execute();
    },

    async rate(shopId, place, rate, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        card_rate_bps: rate.rateBps,
        card_fixed_cents: rate.fixed,
        box_cents: rate.box,
        free_postage_cents: rate.freePostage,
        updated_at: at,
      };
      await trx
        .insertInto("place_rate")
        .values({ roastery_id: shopId, place, ...set })
        .onConflict((c) => c.columns(["roastery_id", "place"]).doUpdateSet(set))
        .execute();
    },

    async loss(shopId, coffeeId, lossBps, from, at) {
      const set = { loss_bps: lossBps, comes_from: from, updated_at: at };
      await trx
        .insertInto("coffee_loss")
        .values({ product_id: coffeeId, roastery_id: shopId, ...set })
        .onConflict((c) => c.column("product_id").doUpdateSet(set))
        .execute();
    },

    async price(shopId, lotId, centsPerLb, on, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const last = await trx
        .selectFrom("green_purchase")
        .select(["id", "pounds"])
        .where("green_lot_id", "=", lotId)
        .where("roastery_id", "=", shopId)
        .orderBy(sql`arrived_on desc nulls last`)
        .orderBy("created_at", "desc")
        .executeTakeFirst();
      // Typed over: a price that stood alone takes the new one. An invoice stays what it was.
      if (last && Number(last.pounds) === 0) {
        await trx
          .updateTable("green_purchase")
          .set({ cents_per_lb: centsPerLb, added_by: by })
          .where("id", "=", last.id)
          .execute();
        return;
      }
      await trx
        .insertInto("green_purchase")
        .values({
          roastery_id: shopId,
          green_lot_id: lotId,
          pounds: 0,
          cents_per_lb: centsPerLb,
          arrived_on: on,
          added_by: by,
          created_at: at,
        })
        .execute();
    },

    async packaging(shopId, sizeId, amount, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { packaging_cents: amount, updated_at: at };
      await trx
        .insertInto("bag_cost")
        .values({ product_variant_id: sizeId, roastery_id: shopId, ...set })
        .onConflict((c) => c.column("product_variant_id").doUpdateSet(set))
        .execute();
    },

    async total(shopId, t, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await cutOutTyped(trx, shopId, t.place, t.what, t.from, t.until);
      await trx
        .insertInto("sales_total")
        .values({
          roastery_id: shopId,
          place: t.place,
          what: t.what,
          starts_on: t.from,
          ends_on: t.until,
          amount_cents: t.amount,
          typed_by: by,
          updated_at: at,
        })
        .execute();
    },

    async forgetTotals(shopId, place, what, from, until) {
      await mustWorkAt(trx, who, shopId, "manager");
      await cutOutTyped(trx, shopId, place, what, from, until);
    },

    async balance(shopId, on, amount, by) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { amount_cents: amount, typed_by: by };
      await trx
        .insertInto("bank_balance")
        .values({ roastery_id: shopId, on_date: on, ...set })
        .onConflict((c) => c.columns(["roastery_id", "on_date"]).doUpdateSet(set))
        .execute();
    },

    async notSold(shopId, row, by, at) {
      await mustWorkAt(trx, who, shopId);
      await trx
        .insertInto("coffee_not_sold")
        .values({
          roastery_id: shopId,
          product_id: row.coffeeId,
          on_date: row.on,
          pounds: row.pounds,
          because: row.because,
          added_by: by,
          created_at: at,
        })
        .execute();
    },

    async file(shopId, f) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        period_end: f.until,
        due_on: f.dueOn,
        sheet: JSON.stringify(f.sheet),
        filed_on: f.filedOn,
        paid_cents: f.paid,
        confirmation: f.confirmation,
      };
      await trx
        .insertInto("tax_filing")
        .values({ roastery_id: shopId, period_start: f.from, ...set })
        .onConflict((c) => c.columns(["roastery_id", "period_start"]).doUpdateSet(set))
        .execute();
    },

    async aside(shopId, a, by, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .insertInto("tax_aside")
        .values({
          roastery_id: shopId,
          kind: a.kind,
          on_date: a.on,
          amount_cents: a.amount,
          for_due_date: a.forDue,
          added_by: by,
          created_at: at,
        })
        .execute();
    },

    async year(shopId, year, set) {
      await mustWorkAt(trx, who, shopId, "manager");
      const change = {
        miles: set.miles,
        home_office_sqft: set.homeOffice,
      };
      if (changesNothing(change)) return;
      await trx
        .insertInto("tax_year")
        .values({ roastery_id: shopId, year, ...change })
        .onConflict((c) => c.columns(["roastery_id", "year"]).doUpdateSet(change))
        .execute();
    },

    saveEvent: (shopId, e, by, at) =>
      save(
        "plan_event",
        shopId,
        e.id,
        {
          name: e.name,
          starts_on: e.from,
          ends_on: e.until,
          again: e.again,
          extra_bags: e.extraBags,
          product_id: e.coffeeId,
        },
        { added_by: by, created_at: at },
      ),

    forgetEvent: (shopId, id) => forget("plan_event", shopId, id),

    saveNote: (shopId, n, by, at) =>
      save(
        "timeline_note",
        shopId,
        n.id,
        { on_date: n.on, about: n.about, body: n.body, every_year: n.everyYear },
        { added_by: by, created_at: at },
      ),

    forgetNote: (shopId, id) => forget("timeline_note", shopId, id),

    async setGoal(shopId, goal, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      await trx
        .updateTable("goal")
        .set({ ended_at: at })
        .where("roastery_id", "=", shopId)
        .where("ended_at", "is", null)
        .execute();
      if (!goal) return;
      await trx
        .insertInto("goal")
        .values({ roastery_id: shopId, amount_cents: goal.amount, by_date: goal.by, created_at: at })
        .execute();
    },

    async monthNote(shopId, month, note, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = { went_well: note.wentWell, to_change: note.toChange, updated_at: at };
      await trx
        .insertInto("month_note")
        .values({ roastery_id: shopId, month: firstOfMonth(month), ...set })
        .onConflict((c) => c.columns(["roastery_id", "month"]).doUpdateSet(set))
        .execute();
    },

    async answerStep(shopId, step, answer, at) {
      await mustWorkAt(trx, who, shopId, "manager");
      const set = {
        answer: answer?.as ?? null,
        answered_at: answer ? at : null,
        show_again_on: answer?.showAgainOn ?? null,
      };
      await trx
        .insertInto("review_step")
        .values({
          roastery_id: shopId,
          week_start: step.week,
          kind: step.kind,
          about: step.about,
          due_on: step.due,
          detail: "{}",
          ...set,
        })
        .onConflict((c) => c.columns(["roastery_id", "week_start", "kind", "about"]).doUpdateSet(set))
        .execute();
      // The same thing may have been answered in a week before. Taking it back takes that back, too.
      if (!answer) {
        await trx
          .updateTable("review_step")
          .set(set)
          .where("roastery_id", "=", shopId)
          .where("kind", "=", step.kind)
          .where("about", "=", step.about)
          .where("answer", "is not", null)
          .execute();
      }
    },

    async openedReview(shopId, week, at) {
      await trx
        .updateTable("weekly_review")
        .set({ opened_at: at })
        .where("roastery_id", "=", shopId)
        .where("week_start", "=", week)
        .where("opened_at", "is", null)
        .execute();
    },

    async snapshot(shopId, week) {
      const row = await trx
        .selectFrom("weekly_review")
        .select(["edition", "prepared_at", "numbers"])
        .where("roastery_id", "=", shopId)
        .where("week_start", "=", week)
        .orderBy("edition", "desc")
        .executeTakeFirst();
      return row ? { edition: row.edition, preparedAt: row.prepared_at, numbers: row.numbers } : null;
    },

    async saveSnapshot(shopId, r, at) {
      await trx
        .insertInto("weekly_review")
        .values({
          roastery_id: shopId,
          week_start: r.week,
          edition: r.edition,
          numbers: JSON.stringify(r.numbers),
          missing: [...r.missing],
          prepared_at: at,
        })
        .onConflict((c) => c.doNothing())
        .execute();
    },

    async tell(kind, shopId, about, at) {
      await trx
        .insertInto("outbox")
        .values({ kind, payload: JSON.stringify({ roastery_id: shopId, ...about }), available_at: at })
        .execute();
    },
  };
}
