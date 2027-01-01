import { leadsElsewhere } from "../shared/leads-elsewhere";
import { NEWS_IN_30_DAYS } from "../shared/limits";
import { addDays, type PlainDate } from "../shared/plain-date";

// A few words of a shop to everybody who follows it (Web 13.2). Two in thirty days, so people keep reading them, and at eight in
// the morning, so nobody gets two messages a day.

export const LONGEST_NEWS = 400;
export type NewsAbout = "new_coffee" | "just_roasted" | "closed_days";

export interface NewsDraft {
  readonly about: NewsAbout;
  /** A page to open. A day off has none. */
  readonly hasCoffee: boolean;
  readonly body: string;
}
/** `leads_elsewhere`: a web address, an email or a phone number. The button leads to the page of the shop here. */
export type NewsProblem = "empty" | "too_long" | "leads_elsewhere" | "no_coffee";

export function newsProblem(d: NewsDraft): NewsProblem | null {
  const body = d.body.trim();
  if (body === "") return "empty";
  if (body.length > LONGEST_NEWS) return "too_long";
  if (leadsElsewhere(body)) return "leads_elsewhere";
  return d.about !== "closed_days" && !d.hasCoffee ? "no_coffee" : null;
}

/** The first moment at which the shop may write again. Null: now. `written`: when it did, in any order. */
export function mayWriteAgainAt(written: readonly Date[], now: Date): Date | null {
  const until = (at: Date) => new Date(at.getTime() + 30 * 86_400_000);
  const counting = written.filter((at) => until(at) > now).sort((a, b) => a.getTime() - b.getTime());
  const oldest = counting[counting.length - NEWS_IN_30_DAYS];
  return oldest ? until(oldest) : null;
}

/** This morning, if eight o'clock is still to come. Otherwise the next one. */
export const morningAfter = (at: { readonly day: PlainDate; readonly minutes: number }): PlainDate =>
  at.minutes < 8 * 60 ? at.day : addDays(at.day, 1);
