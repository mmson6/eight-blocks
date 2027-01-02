import type { RoasterPage } from "@eightblocks/contracts";
import { now } from "@eightblocks/phone/platform/now";
import * as w from "@eightblocks/words";

type Hours = Pick<RoasterPage, "hours" | "closedDays" | "timeZone">;

/** "Open until 3:00 pm", "Opens at 8:00 am", "Closed today. Opens Tuesday at 8:00 am". null: nobody told us the hours. */
export function openText(r: Hours, at: Date = now()): string | null {
  const today = w.dayAt(at, r.timeZone);
  const next = w.openNext(r.hours, at, r.timeZone, r.closedDays);
  if (!next) return null;
  if (next.now) return `Open until ${w.clock(next.closes)}`;
  if (next.day === today) return `Opens at ${w.clock(next.opens)}`;
  const usually = w.openNext(r.hours, at, r.timeZone);
  const isOff = usually?.day === today && r.closedDays.some((d) => d.from <= today && today <= d.until);
  return `${isOff ? "Closed today. " : ""}Opens ${w.onDay(next.day, today)} at ${w.clock(next.opens)}`;
}

/** "16 min walk": three miles an hour. From two miles on nobody walks for a bag. */
export const walkText = (miles: number): string =>
  miles <= 2 ? `${Math.max(1, Math.round(miles * 20))} min walk` : w.miles(miles);

export const addressOf = (r: Pick<RoasterPage, "street" | "town" | "region" | "postalCode">): string =>
  [r.street, r.town, [r.region, r.postalCode].filter(Boolean).join(" ")].filter(Boolean).join(", ");
