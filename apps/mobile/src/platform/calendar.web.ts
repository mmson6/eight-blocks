import type { CalendarDate, Noted } from "./calendar";

export type { CalendarDate };
/** A browser has no calendar. Here everybody saves. */
export const putIntoCalendar = async (_: CalendarDate): Promise<Noted> => "saved";
