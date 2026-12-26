import { localTime } from "../../shared/local-time";
import type { PlainDate } from "../../shared/plain-date";

/** Its last day for new orders is over: nothing new begins at this shop any more, whatever still has to be finished. */
export const hasLeft = (
  notice: { readonly lastOrderOn: PlainDate; readonly timeZone: string },
  now: Date,
): boolean => localTime(now, notice.timeZone).day > notice.lastOrderOn;
