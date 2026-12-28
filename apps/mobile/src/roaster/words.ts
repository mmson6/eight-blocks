import type { RoasterPage } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { now } from "../platform/now";

type Hours = Pick<RoasterPage, "hours" | "closedDays" | "timeZone">;

const isClosed = (r: Hours, day: string): boolean =>
  r.closedDays.some((d) => d.from <= day && day <= d.until);

/** "Open until 3:00 pm", "Opens at 8:00 am", "Opens Wed at 8:00 am". null: nobody told us the hours. */
export function openText(r: Hours, at: Date = now()): string | null {
  const today = w.dayAt(at, r.timeZone);
  const next = w.openNext(r.hours, at, r.timeZone);
  if (!next) return null;
  if (isClosed(r, next.day)) return next.day === today ? "Closed today" : `Closed on ${w.day(next.day)}`;
  if (next.now) return `Open until ${w.clock(next.closes)}`;
  return next.day === today
    ? `Opens at ${w.clock(next.opens)}`
    : `Opens ${w.weekdayName(next.day)} at ${w.clock(next.opens)}`;
}

/** "16 min walk": three miles an hour. From two miles on nobody walks for a bag. */
export const walkText = (miles: number): string =>
  miles <= 2 ? `${Math.max(1, Math.round(miles * 20))} min walk` : w.miles(miles);

export const addressOf = (r: Pick<RoasterPage, "street" | "town" | "region" | "postalCode">): string =>
  [r.street, r.town, [r.region, r.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
