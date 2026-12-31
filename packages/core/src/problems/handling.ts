/**
 * What happens when a customer reports a problem. This table is the rule; docs/PROBLEMS.md explains it.
 * The customer is helped first. Who pays is settled between us and the roastery afterwards.
 */
export type ProblemGroup = "delivery" | "pickup" | "bag" | "beans" | "taste" | "payment" | "health";

export type ProblemKind =
  | "late"
  | "not_here"
  | "damaged_box"
  | "came_back_address"
  | "came_back_carrier"
  | "shop_closed"
  | "not_ready"
  | "not_found"
  | "given_to_someone_else"
  | "wrong_coffee"
  | "wrong_grind"
  | "missing_bag"
  | "too_little"
  | "torn_bag"
  | "old_date"
  | "burnt_or_stale"
  | "bad_smell_or_mold"
  | "foreign_object"
  | "not_my_taste"
  | "felt_ill"
  | "charged_twice"
  | "refund_missing"
  | "discount_missing";

export type Remedy = "new_bag" | "refund" | "ship_again" | "more_days" | "answer";
export type Payer = "roastery" | "platform" | "customer" | "nobody";

export interface Handling {
  readonly group: ProblemGroup;
  /** solve: offered at once. try: a tip first. check: two or three questions first. call: a person phones. */
  readonly first: "solve" | "try" | "check" | "call";
  readonly remedies: readonly Remedy[];
  readonly pays: Payer;
  readonly photo: "needed" | "helpful" | "no";
  /** The rest of the batch is taken off sale until the roastery has looked. */
  readonly stopsBatch: boolean;
  /** Taste reaches the roastery only as a total, never as a name. A card problem is ours, not theirs. */
  readonly roasterySees: "all" | "total" | "nothing";
  /** It has to be told within the days of the city (`market.report_days`). False: any time. */
  readonly hasDeadline: boolean;
}

const row = (
  group: ProblemGroup,
  first: Handling["first"],
  remedies: readonly Remedy[],
  pays: Payer,
  photo: Handling["photo"],
  more: Partial<Handling> = {},
): Handling => ({
  group,
  first,
  remedies,
  pays,
  photo,
  stopsBatch: false,
  roasterySees: "all",
  hasDeadline: true,
  ...more,
});

const BAG_OR_MONEY = ["new_bag", "refund"] as const;

export const HANDLING: Readonly<Record<ProblemKind, Handling>> = {
  late: row("delivery", "solve", BAG_OR_MONEY, "platform", "no"),
  not_here: row("delivery", "check", BAG_OR_MONEY, "platform", "no"),
  damaged_box: row("delivery", "solve", BAG_OR_MONEY, "platform", "needed"),
  came_back_address: row("delivery", "solve", ["ship_again", "more_days"], "customer", "no"),
  came_back_carrier: row("delivery", "solve", ["ship_again", "more_days", "refund"], "platform", "no"),
  shop_closed: row("pickup", "solve", ["more_days", "ship_again", "refund"], "roastery", "no"),
  not_ready: row("pickup", "solve", ["more_days", "ship_again", "refund"], "roastery", "no"),
  // The first two if it turns up, the others if it does not.
  not_found: row("pickup", "check", ["more_days", "ship_again", "new_bag", "refund"], "roastery", "no"),
  given_to_someone_else: row("pickup", "check", BAG_OR_MONEY, "roastery", "no"),
  wrong_coffee: row("bag", "solve", BAG_OR_MONEY, "roastery", "needed"),
  wrong_grind: row("bag", "solve", BAG_OR_MONEY, "roastery", "needed"),
  missing_bag: row("bag", "solve", BAG_OR_MONEY, "roastery", "helpful"),
  too_little: row("bag", "solve", BAG_OR_MONEY, "roastery", "needed"),
  torn_bag: row("bag", "solve", BAG_OR_MONEY, "roastery", "needed"),
  old_date: row("beans", "solve", BAG_OR_MONEY, "roastery", "needed"),
  burnt_or_stale: row("beans", "solve", BAG_OR_MONEY, "platform", "helpful"),
  bad_smell_or_mold: row("beans", "call", BAG_OR_MONEY, "roastery", "needed", {
    stopsBatch: true,
    hasDeadline: false,
  }),
  foreign_object: row("beans", "call", BAG_OR_MONEY, "roastery", "needed", {
    stopsBatch: true,
    hasDeadline: false,
  }),
  not_my_taste: row("taste", "try", ["refund"], "platform", "no", { roasterySees: "total" }),
  felt_ill: row("health", "call", ["refund"], "platform", "no", { stopsBatch: true, hasDeadline: false }),
  charged_twice: row("payment", "check", ["refund"], "platform", "no", {
    hasDeadline: false,
    roasterySees: "nothing",
  }),
  refund_missing: row("payment", "check", ["answer"], "nobody", "no", {
    hasDeadline: false,
    roasterySees: "nothing",
  }),
  discount_missing: row("payment", "solve", ["refund"], "platform", "no", { roasterySees: "nothing" }),
};

/** Reports of one customer count together for so long. */
export const REPORTS_COUNT_DAYS = 90;

export interface ProblemRules {
  /** So many days after they got it somebody can report a problem, as the city promised on the day of the order. */
  readonly reportDays: number;
  /** Up to this amount a rule may decide. */
  readonly autoUpToCents: number;
  /** From this many reports in those days a person looks first. */
  readonly personFromReports: number;
  /** From this many reports about the same coffee and roast day it is the batch, not the taste. */
  readonly batchFromReports: number;
}

export interface ProblemNow {
  readonly kind: ProblemKind;
  readonly amountCents: number;
  readonly daysSince: number;
  readonly hasPhoto: boolean;
  /** This customer's reports in the last 90 days, this one included. */
  readonly customerReports: number;
  /** Reports about the same coffee from the same roast, this one included. */
  readonly batchReports: number;
  readonly tasteRefundUsed: boolean;
  /** Only for a box that is late: the shop gave it away later than planned, and since then the mail is in time with it. */
  readonly shopsDelay?: boolean;
  /** The bag it is about was itself a new bag for one that went wrong. */
  readonly secondTime?: boolean;
}

export interface ProblemDecision {
  readonly next: "solve" | "try" | "check" | "call" | "person" | "photo" | "too_late" | "no";
  readonly pays: Payer;
  /** Tell the roastery to look at the whole batch. */
  readonly checkBatch: boolean;
  readonly stopBatch: boolean;
}

/** The first thing that happens after "Send". */
export function decideProblem(now: ProblemNow, rules: ProblemRules): ProblemDecision {
  const h = HANDLING[now.kind];
  const sameBatch = h.group === "beans" && now.batchReports >= rules.batchFromReports;
  const isTheirs = now.kind === "late" && now.shopsDelay === true;
  const base = {
    // One smoky bag can be taste, so we pay. Several from one roast are the roast.
    pays: sameBatch || isTheirs ? ("roastery" as const) : h.pays,
    checkBatch: sameBatch || h.stopsBatch,
    stopBatch: h.stopsBatch,
  };
  // Safety never waits for a photo, a limit or a deadline.
  if (h.first === "call") return { ...base, next: "call" };
  if (h.hasDeadline && now.daysSince > rules.reportDays) return { ...base, next: "too_late" };
  if (now.kind === "not_my_taste" && now.tasteRefundUsed) return { ...base, next: "no" };
  if (h.photo === "needed" && !now.hasPhoto) return { ...base, next: "photo" };
  // The new bag was wrong too: no rule sends a third one. A person looks and writes.
  if (
    now.amountCents > rules.autoUpToCents ||
    now.customerReports >= rules.personFromReports ||
    now.secondTime === true
  ) {
    return { ...base, next: "person" };
  }
  return { ...base, next: h.first };
}
