import { BANK_DAYS, BANK_FIRST_DAY } from "@eightblocks/core/live";

// How we write dates, times, amounts and the words that come from a list (docs/DESIGN.md, "How we write dates,
// times and amounts"). Pages and emails use this and nothing else, so everything is written the same way.

/** A calendar day, "2027-04-15". */
type Day = string;

const utc = (day: Day): Date => new Date(`${day}T00:00:00Z`);
const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options });
/**
 * One for each time zone. To make one is slow, on a phone by a millisecond, and a list of orders asks for dozens.
 */
export function inZone(
  locale: string,
  options: Intl.DateTimeFormatOptions,
): (timeZone: string) => Intl.DateTimeFormat {
  const kept = new Map<string, Intl.DateTimeFormat>();
  return (timeZone) => {
    const made = kept.get(timeZone) ?? new Intl.DateTimeFormat(locale, { timeZone, ...options });
    kept.set(timeZone, made);
    return made;
  };
}

const SHORT = inUtc({ weekday: "short", month: "short", day: "numeric" });
const SHORT_WITH_YEAR = inUtc({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
const LONG = inUtc({ weekday: "long", month: "long", day: "numeric" });
const FULL_DATE = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const MONTH_DAY = inUtc({ month: "short", day: "numeric" });
const MONTH_DAY_YEAR = inUtc({ month: "short", day: "numeric", year: "numeric" });
const WEEKDAY = inUtc({ weekday: "long" });
const MONTH = inUtc({ month: "long" });
const MONTH_YEAR = inUtc({ month: "long", year: "numeric" });

const yearOf = (day: Day): string => day.slice(0, 4);

const HALF_A_YEAR = 183;
/**
 * "Thu, Apr 15". With the year only when it is another one and far away: "Thu, Jan 13, 2028" in April, and "Tue, Jan 4" in the week before it. Nobody
 * takes that for the January that is almost a year ago.
 */
export const day = (on: Day, today?: Day): string =>
  (isFar(on, today) ? SHORT_WITH_YEAR : SHORT).format(utc(on));
const isFar = (on: Day, today?: Day): boolean =>
  today !== undefined && yearOf(on) !== yearOf(today) && Math.abs(daysBetween(today, on)) > HALF_A_YEAR;

/** "Thu, Apr 15, 2027", for receipts and papers. */
export const dayWithYear = (on: Day): string => SHORT_WITH_YEAR.format(utc(on));
/** "Tuesday, April 20" */
export const longDay = (on: Day): string => LONG.format(utc(on));
/** "April 20" */
export const dateName = (on: Day): string => FULL_DATE.format(utc(on));
/** "Apr 20". A list that goes back for years gives `today`, and has "Sep 20, 2026" where it is needed. */
export const monthDay = (on: Day, today?: Day): string =>
  (isFar(on, today) ? MONTH_DAY_YEAR : MONTH_DAY).format(utc(on));
/** "Apr 20, 2027" */
export const monthDayYear = (on: Day): string => MONTH_DAY_YEAR.format(utc(on));
/** "Tuesday" */
export const weekdayName = (on: Day): string => WEEKDAY.format(utc(on));
/** "April", or "April 2026" when it is not this year. */
export const monthName = (on: Day, today?: Day): string =>
  (today && yearOf(on) !== yearOf(today) ? MONTH_YEAR : MONTH).format(utc(on));
/** "20", for the big number of a page */
export const dayNumber = (on: Day): string => String(Number(on.slice(8, 10)));

/** So many days later, or earlier. */
export const plusDays = (on: Day, days: number): Day =>
  new Date(utc(on).getTime() + days * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: Day, until: Day): number =>
  Math.round((utc(until).getTime() - utc(from).getTime()) / 86_400_000);
const nextDay = (on: Day): Day => plusDays(on, 1);

/** "today", "tomorrow", "Tuesday" within a week, otherwise "Tue, May 4". */
export function when(on: Day, today: Day): string {
  if (on === today) return "today";
  if (on === nextDay(today)) return "tomorrow";
  const ahead = (utc(on).getTime() - utc(today).getTime()) / 86_400_000;
  return ahead > 0 && ahead < 7 ? weekdayName(on) : day(on, today);
}
const isNear = (on: Day, today: Day): boolean => Math.abs(daysBetween(today, on)) < 7;
/**
 * "Tuesday", as long as that can only be one day: six days before and after today. Otherwise "Tue, May 4". Many shops roast once a week. On a
 * Tuesday their next roast is on a Tuesday, too, and nobody should take it for the one of today.
 */
export const nearDay = (on: Day, today: Day): string =>
  isNear(on, today) ? weekdayName(on) : day(on, today);
/** "Tuesday’s roast", or "the roast on Tue, May 4" */
export const roastOf = (on: Day, today: Day): string =>
  isNear(on, today) ? `${weekdayName(on)}’s roast` : `the roast on ${day(on, today)}`;
/** "Min" gets a dot. "Dana K." has one already, and what somebody typed may have another end: "Back on Monday!" */
export const withDot = (text: string): string => (/[.!?…]["”’)]?$/.test(text) ? text : `${text}.`);
/** "today", "tomorrow, Apr 20", "Tuesday, Apr 20", and from a week on "Tue, Apr 27". For a line that stands alone. */
export function whenAndDate(on: Day, today: Day): string {
  const word = when(on, today);
  return word === "today" || word.includes(",") ? word : `${word}, ${monthDay(on)}`;
}
/** The same inside a sentence: "today", "tomorrow", "on Tuesday", "on Tue, May 4". */
export function onWhen(on: Day, today: Day): string {
  const word = when(on, today);
  return word === "today" || word === "tomorrow" ? word : `on ${word}`;
}

/**
 * "Tuesday" within a week, otherwise "Tue, May 4", and "today". For what somebody may read a day later: a notice and the list of
 * notices. "Tomorrow" is wrong there as soon as the night is over.
 */
export function onDay(on: Day, today: Day): string {
  const word = when(on, today);
  return word === "tomorrow" ? weekdayName(on) : word;
}

/** "Apr 19 to 20", "Apr 30 to May 2", "Apr 19" */
export function days(from: Day, until: Day): string {
  if (from === until) return monthDay(from);
  return from.slice(0, 7) === until.slice(0, 7)
    ? `${monthDay(from)} to ${dayNumber(until)}`
    : `${monthDay(from)} to ${monthDay(until)}`;
}

/** "Mon, Apr 19 to Tue, Apr 20" */
export const daysInFull = (from: Day, until: Day): string =>
  from === until ? day(from) : `${day(from)} to ${day(until)}`;

const CALENDAR = inZone("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" });
/** The day on the wall calendar of a place. */
export function dayAt(at: Date | string, timeZone: string): Day {
  const parts = CALENDAR(timeZone).formatToParts(new Date(at));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

const TIME = inZone("en-US", { hour: "numeric", minute: "2-digit" });
/** "10:00 am" */
export const time = (at: Date | string, timeZone: string): string =>
  TIME(timeZone).format(new Date(at)).replace(/\s/g, " ").replace("AM", "am").replace("PM", "pm");

/** "Wed, Apr 21, 10:00 am" */
export const dayAndTime = (at: Date | string, timeZone: string, today?: Day): string =>
  `${day(dayAt(at, timeZone), today)}, ${time(at, timeZone)}`;

/** "10:00 am" when that was today, otherwise "Tue, Apr 20, 10:00 am". */
export const timeOrDay = (at: Date | string, timeZone: string, today: Day): string =>
  dayAt(at, timeZone) === today ? time(at, timeZone) : dayAndTime(at, timeZone, today);

/** "6:00 pm today", "Mon, 6:00 pm" within a week, otherwise "Mon, May 3, 6:00 pm". */
export function deadline(at: Date | string, timeZone: string, today: Day): string {
  const on = dayAt(at, timeZone);
  if (on === today) return `${time(at, timeZone)} today`;
  const ahead = (utc(on).getTime() - utc(today).getTime()) / 86_400_000;
  return ahead > 0 && ahead < 7
    ? `${weekdayName(on).slice(0, 3)}, ${time(at, timeZone)}`
    : dayAndTime(at, timeZone, today);
}

/** When something happens, inside a sentence: "today at 6:00 pm", "on Monday at 6:00 pm", "on Mon, May 3 at 6:00 pm". After "by" and "until" it is `deadline`. */
export function atMoment(at: Date | string, timeZone: string, today: Day): string {
  const on = dayAt(at, timeZone);
  return `${on === today ? "today" : `on ${nearDay(on, today)}`} at ${time(at, timeZone)}`;
}

/** Minutes after midnight as "8:00 am". */
export function clock(minutes: number): string {
  const hour = Math.floor(minutes / 60) % 24;
  const rest = String(minutes % 60).padStart(2, "0");
  return `${hour % 12 === 0 ? 12 : hour % 12}:${rest} ${hour < 12 ? "am" : "pm"}`;
}

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const weekdayShort = (weekday: number): string => WEEK[weekday] ?? "";
export const weekdayLong = (weekday: number): string =>
  ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][weekday] ?? "";

/** "Tuesday and Thursday". The week starts on Monday. */
export const weekdays = (some: readonly number[]): string =>
  list([...new Set(some)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(weekdayLong));

export interface OpenWindow {
  readonly weekday: number;
  readonly opens: number;
  readonly closes: number;
}

/** ["Wed to Fri, 7:00 am to 4:00 pm", "Sat and Sun, 8:00 am to 3:00 pm"]. The week starts on Monday. */
export function openingHours(hours: readonly OpenWindow[]): string[] {
  const texts = new Map<number, string>();
  for (const h of [...hours].sort((a, b) => a.opens - b.opens)) {
    const text = `${clock(h.opens)} to ${clock(h.closes)}`;
    const before = texts.get(h.weekday);
    texts.set(h.weekday, before ? `${before} and ${text}` : text);
  }
  const lines: string[] = [];
  let run: number[] = [];
  const close = () => {
    const first = run[0];
    const last = run.at(-1);
    if (first === undefined || last === undefined) return;
    const names =
      run.length === 1
        ? weekdayShort(first)
        : `${weekdayShort(first)} ${run.length === 2 ? "and" : "to"} ${weekdayShort(last)}`;
    lines.push(`${run.length === 7 ? "Every day" : names}, ${texts.get(first)}`);
    run = [];
  };
  for (const weekday of [1, 2, 3, 4, 5, 6, 0]) {
    const text = texts.get(weekday);
    const last = run.at(-1);
    if (text === undefined || (last !== undefined && texts.get(last) !== text)) close();
    if (text !== undefined) run.push(weekday);
  }
  close();
  return lines;
}

const WALL = inZone("en-GB", { hour: "2-digit", minute: "2-digit" });
/** Minutes after midnight on the clock of a place. */
export const minutesAt = (at: Date | string, timeZone: string): number => {
  const [hour = "0", minute = "0"] = WALL(timeZone).format(new Date(at)).split(":");
  return Number(hour) * 60 + Number(minute);
};

/** The week begins on Monday. */
export const WEEK_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 0];
/** Days beside each other with the same hours: "Tuesday to Friday", "7:00 am to 3:00 pm". A closed day says so. */
export function hourGroups(
  hours: readonly OpenWindow[],
): readonly { readonly days: readonly number[]; readonly name: string; readonly says: string }[] {
  const saysOf = (day: number) =>
    hours
      .filter((h) => h.weekday === day)
      .sort((a, b) => a.opens - b.opens)
      .map((h) => `${clock(h.opens)} to ${clock(h.closes % 1440)}`)
      .join(" and ") || "Closed";
  const groups: { days: number[]; says: string }[] = [];
  for (const day of WEEK_DAYS) {
    const says = saysOf(day);
    const last = groups.at(-1);
    if (last?.says === says) last.days.push(day);
    else groups.push({ days: [day], says });
  }
  const nameOf = (days: readonly number[]) =>
    days.length === 7
      ? "Every day"
      : days.length > 2
        ? `${weekdayLong(days[0] ?? 0)} to ${weekdayLong(days.at(-1) ?? 0)}`
        : days.map(weekdayLong).join(", ");
  return groups.map((g) => ({ ...g, name: nameOf(g.days) }));
}

export interface OpenNext {
  readonly day: Day;
  readonly weekday: number;
  readonly opens: number;
  readonly closes: number;
  /** The door is open at this moment. */
  readonly now: boolean;
}
/** Both days belong to it. A shop has them off (Web 8.10). */
export interface ClosedDays {
  readonly from: Day;
  readonly until: Day;
}
const isClosed = (on: Day, closed: readonly ClosedDays[]): boolean =>
  closed.some((d) => d.from <= on && on <= d.until);
/** Nobody plans days off further ahead. */
const FURTHEST = 400;

/**
 * When somebody can walk in: now, later today, or the next day it opens. Days off do not count. null: no hours are known, or nobody
 * knows when it opens again.
 */
export function openNext(
  hours: readonly OpenWindow[],
  at: Date | string,
  timeZone: string,
  closed: readonly ClosedDays[] = [],
): OpenNext | null {
  const minute = minutesAt(at, timeZone);
  let on = dayAt(at, timeZone);
  // The same weekday once more, so eight days, and the days off between them.
  for (let ahead = 0, left = 8; left > 0 && ahead < FURTHEST; ahead++) {
    if (!isClosed(on, closed)) {
      left -= 1;
      const weekday = utc(on).getUTCDay();
      const window = hours
        .filter((h) => h.weekday === weekday && (ahead > 0 || h.closes > minute))
        .sort((a, b) => a.opens - b.opens)[0];
      if (window) return { ...window, day: on, now: ahead === 0 && window.opens <= minute };
    }
    on = nextDay(on);
  }
  return null;
}

/**
 * ["Closed today", "Closed Mon, May 31. Memorial Day."]: the days off of the next two weeks. They stand below the hours of a week. `others`:
 * single days. If all closed ones in a row have the same sentence, it stands here once.
 */
export function closedLines(
  closed: readonly ClosedDays[],
  today: Day,
  others: readonly SingleDay[] = [],
): string[] {
  const soon = new Date(utc(today).getTime() + 14 * 86_400_000).toISOString().slice(0, 10);
  return closed
    .filter((d) => d.until >= today && d.from <= soon)
    .sort((a, b) => a.from.localeCompare(b.from))
    .map((d) => {
      const note = noteOf(d, others);
      const says =
        d.from > today
          ? `Closed ${daysInFull(d.from, d.until)}`
          : d.until === today
            ? "Closed today"
            : // Not "until": some people would come on that Friday.
              `Closed through ${day(d.until, today)}`;
      return note ? `${says}. ${closeSentence(note)}` : says;
    });
}
const isShutThen = (o: SingleDay): boolean => o.isDifferent && o.windows.length === 0;
/** The one sentence of these days. null: there is none, or there are several, and each stands beside its own day. */
function noteOf(d: ClosedDays, others: readonly SingleDay[]): string | null {
  const notes = new Set(
    others
      .filter((o) => isShutThen(o) && d.from <= o.day && o.day <= d.until)
      .map((o) => o.note?.trim() || null),
  );
  const [only] = notes;
  return notes.size === 1 ? (only ?? null) : null;
}

/** One day that is not like the others (Web 8.4): other hours, none at all, or only a sentence for whoever comes. */
export interface SingleDay {
  readonly day: Day;
  readonly windows: readonly { readonly opens: number; readonly closes: number }[];
  /** false: the hours are those of every week. */
  readonly isDifferent: boolean;
  readonly note: string | null;
}
const fromTo = (windows: SingleDay["windows"]): string =>
  windows.map((h) => `${clock(h.opens)} to ${clock(h.closes)}`).join(" and ");

/**
 * ["Today, 8:00 am to 1:00 pm. The power is out.", "Thu, December 24, 8:00 am to 12:00 pm"]: single days of the next two weeks. A day on
 * which it stays closed is among the days off (`closedLines`), so here is only its sentence.
 */
export function singleDayLines(days: readonly SingleDay[], today: Day): string[] {
  const soon = new Date(utc(today).getTime() + 14 * 86_400_000).toISOString().slice(0, 10);
  return days
    .filter((d) => d.day >= today && d.day <= soon)
    .sort((a, b) => a.day.localeCompare(b.day))
    .flatMap((d) => {
      const on = d.day === today ? "Today" : day(d.day, today);
      const hours = d.isDifferent && d.windows.length > 0 ? `, ${fromTo(d.windows)}` : "";
      if (!hours && !d.note) return [];
      const note = d.note ? closeSentence(d.note) : "";
      return [hours ? `${on}${hours}${note ? `. ${note}` : ""}` : `${on}: ${note}`];
    });
}
/** "Your payouts need a signal.", and "The list of bags needs a signal." */
export function needsSignal(what: string): string {
  const [head = ""] = what.split(" of ");
  const isSeveral = head.endsWith("s") && !head.startsWith("What ");
  return `${what} ${isSeveral ? "need" : "needs"} a signal.`;
}
/** People leave out the last dot. */
export const closeSentence = (text: string): string =>
  /[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;

/** What is different on one day, for a letter or a notice about it. */
export interface DoorOfDay {
  readonly on: Day;
  /** `extra`: both hours are its own. `as_usual` and `closed_after_all`: what was said about it is over. */
  readonly how: "closed" | "earlier" | "later" | "extra" | "as_usual" | "closed_after_all";
  /** The door on that day now. Empty: closed. */
  readonly windows: readonly { readonly opens: number; readonly closes: number }[];
}
export const isShut = (d: Pick<DoorOfDay, "windows">): boolean => d.windows.length === 0;
/** "closes at 1:00 pm today", "is closed on Wednesday, April 21", "is open on Sunday, April 25, from 9:00 am to 2:00 pm" */
export function doorSays(d: DoorOfDay, today: Day): string {
  const when = d.on === today ? "today" : `on ${longDay(d.on)}`;
  const [first, last] = [d.windows[0], d.windows.at(-1)];
  if (!first || !last) return `is closed ${when}${d.how === "closed_after_all" ? " after all" : ""}`;
  if (d.how === "earlier") return `closes at ${clock(last.closes)} ${when}`;
  if (d.how === "later") return `opens at ${clock(first.opens)} ${when}`;
  if (d.how === "as_usual") return `is open ${when} after all`;
  return `is open ${when}${d.on === today ? "" : ","} from ${clock(first.opens)} to ${clock(last.closes)}`;
}

/** What stands beside a door: the hours of every week, and below them the days that are different and come soon. */
export const doorLines = (
  shop: {
    readonly week: readonly OpenWindow[];
    readonly closedDays: readonly ClosedDays[];
    readonly otherDays?: readonly SingleDay[] | undefined;
  },
  today: Day,
): string[] => [
  ...openingHours(shop.week),
  ...closedLines(shop.closedDays, today, shop.otherDays),
  ...singleDayLines(
    (shop.otherDays ?? []).filter(
      (o) =>
        !isShutThen(o) ||
        !shop.closedDays.some((d) => d.from <= o.day && o.day <= d.until && noteOf(d, shop.otherDays ?? [])),
    ),
    today,
  ),
];

const grouped = (whole: number): string => String(whole).replace(/\B(?=(\d{3})+$)/g, ",");

/** "$19.33", "−$3.00". Every amount a customer pays or gets back. */
export function usd(cents: number): string {
  const abs = Math.abs(cents);
  return `${cents < 0 ? "−" : ""}$${grouped(Math.floor(abs / 100))}.${String(abs % 100).padStart(2, "0")}`;
}
/** "148.60 EUR". What stands on a paper that is not in dollars. */
export const inMoneyOf = (currency: string, amount: number): string =>
  `${grouped(Math.floor(amount / 100))}.${String(amount % 100).padStart(2, "0")} ${currency}`;
/** "$22", or "$22.50" if it has cents. The price of a coffee. */
export const price = (cents: number): string =>
  cents % 100 === 0 ? `${cents < 0 ? "−" : ""}$${grouped(Math.abs(cents) / 100)}` : usd(cents);
/** "$1,007". An owner's week or month. Lists that add up come from `dollarsThatAddUp` in core. */
export const dollars = (amount: number): string =>
  `${amount < 0 ? "−" : ""}$${grouped(Math.abs(Math.round(amount)))}`;

/** 250 → "2.5%", 1000 → "10%", 125 → "1.25%" */
export const percent = (bps: number): string => `${Number((bps / 100).toFixed(2))}%`;
/** "1.50%": what a town or a state takes. Always with two places, the way the tax office writes it. */
export const taxPercent = (bps: number): string => `${(bps / 100).toFixed(2)}%`;
/** "7.3%": a share that was worked out, not one that was agreed. */
export const percentShort = (bps: number): string => `${Number((bps / 100).toFixed(1))}%`;

/** "1 bag", "3 bags" */
/** "184P", and "−50P" for points that are gone. */
export const points = (n: number): string => `${n < 0 ? "−" : ""}${Math.abs(n).toLocaleString("en-US")}P`;
export const count = (n: number, one: string, many = `${one}s`): string =>
  `${grouped(n)} ${n === 1 ? one : many}`;

/** "1st", "22nd", "13th" */
export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}

/** "a", "a and b", "a, b and c" */
export function list(words: readonly string[], and = "and"): string {
  if (words.length < 2) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} ${and} ${words.at(-1)}`;
}

/** "Jasmine, peach, black tea": the first letter large, the rest as it is. */
export const sentence = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
/** The same words in the middle of a line. A name in them keeps its large letter. */
export const goesOn = (text: string): string =>
  /^\p{Lu}\p{Lu}/u.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);

/** "0.8 mi", "12 mi" */
export const miles = (m: number): string =>
  m < 9.95 ? `${Math.max(0.1, Math.round(m * 10) / 10).toFixed(1)} mi` : `${Math.round(m)} mi`;

/** Pounds and ounces from grams, as they stand on a bag: "12 oz", "2 lb". */
export function weight(grams: number): string {
  const ounces = grams / 28.349523125;
  const pounds = ounces / 16;
  return pounds >= 0.95 ? `${Number(pounds.toFixed(1))} lb` : `${Math.round(ounces)} oz`;
}

/** A box as it stands on the page for labels: "14 oz, 10 × 7 × 3 in". What nobody knows is left out. */
export const parcel = (
  grams: number | null,
  size: { readonly length: number; readonly width: number; readonly height: number } | null,
): string =>
  [
    grams === null ? "" : `${Math.ceil(grams / 28.349523125 - 1e-9)} oz`,
    size ? `${size.length} × ${size.width} × ${size.height} in` : "",
  ]
    .filter(Boolean)
    .join(", ");

const GRAMS_PER_POUND = 453.59237;
/** "57.50 lb", in a shop that weighs. `digits`: "23.4 lb" of green on the scale. */
export const pounds = (grams: number, digits = 2): string =>
  `${grouped(Math.floor(Number((grams / GRAMS_PER_POUND).toFixed(digits))))}${(grams / GRAMS_PER_POUND).toFixed(digits).replace(/^\d+/, "")} lb`;
/** "7.5 lb", "30 lb", where space is short. */
export const poundsShort = (grams: number): string => `${Number((grams / GRAMS_PER_POUND).toFixed(2))} lb`;
export const toGrams = (lb: number): number => Math.round(lb * GRAMS_PER_POUND);

/** The clock beside a cup: "0:40", "2:45", and "12 h" for a cold brew. */
export function minutesAndSeconds(seconds: number): string {
  if (seconds >= 3600) {
    const minutes = Math.round((seconds % 3600) / 60);
    return `${Math.floor(seconds / 3600)} h${minutes > 0 ? ` ${minutes} min` : ""}`;
  }
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/** For a word that is younger than this version of an app: "cold_brew" stands there as "cold brew". */
export const newWord = (key: string): string => key.replaceAll("_", " ");

export const GRINDS = {
  whole_bean: "whole bean",
  drip: "drip",
  espresso: "espresso",
  french_press: "French press",
} as const;
export const grind = (key: string): string => GRINDS[key as keyof typeof GRINDS] ?? newWord(key);

export const TASTES = {
  fruity_bright: "Fruity and bright",
  chocolate_nutty: "Chocolate and nutty",
  bold_dark: "Bold and dark",
} as const;
export const taste = (key: string): string => TASTES[key as keyof typeof TASTES] ?? sentence(newWord(key));

const BEFORE_A_NAME = /^(dr|mr|mrs|ms|miss|mx|prof|rev|fr|sgt|capt)\.?$/i;
const AFTER_A_NAME = /^(jr|sr|ii|iii|iv|md|phd|esq)\.?,?$/i;
/** Nobody shortens these: "Fullerton Studio", "Kim & Sons". */
const A_COMPANY =
  /&|\d|\b(inc|llc|ltd|co|corp|company|studio|cafe|coffee|roasters?|office|hotel|church|school|college|university|bar|restaurant|bakery|market|shop|store|team|group|club|clinic|bank|library|salon)\b|café/i;
/** And how people call their own: "Mom and Dad", "The Kims", "My sister Ana", "Aunt Rosa". */
const AS_THEY_SAY =
  /\sand\s|[+@]|^the\s.+s$|^(the|my|your|our)\s\S+\s|^(aunt|auntie|uncle|grandma|grandpa|granny|cousin|pastor|coach)\s/i;
/** Korean, Chinese, Greek and others: which part is the last name is something else there. */
const OTHER_LETTERS = /[^\u0020-\u024F\u1E00-\u1EFF\u2010-\u2019]/;
/** "dana" and "DANA" are both "Dana", and "JP" stays. */
const capital = (word: string): string =>
  word
    .split("-")
    .map((w) =>
      w === w.toLowerCase() || (w === w.toUpperCase() && w.length > 2)
        ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
        : w,
    )
    .join("-");

/** The words of a name, without "Dr." and "Jr.". A company, and a name in other letters, stays as it is. */
function partsOf(name: string): readonly string[] {
  const typed = name.trim().replace(/\s+/g, " ");
  if ([OTHER_LETTERS, A_COMPANY, AS_THEY_SAY].some((as) => as.test(typed))) return [typed];
  // "Kim, Dana", but not "Dana Kim, Jr."
  const [, last, first] = /^([^,]+), ?([^,]+)$/.exec(typed) ?? [];
  const inOrder = last && first && !AFTER_A_NAME.test(first) ? `${first} ${last}` : typed.replace(/,.*$/, "");
  const parts = inOrder.split(" ");
  while (parts.length > 1 && BEFORE_A_NAME.test(parts[0] ?? "")) parts.shift();
  while (parts.length > 1 && AFTER_A_NAME.test(parts.at(-1) ?? "")) parts.pop();
  return parts.map(capital);
}
/** "Dana K." for the shop's lists: enough to call out, no more than needed. */
export function shortName(name: string): string {
  const [first = "", ...rest] = partsOf(name);
  const last = rest.at(-1);
  return last ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}
/**
 * The largest word on a bag (roasters 4.9). Everybody at the counter can read it, so it is the short name. It is the whole one as soon as two on
 * the shelf share the short one. `others`: the whole names of everybody whose bag stands there, too.
 */
export function nameOnBag(name: string, others: readonly string[]): string {
  const [short, whole] = [shortName(name), partsOf(name).join(" ")];
  const isShared = others.some((o) => shortName(o) === short && partsOf(o).join(" ") !== whole);
  return isShared ? whole : short;
}
/** The coffees of an order, each once with all of its bags. Somebody can have one in two sizes or two grinds, and a sentence says its name once. */
export function eachCoffee(
  bags: readonly { readonly name: string; readonly quantity: number }[],
): readonly { readonly name: string; readonly quantity: number }[] {
  const all = new Map<string, number>();
  for (const b of bags) all.set(b.name, (all.get(b.name) ?? 0) + b.quantity);
  return [...all].map(([name, quantity]) => ({ name, quantity }));
}
/** "Grind of Guji Hambela", or "Grind of Guji Hambela, 12 oz" when the order has it in another size, too. */
export const whichOne = (
  bag: { readonly name: string; readonly size: string },
  all: readonly { readonly name: string }[],
): string => (all.filter((b) => b.name === bag.name).length > 1 ? `${bag.name}, ${bag.size}` : bag.name);
/** "12 oz", "12 oz × 2". A set has a size like "2 × 6 oz" already, so two of them are "2 × 6 oz, 2 sets". */
export const sizeTimes = (b: { readonly size: string; readonly quantity: number }): string =>
  b.quantity <= 1
    ? b.size
    : /\d\s*[×x]\s*\d/.test(b.size)
      ? `${b.size}, ${b.quantity} sets`
      : `${b.size} × ${b.quantity}`;
/** "Guji Hambela, 12 oz, whole bean", "2 × Marcala, 12 oz, drip", and "Guji and Marcala" for several coffees. */
export function bagsLine(
  bags: readonly {
    readonly name: string;
    readonly size: string;
    readonly grind: string;
    readonly quantity: number;
  }[],
): string {
  const [first] = bags;
  const times = (b: { readonly quantity: number }) => (b.quantity > 1 ? `${b.quantity} × ` : "");
  if (first && bags.length === 1)
    return `${times(first)}${shortCoffee(first.name)}, ${first.size}, ${grind(first.grind).toLowerCase()}`;
  return list(eachCoffee(bags).map((b) => `${times(b)}${shortCoffee(b.name)}`));
}

/**
 * Why nobody hears yet of a ready bag that was sold: "Keep it. The rest is roasted on Tuesday", "It goes in a box". `until`: the day of that roast.
 */
export function keepSays(until: Day | null, bags: number, today: Day): string {
  if (until) return `Keep ${bags === 1 ? "it" : "them"}. The rest is roasted ${onWhen(until, today)}`;
  return bags === 1 ? "It goes in a box" : "They go in a box";
}
/** Beside the changes of an order: "Your House Espresso, whole bean, is set aside already, with the name Elena Ruiz on it. So that stays as it is." */
export function staysAside(
  bags: readonly { readonly name: string; readonly grind: string; readonly quantity: number }[],
  name: string | null,
): string {
  const isOne = bags.length === 1 && bags[0]?.quantity === 1;
  const what = list(bags.map((b) => `${shortCoffee(b.name)}, ${grind(b.grind)},`));
  return `Your ${what} ${isOne ? "is" : "are"} set aside already${name ? `, with the name ${name} on ${isOne ? "it" : "them"}` : ""}. So that stays as it is.`;
}
/** What the order goes on without: "Rwanda Nyamasheke is not in it anymore. The money went back." */
export function notInIt(without: readonly { readonly name: string; readonly quantity: number }[]): string {
  const names = without.map((x) => (x.quantity > 1 ? `${x.quantity} ${x.name}` : x.name));
  const bags = without.reduce((n, x) => n + x.quantity, 0);
  return `${list(names)} ${bags === 1 ? "is" : "are"} not in it anymore. The money went back.`;
}
export const firstName = (name: string): string => partsOf(name)[0] ?? "";

/** "h•••@halstedstreetcoffee.example": enough to know which address it is, for somebody who knows it. */
export function hiddenEmail(email: string): string {
  const [name = "", host = ""] = email.split("@");
  return `${name.charAt(0)}•••@${host}`;
}
/** "(773) •••-0187" */
export function hiddenPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 ? `(${digits.slice(0, 3)}) •••-${digits.slice(6)}` : `•••${digits.slice(-4)}`;
}
/** "(773) 555-0142" */
export function phoneNumber(phone: string): string {
  const digits = phone.replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
  return digits.length === 10 ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}` : phone;
}

/** As many whole words as fit, with "…" where something is missing. */
export function shorten(text: string, most: number): string {
  const line = text.trim().replace(/\s+/g, " ");
  if (line.length <= most) return line;
  const cut = line.slice(0, most - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 1)).replace(/[.,;:]$/, "")}…`;
}

/** The first name of a place in a sentence: "Blue Door" for Blue Door Roasters. */
export const shortShop = (name: string): string =>
  name
    .replace(/\s+(Coffee\s+)?(Roasters|Roastery|Roasting|Coffee|Coffees|Co\.?|Company|Works)$/i, "")
    .trim() || name;

const COUNTRIES =
  /^(Bolivia|Brazil|Burundi|Colombia|Congo|Costa Rica|Cuba|Dominican Republic|Ecuador|El Salvador|Ethiopia|Guatemala|Haiti|Hawaii|Honduras|India|Indonesia|Jamaica|Kenya|Malawi|Mexico|Myanmar|Nicaragua|Panama|Papua New Guinea|Peru|Rwanda|Sumatra|Tanzania|Thailand|Timor|Uganda|Vietnam|Yemen|Zambia) (?=\S+ \S)/;
/** "Ethiopia Guji Hambela" is "Guji Hambela" where there is little room. What is left still has two words, and "Decaf" always stays. */
export const shortCoffee = (name: string): string => name.replace(COUNTRIES, "");

/** "12 oz makes about 18 cups": 19 grams for each, a little rounded down, so nobody is promised too much. */
export const cups = (grams: number): number => Math.floor(grams / 18.8);

/** "Tuesday, April 20", and before it "tomorrow" or "today" if it is so near. */
export function longDayAndHint(on: Day, today: Day): string {
  const hint = when(on, today);
  return hint === "today" || hint === "tomorrow" ? `${hint}, ${longDay(on)}` : longDay(on);
}

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
/** "two days", "a day", "14 days" */
export const daysLong = (n: number): string => (n === 1 ? "a day" : `${numberWord(n)} days`);
/** "a week", "two weeks", and "10 days" when it is no whole number of weeks. */
export const span = (days: number): string =>
  days % 7 !== 0 || days === 0 ? count(days, "day") : days === 7 ? "a week" : `${numberWord(days / 7)} weeks`;
/** "a day", "two days", and "36 hours" when it is no whole number of days. */
export const hoursLong = (n: number): string => (n % 24 === 0 ? daysLong(n / 24) : count(n, "hour"));
/** "a minute", "ten minutes" */
export const minutesLong = (n: number): string => (n === 1 ? "a minute" : `${numberWord(n)} minutes`);
/** "once", "twice", "three times" */
export const times = (n: number): string => ["never", "once", "twice"][n] ?? `${numberWord(n)} times`;
/** "5 to 10 days": so long a bank needs. */
export const BANK_TAKES = `${BANK_FIRST_DAY} to ${BANK_DAYS} days`;
/** Why no button gives it back: it could reach them twice. The shop reads this too. */
export const WITH_THE_BANK =
  "A bank looks at this payment already, so it cannot go back here. Write to us, and one of us helps.";
/** "two", "three", and "11" from there on. */
export const numberWord = (n: number): string => NUMBERS[n] ?? String(n);

const STATES: Readonly<Record<string, string>> = Object.fromEntries(
  `AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC Washington, D.C.
FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine
MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada
NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon
PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia
WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming`
    .split(/[|\n]/)
    .map((line) => [line.slice(0, 2), line.slice(3)]),
);
/** "IL" → "Illinois" */
export const stateName = (code: string): string => STATES[code] ?? code;
/** "Iowa", "ia", as it stands in somebody's own card of contacts. Null: no state is called so. */
export function stateCode(text: string): string | null {
  const said = text.trim().toLowerCase();
  const found = Object.entries(STATES).find(([code, name]) =>
    [code, name].some((n) => n.toLowerCase() === said),
  );
  return found?.[0] ?? null;
}
