import type { Guide, Step } from "./guides";

// The clock of a brew. It is counted from the time of day and not from the seconds that the app was open: whoever looks at another app in
// between, or whose phone closes ours, comes back to the right second.

export interface Brewing {
  readonly guide: string;
  /** What it is made of: a bag at home, a coffee of a shop, or nothing we know. */
  readonly bag: string | null;
  readonly shop: string | null;
  readonly coffee: string | null;
  /** The clock runs since then. Null: it waits. */
  readonly since: number | null;
  /** So many seconds before the last pause. */
  readonly ran: number;
  /** Overnight: until then. */
  readonly until: number | null;
}

/** So many seconds since the first pour. */
export const secondsAt = (b: Pick<Brewing, "since" | "ran">, now: Date): number =>
  b.ran + (b.since === null ? 0 : Math.max(0, (now.getTime() - b.since) / 1000));

export const started = (b: Brewing, now: Date): Brewing => ({ ...b, since: now.getTime() });
export const paused = (b: Brewing, now: Date): Brewing => ({ ...b, ran: secondsAt(b, now), since: null });

/** Nobody brews for an hour. What is left from yesterday is not a cup any more. */
const OLD_SECONDS = 3600;
export const isOld = (b: Brewing, now: Date): boolean =>
  b.until === null
    ? (now.getTime() - (b.since ?? now.getTime())) / 1000 + b.ran > OLD_SECONDS
    : now.getTime() > b.until + 24 * 3_600_000;

export type Moment =
  | { readonly is: "ready" }
  | { readonly is: "step"; readonly step: Step; readonly at: number }
  /** The time is over, and the person says when the cup is done. */
  | { readonly is: "end" };

/** What to do at this second. */
export function momentAt(g: Pick<Guide, "steps" | "seconds">, seconds: number, hasBegun: boolean): Moment {
  if (!hasBegun) return { is: "ready" };
  if (g.seconds !== null && seconds >= g.seconds) return { is: "end" };
  const at = g.steps.findLastIndex((s) => s.at <= seconds);
  const step = g.steps[Math.max(0, at)];
  return step ? { is: "step", step, at: Math.max(0, at) } : { is: "end" };
}

/** Below the ring, one short line for each: "Rinse", "Bloom", "150 g", "250 g". `on` counts from the first. */
export function marksOf(
  g: Pick<Guide, "steps" | "ready">,
  m: Moment,
): { readonly names: readonly string[]; readonly on: number } {
  const names = [g.ready.mark, ...g.steps.flatMap((s) => (s.mark === null ? [] : [s.mark]))];
  if (m.is === "ready") return { names, on: 0 };
  if (m.is === "end") return { names, on: names.length - 1 };
  return { names, on: g.steps.slice(0, m.at + 1).filter((s) => s.mark !== null).length };
}

/** Below the number: "in all", "of 0:40", "until 1:45". */
export function ringSays(g: Pick<Guide, "seconds">, m: Moment, clock: (seconds: number) => string): string {
  if (m.is === "ready") return g.seconds === null ? "" : "in all";
  if (m.is === "end" || m.step.until === null)
    return g.seconds === null ? "so far" : `of ${clock(g.seconds)}`;
  return m.step.at === 0 ? `of ${clock(m.step.until)}` : `until ${clock(m.step.until)}`;
}

/** What the phone has to say while nobody looks at the app: every later step, and the end. */
export function whatComes(
  g: Pick<Guide, "steps" | "seconds" | "end">,
  seconds: number,
): readonly { readonly in: number; readonly title: string; readonly help: string | null }[] {
  return [
    ...g.steps.map((s) => ({ in: s.at - seconds, title: s.title, help: s.help })),
    ...(g.seconds === null ? [] : [{ in: g.seconds - seconds, ...g.end }]),
  ].filter((s) => s.in > 0.5);
}

/** Within ten seconds, or a twelfth of a long one, nobody tastes a difference. */
export function timeSays(took: number, planned: number | null): string | null {
  if (planned === null) return null;
  const off = took - planned;
  const fine = Math.max(planned < 60 ? 3 : 10, planned / 12);
  if (Math.abs(off) <= fine) return "Right on time.";
  return off > 0 ? "A bit slow." : "A bit fast.";
}

const COLD_HOURS = 14;
const [EVENING, MORNING] = [21, 8] as const;
/** Cold brew takes a night. It is ready after fourteen hours, and never while everybody sleeps. */
export function coldUntil(now: Date): Date {
  const at = new Date(now.getTime() + COLD_HOURS * 3_600_000);
  if (at.getHours() >= EVENING) at.setDate(at.getDate() + 1);
  if (at.getHours() >= EVENING || at.getHours() < MORNING) at.setHours(MORNING, 0, 0, 0);
  return at;
}
