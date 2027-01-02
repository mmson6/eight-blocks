import type { Cents } from "../shared/money";
import type { PlainDate } from "../shared/plain-date";
import { canComeOn, isNotSo, type NotNow, type NotSo } from "./rhythm";

// What is true about a regular order, and about each of its next days (docs/FLOWS.md, situation 37). It is decided here and nowhere else. The
// server sends the answer along (`state`) to every page, list and letter.

/** One of its next days. `until`: orders for its roast close, and it is charged. null: nobody knows the roast yet. */
export type TurnNow<Moment = Date> =
  /** They have said so, and can still take it after all. */
  | { readonly is: "skipped" }
  /** The shop is not back when orders for it close. */
  | { readonly is: "away" }
  /** The shop is away, and nobody knows until when. */
  | { readonly is: "if_they_are_back" }
  /** The coffee does not come back by itself. */
  | { readonly is: "with_another_coffee" }
  /** The shop does not ship anymore, or nobody can pick up there. */
  | { readonly is: "in_another_way"; readonly what: NotSo }
  /** It is sold out right now. */
  | { readonly is: "if_they_have_it"; readonly until: Moment | null }
  | { readonly is: "planned"; readonly until: Moment | null }
  /** What the bank has said to its amount, tax included. */
  | { readonly is: "set_aside" | "card_failed"; readonly until: Moment; readonly totalCents: number };

export interface TurnFacts {
  /** The day of its roast, as far as we know it. */
  readonly on: PlainDate;
  readonly closes: Date | null;
  readonly isSkipped: boolean;
  /** null: it was not asked yet. */
  readonly bank: { readonly said: "set_aside" | "card_failed"; readonly total: Cents } | null;
}
/** Whether its coffee can be had, and when a shop that is away is back. */
interface Stands {
  readonly why: NotNow;
  readonly backOn: PlainDate | null;
}

export function turnNow(t: TurnFacts, o: Stands, timeZone: string): TurnNow {
  if (t.isSkipped) return { is: "skipped" };
  // Another card does not help as long as nothing can come.
  if (!canComeOn({ day: t.on, closes: t.closes }, o, timeZone, t.bank?.said === "set_aside")) {
    if (o.why === "gone") return { is: "with_another_coffee" };
    if (isNotSo(o.why)) return { is: "in_another_way", what: o.why };
    return { is: o.backOn ? "away" : "if_they_are_back" };
  }
  if (t.bank && t.closes) return { is: t.bank.said, until: t.closes, totalCents: t.bank.total };
  return { is: o.why === "sold_out" ? "if_they_have_it" : "planned", until: t.closes };
}

interface Turn {
  readonly on: string;
  readonly state: TurnNow<unknown>;
}
/** The one that comes next, as far as anybody knows. Only one that can come has an hour until which it can be changed. */
export const comesNext = <T extends Turn>(turns: readonly T[]) =>
  turns.find(
    (t): t is T & { readonly state: Extract<T["state"], { readonly until: unknown }> } => "until" in t.state,
  );
/** The first one that would be another one if somebody changed something now. */
export const changesFrom = <T extends Turn>(turns: readonly T[]): T | undefined =>
  turns.find((t) => !["skipped", "away", "if_they_are_back"].includes(t.state.is));

/**
 * The coffee, or the way in which they get it, does not come back by itself. `waits`: nothing is planned anymore before they pick another one. `yours`:
 * the one for which the money was set aside before that still comes.
 */
interface Over {
  readonly waits: boolean;
  readonly yours: string | null;
}
export type RegularNow =
  /** `shop`: whether they could begin again there. leaves: it sells until its last day, and takes nobody new. */
  | { readonly is: "stopped"; readonly shop: "stays" | "leaves" | "has_left" }
  /** They wanted it so. null: until they turn it on. */
  | { readonly is: "paused"; readonly until: string | null }
  | { readonly is: "waits_for_card" }
  /** What it has waited for is there again, and nothing is charged before they turn it on. */
  | { readonly is: "can_go_on"; readonly again: "coffee" | NotSo }
  | ({ readonly is: "coffee_is_over" } & Over)
  | ({ readonly is: "way_is_over"; readonly what: NotSo } & Over)
  | { readonly is: "sold_out"; readonly yours: string | null }
  /** null: nobody knows until when, or it is over today. */
  | { readonly is: "shop_is_away"; readonly until: string | null }
  | { readonly is: "shop_leaves"; readonly lastDay: string }
  | { readonly is: "goes_on" };

export interface RegularFacts extends Stands {
  readonly status: "active" | "paused" | "stopped";
  readonly paused: {
    readonly because: "customer" | "card" | "coffee_gone" | NotSo;
    readonly until: PlainDate | null;
  } | null;
  /** The shop leaves: it sells here until this day. */
  readonly lastDay: PlainDate | null;
  readonly today: PlainDate;
  readonly turns: readonly Turn[];
}
export function regularNow(o: RegularFacts): RegularNow {
  const { paused, lastDay, today } = o;
  if (o.status === "stopped")
    return { is: "stopped", shop: lastDay === null ? "stays" : lastDay < today ? "has_left" : "leaves" };
  if (paused?.because === "customer") return { is: "paused", until: paused.until };
  if (paused?.because === "card") return { is: "waits_for_card" };
  const waits = paused !== null;
  const yours = o.turns.find((t) => t.state.is === "set_aside")?.on ?? null;
  if (o.why === "gone") return { is: "coffee_is_over", waits, yours };
  if (isNotSo(o.why)) return { is: "way_is_over", what: o.why, waits, yours };
  if (paused) return { is: "can_go_on", again: isNotSo(paused.because) ? paused.because : "coffee" };
  if (o.why === "sold_out") return { is: "sold_out", yours };
  if (o.why === "shop_away")
    return { is: "shop_is_away", until: o.backOn && o.backOn > today ? o.backOn : null };
  return lastDay === null ? { is: "goes_on" } : { is: "shop_leaves", lastDay };
}

/** Its next roasts are planned. Otherwise it waits, or has stopped. */
export const regularIsOn = (now: RegularNow): boolean =>
  "waits" in now ? !now.waits : !["stopped", "paused", "waits_for_card", "can_go_on"].includes(now.is);
