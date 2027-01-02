import type { WorkLine } from "@eightblocks/contracts";
import { type InTheMail, mailOf, placeOf } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";

const PROOF = { name: "by name", code: "with the code", qr: "with the code", count: "by the count" } as const;
function handed(l: WorkLine, timeZone: string): string {
  if (!l.handed) return l.get === "shipping" ? "Delivered" : "Picked up";
  if (l.handed.how === "customer") return `${w.time(l.handed.at, timeZone)}, they said so`;
  if (l.handed.how === "count") return "Sometime on that day, by the count";
  return `${w.time(l.handed.at, timeZone)}${l.handed.how ? `, ${PROOF[l.handed.how]}` : ""}`;
}
function away(box: InTheMail, l: WorkLine, today: string): string {
  if (box.is === "goes_back") return "On its way back to you";
  if (box.is === "late_in_the_mail")
    return box.now ? `Late. It arrives ${w.day(box.now, today)} now` : "Late in the mail. We look for it";
  return `On its way${l.town ? ` to ${l.town}` : ""}${l.arrives ? `. It arrives ${w.days(l.arrives.from, l.arrives.until)}` : ""}`;
}
/** "1:32 pm, by name": when it left, and how. */
export function doneSays(l: WorkLine, timeZone: string, today: string): string {
  const place = placeOf(l.state);
  const box = mailOf(place);
  switch (place.is) {
    case "cancelled":
      return "Cancelled";
    case "refunded":
      return "The money went back";
    case "stays_in_shop":
      return "Its roast was stopped";
    case "still_there":
    case "given_away":
      return "Nobody came";
    case "left_all_the_same":
    case "never_had_it":
      // Somebody has it, and the line says since when.
      if (l.handed) return handed(l, timeZone);
      return w.WHY_NOBODYS[place.instead === "money" ? "money_back" : "new_bag"];
    default:
      return box ? away(box, l, today) : handed(l, timeZone);
  }
}
