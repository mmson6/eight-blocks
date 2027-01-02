import { SCORE_DAYS } from "../shared/limits";
import { addDays, type PlainDate } from "../shared/plain-date";

// How well a shop keeps what its page promised (Web 13.3, docs/PROBLEMS.md, "The scorecard"). Four numbers of thirty days, each
// with a goal. Pure sums: which orders there were, the use case reads.

/** With fewer orders the numbers say nothing, and nothing counts. */
export const COUNTS_FROM = 20;
/** One alone never counts against a shop, however few orders it had. */
const A_MISS_FROM = 2;
/** So many shops of a city are the first ones. One of us calls them, and nothing happens by itself. */
export const FIRST_SHOPS = 10;

/** Parts of ten thousand. */
export const GOALS = {
  on_time: { atLeast: 9500 },
  cancelled: { atMost: 250 },
  mistakes: { atMost: 200 },
  answers: { atLeast: 9000 },
} as const;
export type Goal = keyof typeof GOALS;
export const ALL_GOALS = Object.keys(GOALS) as Goal[];

/** One order whose day was in the period. */
export interface ScoredOrder {
  readonly number: string;
  /** The day on which it should stand on the shelf, or the last one on which the mail should have it. */
  readonly promisedOn: PlainDate;
  /** The day on which that was so. Null: never, or not yet. */
  readonly doneOn: PlainDate | null;
  /** The shop could not make it, or moved it and the customer took the money. */
  readonly cancelledByShop: boolean;
}
/** A problem that was the shop's mistake, or a question that the shop had to answer. */
export interface ScoredMistake {
  readonly number: string;
  readonly kind: string;
  readonly on: PlainDate;
}
export interface ScoredQuestion {
  readonly number: string;
  readonly on: PlainDate;
  /** Minutes until the first answer. Null: there was none, and the time is over. */
  readonly minutes: number | null;
  readonly inTime: boolean;
}
export interface ShopRecord {
  readonly orders: readonly ScoredOrder[];
  readonly mistakes: readonly ScoredMistake[];
  readonly questions: readonly ScoredQuestion[];
}

export interface Measured {
  /** Of how many. */
  readonly of: number;
  readonly misses: number;
  /** The share that the goal is about, in parts of ten thousand. Null: there was nothing to count. */
  readonly bps: number | null;
  readonly met: boolean;
}
export interface Score {
  readonly orders: number;
  /** Enough orders to say anything. */
  readonly counts: boolean;
  readonly goals: Readonly<Record<Goal, Measured>>;
  readonly late: readonly string[];
  readonly cancelled: readonly string[];
  readonly mistakes: readonly ScoredMistake[];
  /** The middle one of the first answers. Null: nobody asked. */
  readonly answerMinutes: number | null;
}

export interface ScorePeriod {
  readonly from: PlainDate;
  readonly until: PlainDate;
}
/** The last thirty days until yesterday, the thirty before, and the thirty before those. */
export const periodsBefore = (today: PlainDate): readonly [ScorePeriod, ScorePeriod, ScorePeriod] => {
  const period = (n: number): ScorePeriod => ({
    from: addDays(today, -SCORE_DAYS * (n + 1)),
    until: addDays(today, -SCORE_DAYS * n - 1),
  });
  return [period(0), period(1), period(2)];
};

const share = (part: number, of: number): number => Math.round((part / of) * 10_000);
/** The part that went right has to be large enough. */
function rightOnes(goal: "on_time" | "answers", of: number, misses: number): Measured {
  const bps = of === 0 ? null : share(of - misses, of);
  return { of, misses, bps, met: bps === null || misses < A_MISS_FROM || bps >= GOALS[goal].atLeast };
}
/** The part that went wrong has to be small enough. */
function wrongOnes(goal: "cancelled" | "mistakes", of: number, misses: number): Measured {
  const bps = of === 0 ? null : share(misses, of);
  return { of, misses, bps, met: bps === null || misses < A_MISS_FROM || bps <= GOALS[goal].atMost };
}

const middle = (all: readonly number[]): number | null => {
  const sorted = [...all].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const [low, high] = [sorted[mid - 1], sorted[mid]];
  if (high === undefined) return null;
  return sorted.length % 2 === 1 || low === undefined ? high : Math.round((low + high) / 2);
};

/** `excused`: a storm, or our own servers were down. What was promised or asked on such a day counts for nobody. */
export function scoreOf(record: ShopRecord, period: ScorePeriod, excused: ReadonlySet<PlainDate>): Score {
  const isIn = (day: PlainDate) => day >= period.from && day <= period.until && !excused.has(day);
  const orders = record.orders.filter((o) => isIn(o.promisedOn));
  const cancelled = orders.filter((o) => o.cancelledByShop);
  const made = orders.filter((o) => !o.cancelledByShop);
  const late = made.filter((o) => o.doneOn === null || o.doneOn > o.promisedOn);
  const isLate = new Set(late.map((o) => o.number));
  // "It was not ready" about a late order says the same thing twice.
  const mistakes = record.mistakes.filter(
    (m) => isIn(m.on) && !(m.kind === "not_ready" && isLate.has(m.number)),
  );
  const questions = record.questions.filter((q) => isIn(q.on));
  return {
    orders: orders.length,
    counts: orders.length >= COUNTS_FROM,
    goals: {
      on_time: rightOnes("on_time", made.length, late.length),
      cancelled: wrongOnes("cancelled", orders.length, cancelled.length),
      mistakes: wrongOnes("mistakes", orders.length, mistakes.length),
      answers: rightOnes("answers", questions.length, questions.filter((q) => !q.inTime).length),
    },
    late: late.map((o) => o.number),
    cancelled: cancelled.map((o) => o.number),
    mistakes,
    answerMinutes: middle(questions.flatMap((q) => (q.minutes === null ? [] : [q.minutes]))),
  };
}

/**
 * `warned`: a goal was missed for the first time. `behind`: two periods in a row. `hidden`: three. With too few orders nothing
 * counts, and as soon as every goal of the last thirty days is met everything is good again.
 */
export type Standing = "too_new" | "good" | "warned" | "behind" | "hidden";
export function standingOf([now, before, earlier]: readonly [Score, Score, Score]): Standing {
  const missed = (s: Score) => s.counts && ALL_GOALS.some((g) => !s.goals[g].met);
  if (!now.counts) return "too_new";
  if (!missed(now)) return "good";
  if (!missed(before)) return "warned";
  return missed(earlier) ? "hidden" : "behind";
}

/**
 * Whoever stands behind stays there until the last thirty days are good, or have too few orders to say anything. The periods
 * move on every night, so without this a shop would come and go.
 */
export function nextStanding(before: Standing | null, counted: Standing): Standing {
  const isOver = counted === "good" || counted === "too_new";
  if (isOver || before === null) return counted;
  if (before === "hidden") return "hidden";
  return before === "behind" && counted === "warned" ? "behind" : counted;
}

/** What the lists of coffees do with it. `shopsHere`: how many have ever opened in this city. */
export type Stands = "with_others" | "behind" | "hidden";
export const standsAt = (standing: Standing, shopsHere: number): Stands =>
  shopsHere > FIRST_SHOPS && (standing === "behind" || standing === "hidden") ? standing : "with_others";
