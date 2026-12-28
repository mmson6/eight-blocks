import * as Calendar from "expo-calendar";

export interface CalendarDate {
  readonly title: string;
  readonly where: string;
  readonly address: string;
  readonly from: Date;
  readonly until: Date;
}

/** Writes into the calendar that the phone uses for new events, and reads none of them. */
export async function putIntoCalendar(
  dates: readonly CalendarDate[],
): Promise<"done" | "refused" | "failed"> {
  const { granted } = await Calendar.requestCalendarPermissionsAsync();
  if (!granted) return "refused";
  const calendar = await usual();
  if (!calendar) return "failed";
  for (const d of dates)
    await Calendar.createEventAsync(calendar, {
      title: d.title,
      location: [d.where, d.address].filter(Boolean).join(", "),
      startDate: d.from,
      endDate: d.until,
      alarms: [{ relativeOffset: -60 }],
    });
  return "done";
}

async function usual(): Promise<string | null> {
  try {
    return (await Calendar.getDefaultCalendarAsync()).id;
  } catch {
    // Android has no usual one: the first that can be written into.
    const all = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
    return (
      (all.find((c) => c.isPrimary && c.allowsModifications) ?? all.find((c) => c.allowsModifications))?.id ??
      null
    );
  }
}
