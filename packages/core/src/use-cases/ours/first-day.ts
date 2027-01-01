import { addDays, type PlainDate } from "../../shared/plain-date";
import { Refused } from "../../shared/refused";
import { KEEP_DAYS } from "../care/tidy";

/**
 * The day on which a change begins that we announce (docs/FLOWS.md, part 7). `firstDay`: whoever loses by it has thirty days. And it begins while we
 * still know who had our letter, because whoever had it has to hear it if the change does not come.
 */
export function mayBegin(
  on: PlainDate,
  o: { readonly field: string; readonly firstDay: PlainDate; readonly today: PlainDate },
): void {
  const { field, firstDay } = o;
  if (on < firstDay) throw new Refused("invalid_request", { field, why: "notice", firstDay });
  const lastDay = addDays(o.today, KEEP_DAYS.messages);
  if (on > lastDay) throw new Refused("invalid_request", { field, why: "too_far", lastDay });
}
