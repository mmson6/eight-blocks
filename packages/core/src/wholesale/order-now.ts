import { localTime } from "../shared/local-time";
import type { PlainDate } from "../shared/plain-date";

// What is true about an order of a café or an office (docs/WHOLESALE.md, parts 5 to 8). It is decided here and nowhere else. The server sends the answer
// along (`state`) to both sides, to every list and every letter.

export type BusinessOrderNow<Moment = Date> =
  /** The roaster has to say yes. `withAccount`: it is the first order there, and the yes to the whole business is one to it, too. */
  | { readonly is: "asked"; readonly withAccount: boolean }
  /** Its roast was called off a moment ago, and it gets another one. */
  | { readonly is: "without_roast" }
  /**
   * `on`: it is brought, leaves in a box or can be fetched. `roast`: open: the business can still change it. closed: nobody can. today: from now on it may
   * leave. over: the day of its roast is, or somebody has said that all of it is roasted.
   */
  | {
      readonly is: "goes_out";
      readonly on: string;
      readonly isToday: boolean;
      readonly roast: "open" | "closed" | "today" | "over";
    }
  /** That day is over, and nobody has said that it went out. Maybe it did. */
  | { readonly is: "was_due"; readonly on: string }
  /** A roast in it was stopped, so nothing of it leaves. */
  | { readonly is: "stays_in_shop" }
  /** `undoUntil`: until then it can be taken back, and nobody has heard of it. */
  | { readonly is: "went_out"; readonly at: Moment; readonly undoUntil: Moment | null }
  | { readonly is: "declined"; readonly because: string | null }
  /** The roaster said neither yes nor no, and we ended it. */
  | { readonly is: "no_answer" }
  /** `because`: words of the roaster, or one of ours (`whyEnded` in packages/words). */
  | {
      readonly is: "called_off";
      readonly by: "company" | "roastery" | "clock";
      readonly because: string | null;
    };

interface Facts {
  readonly kind: "order" | "regular" | "event" | "sample";
  readonly status: "asked" | "placed" | "out" | "cancelled" | "declined";
  readonly roastOn: PlainDate | null;
  readonly goesOutOn: PlainDate | null;
  readonly openUntil: Date | null;
  /** `isStopped`: the roast of these bags is stopped. */
  readonly lines: readonly { readonly roasted?: unknown; readonly isStopped?: boolean }[];
  readonly outAt: Date | null;
  readonly ended: {
    readonly by: "company" | "roastery" | "clock";
    readonly because: string | null;
  } | null;
}

/** So long somebody can take back that it went out. */
export const UNDO_OUT_MINUTES = 10;

/** Its day has come, or somebody has said that all of it is roasted: the evening before, for example. So it may leave. */
export const mayLeave = (o: Pick<Facts, "roastOn" | "lines">, today: PlainDate): boolean =>
  (o.roastOn !== null && o.roastOn <= today) || isAllRoasted(o);
const isAllRoasted = (o: Pick<Facts, "lines">): boolean =>
  o.lines.length > 0 && o.lines.every((l) => l.roasted);

/** `forWhom`: a business hears from us that a roast was stopped, and until then it is not on its page. */
export function businessOrderNow(
  o: Facts,
  now: Date,
  timeZone: string,
  forWhom: "shop" | "company",
): BusinessOrderNow {
  if (o.outAt) {
    const undoUntil = new Date(o.outAt.getTime() + UNDO_OUT_MINUTES * 60_000);
    return { is: "went_out", at: o.outAt, undoUntil: undoUntil > now ? undoUntil : null };
  }
  if (o.ended) {
    const { by, because } = o.ended;
    if (because === "no_answer") return { is: "no_answer" };
    return o.status === "declined" && by === "roastery"
      ? { is: "declined", because }
      : { is: "called_off", by, because };
  }
  if (o.status === "asked") return { is: "asked", withAccount: o.kind === "order" };
  if (forWhom === "shop" && o.lines.some((l) => l.isStopped)) return { is: "stays_in_shop" };
  const { roastOn, goesOutOn: on } = o;
  if (!roastOn || !on) return { is: "without_roast" };
  const today = localTime(now, timeZone).day;
  if (on < today) return { is: "was_due", on };
  const isOpen = o.openUntil !== null && now < o.openUntil;
  const roast =
    roastOn < today || isAllRoasted(o) ? "over" : roastOn === today ? "today" : isOpen ? "open" : "closed";
  return { is: "goes_out", on, isToday: on === today, roast };
}

/** It did not come to it. */
export const businessOrderIsOver = (now: BusinessOrderNow<unknown>): boolean =>
  ["declined", "no_answer", "called_off"].includes(now.is);
/** Both have said yes to it, and it is still in the shop. */
export const businessOrderIsToGo = (now: BusinessOrderNow<unknown>): boolean =>
  ["without_roast", "goes_out", "was_due", "stays_in_shop"].includes(now.is);
/** As far as anybody knows: its roast is over. */
export const businessOrderIsRoasted = (now: BusinessOrderNow<unknown>): boolean =>
  now.is === "went_out" || now.is === "was_due" || (now.is === "goes_out" && now.roast === "over");
/** "It went out" can be pressed. */
export const businessOrderMayGo = (now: BusinessOrderNow<unknown>): boolean =>
  now.is === "was_due" || (now.is === "goes_out" && (now.roast === "today" || now.roast === "over"));
