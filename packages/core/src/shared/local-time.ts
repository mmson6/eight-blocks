import { type PlainDate, plainDate } from "./plain-date";

/** What the clock on the wall says at a moment, in a time zone such as "America/Chicago". */
export function localTime(at: Date, timeZone: string): { readonly day: PlainDate; readonly minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return {
    day: plainDate(`${get("year")}-${get("month")}-${get("day")}`),
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/** The moment when that clock shows `minutes` after midnight on `day`. Works across the change of the clocks. */
export function atLocal(day: PlainDate, minutes: number, timeZone: string): Date {
  const wanted = Date.parse(`${day}T00:00:00Z`) + minutes * 60_000;
  let at = wanted;
  for (let i = 0; i < 2; i++) {
    const shown = localTime(new Date(at), timeZone);
    at += wanted - (Date.parse(`${shown.day}T00:00:00Z`) + shown.minutes * 60_000);
  }
  return new Date(at);
}
