import type { Cents } from "../shared/money";
import { addDays, daysBetween, type PlainDate } from "../shared/plain-date";

/**
 * Everything the Monday review can ask an owner to do ("Three things for this week", Web 15.1 and 5.59).
 * When each one is found, and what it is worth: docs/NUMBERS.md, section 4. `review_step.kind` allows the
 * same names, and a test compares the two lists.
 *
 * `dated`: it helps only until a day. `quiet`: the answer beside the button. "done" is for things that
 * have to happen anyway ("I ordered it", "I filed it"), "not_now" for everything an owner may refuse.
 */
export const STEPS = {
  order_green: { dated: true, quiet: "done", page: "16.5" },
  sales_tax: { dated: true, quiet: "done", page: "17.5" },
  income_tax: { dated: true, quiet: "done", page: "17.7" },
  tax_rate: { dated: true, quiet: "done", page: "17.5" },
  license: { dated: true, quiet: "done", page: "6.6" },
  page_date: { dated: true, quiet: "not_now", page: "8.2" },
  cash_tight: { dated: true, quiet: "not_now", page: "16.11" },
  renewal: { dated: true, quiet: "not_now", page: "17.4" },
  season: { dated: true, quiet: "not_now", page: "16.13" },
  batch_loss: { dated: false, quiet: "not_now", page: "16.9" },
  problem_pattern: { dated: false, quiet: "not_now", page: "14.5" },
  quiet_regulars: { dated: false, quiet: "not_now", page: "15.7" },
  raise_price: { dated: false, quiet: "not_now", page: "16.12" },
  menu_order: { dated: false, quiet: "not_now", page: "8.1" },
  two_pound: { dated: false, quiet: "not_now", page: "8.14" },
  coffee_set: { dated: false, quiet: "not_now", page: "8.21" },
  bill_jumped: { dated: false, quiet: "not_now", page: "17.4" },
  make_it_exact: { dated: false, quiet: "not_now", page: "18.5" },
} as const;

export type StepKind = keyof typeof STEPS;

export interface Step {
  readonly kind: StepKind;
  /** Which coffee, bill or person it is about, so two coffees to order are two things. Empty: the shop. */
  readonly about: string;
  /** The last day it helps. Null for a tip, which can wait. */
  readonly due: PlainDate | null;
  /** What it brings or saves in a month. Null when nobody can say. */
  readonly worthCents: Cents | null;
}

export interface StepAnswer {
  readonly kind: StepKind;
  readonly about: string;
  readonly answer: "done" | "not_now";
  readonly on: PlainDate;
  /** "Remind me in June". Null: the usual time. */
  readonly showAgainOn: PlainDate | null;
}

/** A thing with a date is worth reading about three weeks ahead, not earlier. */
const LOOK_AHEAD_DAYS = 21;
/** "Not now" keeps a thing away for four weeks. */
const NOT_NOW_DAYS = 28;
/** Done: a new green order needs two weeks at least, and a tip needs eight weeks to show what it did. */
const DONE_DAYS = { dated: 14, tip: 56 } as const;

/**
 * At most three. First what has a date, the soonest first, because it cannot wait. Then tips, the one that
 * is worth the most first. Never two tips of the same kind, so nobody reads "raise a price" twice.
 */
export function threeThings(
  found: readonly Step[],
  answers: readonly StepAnswer[],
  today: PlainDate,
): Step[] {
  const quiet = (step: Step) =>
    answers.some((a) => {
      if (a.kind !== step.kind || a.about !== step.about) return false;
      const days =
        a.answer === "not_now" ? NOT_NOW_DAYS : STEPS[a.kind].dated ? DONE_DAYS.dated : DONE_DAYS.tip;
      return today < (a.showAgainOn ?? addDays(a.on, days));
    });
  const open = found.filter((step) => !quiet(step));

  const dated = open
    .filter((s) => s.due !== null && daysBetween(today, s.due) <= LOOK_AHEAD_DAYS)
    .sort((a, b) => ((a.due as PlainDate) < (b.due as PlainDate) ? -1 : a.due === b.due ? 0 : 1));

  const kinds = new Set<StepKind>();
  const tips = open
    .filter((s) => s.due === null)
    .sort((a, b) => (b.worthCents ?? -1) - (a.worthCents ?? -1))
    .filter((s) => !kinds.has(s.kind) && kinds.add(s.kind));

  return [...dated, ...tips].slice(0, 3);
}
