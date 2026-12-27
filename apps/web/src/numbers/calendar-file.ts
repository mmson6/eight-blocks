// A calendar file (RFC 5545) with one entry for each day of the plan. No amounts are in it, on purpose.

export interface CalendarDay {
  /** "2027-04-19" */
  readonly on: string;
  readonly title: string;
  /** Stays the same while the entry means the same thing, so a calendar moves it instead of adding another. */
  readonly key: string;
  readonly url: string;
}

const escaped = (text: string): string =>
  text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** A line has 75 bytes at most. What is longer goes on in the next one, after a space. */
function folded(line: string): string {
  const parts: string[] = [];
  let part = "";
  let bytes = 0;
  for (const c of line) {
    const size = new TextEncoder().encode(c).length;
    if (bytes + size > (parts.length === 0 ? 75 : 74)) {
      parts.push(part);
      part = "";
      bytes = 0;
    }
    part += c;
    bytes += size;
  }
  return [...parts, part].join("\r\n ");
}
const compact = (day: string): string => day.replace(/-/g, "");
const nextDay = (day: string): string =>
  new Date(Date.parse(day) + 86_400_000).toISOString().slice(0, 10).replace(/-/g, "");

export function calendarFile(o: {
  readonly name: string;
  readonly days: readonly CalendarDay[];
  readonly host: string;
  /** When the file was made. */
  readonly at: Date;
}): string {
  const stamp = `${o.at.toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Eight Blocks//Plan ahead//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escaped(o.name)}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H",
    "X-PUBLISHED-TTL:PT12H",
    ...o.days.flatMap((d) => [
      "BEGIN:VEVENT",
      `UID:${encodeURIComponent(d.key).replace(/%/g, "-")}@${o.host}`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(d.on)}`,
      `DTEND;VALUE=DATE:${nextDay(d.on)}`,
      `SUMMARY:${escaped(d.title)}`,
      `URL:${d.url}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return `${lines.map(folded).join("\r\n")}\r\n`;
}
