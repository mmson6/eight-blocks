import type { CalendarDate } from "./calendar";

export type { CalendarDate };
/** A browser has no calendar. The tests see that the page takes the answer. */
export const putIntoCalendar = async (
  _dates: readonly CalendarDate[],
): Promise<"done" | "refused" | "failed"> => "done";
