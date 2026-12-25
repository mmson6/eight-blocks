import { localTime } from "./local-time";
import { type PlainDate, plainDate } from "./plain-date";

// A file that a shop sends: coffees, orders, roasts. What its cells say, whoever wrote them.

/** A sheet: the names of its columns, and the lines. */
export interface Sheet {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
const GRAMS = { oz: 28.349523125, lb: 453.59237, g: 1, kg: 1000 } as const;
const UNIT: Readonly<Record<string, keyof typeof GRAMS>> = {
  oz: "oz",
  ounce: "oz",
  ounces: "oz",
  lb: "lb",
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
  g: "g",
  gr: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kilo: "kg",
  kilos: "kg",
};

/** "12oz", "2 lb bag", "340 g", "Five pounds": what a bag weighs. null: the words do not say. */
export function gramsOf(label: string): number | null {
  const words: Readonly<Record<string, string>> = {
    one: "1",
    two: "2",
    five: "5",
    ten: "10",
    twelve: "12",
    half: "0.5",
  };
  const text = label.toLowerCase().replace(/\b(one|two|five|ten|twelve|half)\b/g, (w) => words[w] ?? w);
  const hit = /(\d+(?:[.,]\d+)?|\d+\/\d+)\s*-?\s*(ounces?|oz|pounds?|lbs?|grams?|gr|g|kilos?|kg)\b/.exec(
    text,
  );
  if (!hit?.[1] || !hit[2]) return null;
  const [top, bottom] = hit[1].split("/");
  const amount = bottom ? Number(top) / Number(bottom) : Number(hit[1].replace(",", "."));
  const unit = UNIT[hit[2]];
  if (!unit || !(amount > 0)) return null;
  const grams = Math.round(amount * GRAMS[unit]);
  return grams >= 20 && grams <= 20_000 ? grams : null;
}

/** "$22.00", "22", "1,234.50" in cents. */
export function centsOf(text: string): number | null {
  const clean = text
    .replace(/[^\d.,]/g, "")
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const cents = Math.round(Number(clean) * 100);
  return cents > 0 && cents <= 1_000_000 ? cents : null;
}

/** "$22.00", "-5", "(5.00)", "1,234.50" in cents, also below zero. Null: no amount. Empty is no amount either. */
export function amountOf(text: string): number | null {
  const trimmed = text.trim();
  const isLess = /^\(.*\)$/.test(trimmed) || /^[^\d]*[-−]/.test(trimmed);
  const clean = trimmed
    .replace(/[^\d.,]/g, "")
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(",", ".");
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(clean)) return null;
  const amount = Math.round(Number(clean) * 100);
  return amount > 1_000_000_00 ? null : isLess ? -amount : amount;
}

const MONTH_NAMES = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const two = (n: number): string => String(n).padStart(2, "0");
const dayOf = (year: number, month: number, day: number): PlainDate | null => {
  const y = year < 100 ? 2000 + year : year;
  const text = `${y}-${two(month)}-${two(day)}`;
  const at = new Date(`${text}T00:00:00Z`);
  return y >= 2000 && y < 2100 && !Number.isNaN(at.getTime()) && at.getUTCDate() === day
    ? plainDate(text)
    : null;
};
const minutesOf = (text: string): number | null => {
  const hit = /(\d{1,2}):(\d{2})(?::\d{2})?(?:\.\d+)?\s*([ap])?\.?m?/i.exec(text);
  if (!hit) return null;
  const hour = Number(hit[1]);
  const half = hit[3]?.toLowerCase();
  const full = half === "p" && hour < 12 ? hour + 12 : half === "a" && hour === 12 ? 0 : hour;
  const minutes = full * 60 + Number(hit[2]);
  return minutes < 1440 ? minutes : null;
};

/**
 * "2027-04-10 09:14:22 -0500", "4/10/27", "Apr 10, 2027 9:14 am", or the day number of a spreadsheet. The month
 * stands first in "4/10": these are shops in the United States. Null: it is no day.
 */
export function whenOf(
  text: string,
  time: string,
  timeZone: string,
): { readonly on: PlainDate; readonly minutes: number | null } | null {
  const t = text.trim();
  const serial = /^\d{5}(\.\d+)?$/.exec(t);
  if (serial) {
    const n = Number(t);
    const at = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86_400_000).toISOString().slice(0, 10);
    const minutes = minutesOf(time) ?? (n % 1 > 0 ? Math.round((n % 1) * 1440) : null);
    return n > 36_000 && n < 74_000 ? { on: plainDate(at), minutes } : null;
  }
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(.*)$/.exec(t);
  const us = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(.*)$/.exec(t);
  const word = /^(?:[a-z]{3,9},?\s+)?([a-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})(.*)$/i.exec(t);
  let day: PlainDate | null = null;
  let rest = "";
  if (iso) {
    day = dayOf(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    rest = iso[4] ?? "";
  } else if (us) {
    day = dayOf(Number(us[3]), Number(us[1]), Number(us[2]));
    rest = us[4] ?? "";
  } else if (word) {
    const month = MONTH_NAMES.indexOf((word[1] ?? "").slice(0, 3).toLowerCase());
    day = month < 0 ? null : dayOf(Number(word[3]), month + 1, Number(word[2]));
    rest = word[4] ?? "";
  }
  if (!day) return null;
  const minutes = minutesOf(rest) ?? minutesOf(time);
  // With "Z" or "-0500" it is a moment. The clock of the shop says which day that was.
  const zone = /(?:Z|UTC|([+-])(\d{2}):?(\d{2}))\s*$/.exec(rest);
  if (zone && minutes !== null) {
    const off = zone[1] ? (Number(zone[2]) * 60 + Number(zone[3])) * (zone[1] === "-" ? -1 : 1) : 0;
    const shown = localTime(new Date(Date.parse(`${day}T00:00:00Z`) + (minutes - off) * 60_000), timeZone);
    return { on: shown.day, minutes: shown.minutes };
  }
  return { on: day, minutes };
}

/** The first of these names that a sheet has. Names stand in the order of how sure they are. */
export function columnNamed(
  columns: readonly string[],
  names: readonly string[],
  taken: ReadonlySet<number>,
): number {
  for (const name of names) {
    const at = columns.findIndex((c, i) => !taken.has(i) && c.trim().toLowerCase() === name);
    if (at >= 0) return at;
  }
  return -1;
}
