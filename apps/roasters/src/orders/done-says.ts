import type { WorkLine } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

const PROOF = { name: "by name", code: "with the code", qr: "with the code", count: "by the count" } as const;
/** "1:32 pm, by name": when it left, and how. */
export function doneSays(l: WorkLine, timeZone: string, today: string): string {
  if (l.status === "cancelled") return "Cancelled";
  if (l.status === "refunded") return "The money went back";
  if (l.status === "shipped" && w.comesBack(l)) return "On its way back to you";
  const late = l.status === "shipped" ? w.lateBox({ ...l, today }) : null;
  if (late)
    return late.now ? `Late. It arrives ${w.day(late.now, today)} now` : "Late in the mail. We look for it";
  if (l.status === "shipped")
    return `On its way${l.town ? ` to ${l.town}` : ""}${l.arrives ? `. It arrives ${w.days(l.arrives.from, l.arrives.until)}` : ""}`;
  if (l.status === "expired") return "Nobody came";
  if (l.neverLeft) return w.WHY_NOBODYS[l.moneyInstead ? "money_back" : "new_bag"];
  if (!l.handed) return l.get === "shipping" ? "Delivered" : "Picked up";
  if (l.handed.how === "customer") return `${w.time(l.handed.at, timeZone)}, they said so`;
  if (l.handed.how === "count") return "Sometime on that day, by the count";
  return `${w.time(l.handed.at, timeZone)}${l.handed.how ? `, ${PROOF[l.handed.how]}` : ""}`;
}
