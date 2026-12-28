import { createEventInCalendarAsync } from "expo-calendar/legacy";

export interface CalendarDate {
  readonly title: string;
  readonly where: string;
  readonly address: string;
  readonly from: Date;
  readonly until: Date;
}
/** Android does not say how it ended. */
export type Noted = "saved" | "closed" | "unknown";

/**
 * Opens the page of the phone itself for a new date, filled in. Somebody saves it there, or closes it. So we need no permission and see
 * nothing of their calendar. (`legacy` is the only way to this page that asks for none.)
 */
export async function putIntoCalendar(d: CalendarDate): Promise<Noted> {
  const { action } = await createEventInCalendarAsync({
    title: d.title,
    location: [d.where, d.address].filter(Boolean).join(", "),
    startDate: d.from,
    endDate: d.until,
    alarms: [{ relativeOffset: -60 }],
  });
  return action === "saved" ? "saved" : action === "done" ? "unknown" : "closed";
}
