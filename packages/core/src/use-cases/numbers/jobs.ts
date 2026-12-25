import { usualLoss } from "../../business/roast-loss";
import { localTime } from "../../shared/local-time";
import {
  addDays,
  addMonths,
  daysBetween,
  firstOfMonth,
  mondayOf,
  monthOf,
  type PlainDate,
  weekday,
} from "../../shared/plain-date";
import type { Who } from "../../shared/who";
import type { StartedShop } from "./desk";
import { type NumbersDeps, type OpenNumbers, openNumbers } from "./open";
import { weekPage } from "./review";

// What happens with the numbers without anybody pressing a button (docs/JOBS_AND_MESSAGES.md, part 2). The job reads as
// `numbers`: amounts and dates, and no name, address or email. It writes the review and what the worker shall tell.

const JOB: Who = { kind: "numbers" };
/** Seven in the morning at the shop. */
const REVIEW_AT = 7 * 60;
const DAY_AT = 8 * 60;
/** After Monday morning we look again only when something came in. */
const CHANGED_WITHIN_MS = 25 * 60_000;
export const TELL_GREEN_DAYS = 7;
export const TELL_TAX_DAYS = 10;
/** "The bank gets low": a day in the next six weeks. */
export const TELL_CASH_DAYS = 42;
const KEEP_FILES_DAYS = 30;

export function makeNumbersJobs({ unit, clock }: NumbersDeps) {
  const shops = () => unit.run(JOB, (tx) => tx.numbers.started());
  /** One shop after the other, each in its own transaction, so one broken shop does not stop the rest. */
  const each = async (
    list: readonly StartedShop[],
    work: (at: OpenNumbers, shop: StartedShop) => Promise<void>,
  ): Promise<number> => {
    const failed: unknown[] = [];
    let done = 0;
    for (const shop of list) {
      try {
        await unit.run(JOB, async (tx) => work(await openNumbers(tx, shop.id, clock.now()), shop));
        done++;
      } catch (error) {
        failed.push(error);
      }
    }
    if (failed.length > 0) {
      throw new AggregateError(
        failed,
        `The numbers of ${failed.length} of ${list.length} shops could not be counted`,
      );
    }
    return done;
  };
  const lastWeekOf = (today: PlainDate): PlainDate => addDays(mondayOf(today), -7);

  return {
    /**
     * The week, from Monday 7:00 am on. Everything is in: the review is written, and the owners hear of it. Something is
     * missing: we ask once, and write the review the moment the number is there.
     */
    weeks: async (): Promise<number> => {
      const now = clock.now();
      const due = (await shops()).filter((s) => {
        const local = localTime(now, s.timeZone);
        const isMonday = weekday(local.day) === 1;
        if (isMonday && local.minutes < REVIEW_AT) return false;
        if (s.reviewed !== null && s.reviewed >= lastWeekOf(local.day)) return false;
        const isNew = s.changedAt !== null && now.getTime() - s.changedAt.getTime() < CHANGED_WITHIN_MS;
        return isMonday ? local.minutes < REVIEW_AT + 30 || isNew : isNew;
      });
      return each(due, async (at, shop) => {
        const { tx, book, today } = at;
        const week = lastWeekOf(today);
        if (!book.hasOwnNumbers || book.firstWeek === null || book.firstWeek > week) return;
        const numbers = book.week(week);
        if (numbers.missing.length > 0) {
          if (await tx.once(`numbers missing ${shop.id} ${week}`)) {
            await tx.numbers.tell("number_missing", shop.id, { week }, now);
          }
          return;
        }
        await tx.numbers.saveSnapshot(
          shop.id,
          { week, edition: 1, numbers: await weekPage(at, week), missing: [] },
          now,
        );
        await tx.numbers.tell("week_ready", shop.id, { week }, now);
      });
    },

    /** The first Monday of a month, 7:00 am: the month before. */
    months: async (): Promise<number> => {
      const now = clock.now();
      const due = (await shops()).filter((s) => {
        const local = localTime(now, s.timeZone);
        return weekday(local.day) === 1 && Number(local.day.slice(8)) <= 7 && local.minutes >= REVIEW_AT;
      });
      return each(due, async (at, shop) => {
        const { tx, book, today } = at;
        const month = monthOf(addMonths(firstOfMonth(monthOf(today)), -1));
        if (!book.hasOwnNumbers || book.firstWeek === null || book.firstWeek > firstOfMonth(month)) return;
        // Nobody reads about a month that is not complete. As soon as it is, this week still counts as the first.
        if (book.month(month).missing.length > 0) return;
        if (await tx.once(`numbers month ${shop.id} ${month}`)) {
          await tx.numbers.tell("month_ready", shop.id, { month: firstOfMonth(month) }, now);
        }
      });
    },

    /** Once a day: green to order, a tax date, a day on which the bank gets low, and what the batches say. */
    days: async (): Promise<number> => {
      const now = clock.now();
      const due: StartedShop[] = [];
      for (const s of await shops()) {
        const local = localTime(now, s.timeZone);
        if (local.minutes < DAY_AT) continue;
        const isFirst = await unit.run(JOB, (tx) => tx.once(`numbers day ${s.id} ${local.day}`));
        if (isFirst) due.push(s);
      }
      return each(due, async (at, shop) => {
        const { tx, book, desk, today } = at;

        for (const o of at.orders()) {
          const lotId = o.lines[0]?.lotId;
          if (!lotId || daysBetween(today, o.by) > TELL_GREEN_DAYS) continue;
          // Once for each time it has to be bought. The last purchase says which time this is.
          const last = desk.bought.find((b) => b.lotId === lotId);
          if (desk.bought.some((b) => b.lotId === lotId && b.arrivedOn === null)) continue;
          if (await tx.once(`numbers green ${lotId} ${last?.id ?? "first"}`)) {
            await tx.numbers.tell("order_green", shop.id, { lot_id: lotId, by: o.by }, now);
          }
        }

        const tax = await at.salesTax();
        if (tax && !tax.filed && tax.until < today) {
          const days = daysBetween(today, tax.dueOn);
          if (days === 0 && (await tx.once(`numbers tax ${shop.id} ${tax.from} last`))) {
            await tx.numbers.tell("tax_date", shop.id, { from: tax.from, last_day: tax.dueOn }, now);
          } else if (
            days > 0 &&
            days <= TELL_TAX_DAYS &&
            (await tx.once(`numbers tax ${shop.id} ${tax.from}`))
          ) {
            await tx.numbers.tell("tax_date", shop.id, { from: tax.from, due: tax.dueOn }, now);
          }
        }
        const income = at.incomeTax();
        if (income) {
          const days = daysBetween(today, income.dueOn);
          if (
            days >= 0 &&
            days <= TELL_TAX_DAYS &&
            (await tx.once(`numbers income ${shop.id} ${income.dueOn}`))
          ) {
            await tx.numbers.tell("tax_date", shop.id, { income_due: income.dueOn }, now);
          }
        }

        const bank = await at.bank();
        const low = bank?.plan.underFloorOn ? bank.plan.lowest : null;
        if (low && low.on <= addDays(today, TELL_CASH_DAYS)) {
          // The day moves a little with every sale. One email for the same tight week.
          if (await tx.once(`numbers bank ${shop.id} ${mondayOf(low.on)}`)) {
            await tx.numbers.tell("cash_low", shop.id, { on: low.on }, now);
          }
        }

        // Six batches of their own say more than a table. What somebody typed stays.
        for (const c of book.facts.coffees) {
          if (c.lossFrom === "typed") continue;
          const range = usualLoss(desk.batches.filter((b) => b.coffeeId === c.id).slice(0, 30));
          if (range && range.usualBps !== c.lossBps) {
            await tx.numbers.loss(shop.id, c.id, range.usualBps, "weighed", now);
          }
        }

        // A late file or a corrected number: whoever reads only the review sees the new edition. The old one stays.
        const week = lastWeekOf(today);
        const shown = await tx.numbers.snapshot(shop.id, week);
        if (shown && book.week(week).missing.length === 0) {
          const page = await weekPage(at, week);
          const before = shown.numbers as { readonly kept?: number };
          if (page && before.kept !== page.kept) {
            await tx.numbers.saveSnapshot(
              shop.id,
              { week, edition: shown.edition + 1, numbers: page, missing: [] },
              now,
            );
          }
        }
      });
    },

    /** Files that were sent and never brought in. Their lines hold amounts. */
    tidy: (): Promise<number> =>
      unit.run(JOB, (tx) =>
        tx.numbers.tidyFiles(new Date(clock.now().getTime() - KEEP_FILES_DAYS * 24 * 3_600_000)),
      ),
  };
}
export type NumbersJobs = ReturnType<typeof makeNumbersJobs>;
