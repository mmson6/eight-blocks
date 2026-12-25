import type { PlainDate } from "../shared/plain-date";
import { columnNamed, type Sheet, whenOf } from "../shared/sheet";
import { nameKey } from "./sales-file";

// The log of a roasting program such as Artisan, Cropster or RoasTime (Web 16.9). We read two weights and a day.

export const ROAST_COLUMNS = {
  batch: ["batch", "batch id", "batch #", "batch number", "roast id", "id", "uuid", "lot id"],
  date: ["date", "roast date", "roasted at", "created at", "start time", "datetime", "date & time"],
  time: ["time", "roast time of day", "start"],
  coffee: ["beans", "coffee", "blend", "roast name", "profile", "title", "name", "green coffee", "product"],
  green: [
    "green weight",
    "weight in",
    "start weight",
    "charge weight",
    "green (lb)",
    "green lb",
    "green in",
    "start weight (lb)",
    "start weight (kg)",
    "start weight (g)",
    "weight in (lb)",
    "weight in (kg)",
    "weight in (g)",
    "green weight (lb)",
    "green weight (kg)",
    "green weight (g)",
  ],
  roasted: [
    "roasted weight",
    "weight out",
    "end weight",
    "drop weight",
    "roasted (lb)",
    "roasted lb",
    "roasted out",
    "end weight (lb)",
    "end weight (kg)",
    "end weight (g)",
    "weight out (lb)",
    "weight out (kg)",
    "weight out (g)",
    "roasted weight (lb)",
    "roasted weight (kg)",
    "roasted weight (g)",
  ],
  unit: ["unit", "weight unit", "units"],
  note: ["notes", "note", "roasting notes", "comments"],
} as const satisfies Record<string, readonly string[]>;
export type RoastMeaning = keyof typeof ROAST_COLUMNS;
export type RoastColumns = Readonly<Partial<Record<RoastMeaning, number>>>;
export const NEEDED_OF_A_ROAST: readonly RoastMeaning[] = ["date", "coffee", "green", "roasted"];

export function guessRoastColumns(columns: readonly string[]): RoastColumns {
  const taken = new Set<number>();
  const guess: Partial<Record<RoastMeaning, number>> = {};
  for (const means of Object.keys(ROAST_COLUMNS) as RoastMeaning[]) {
    const at = columnNamed(columns, ROAST_COLUMNS[means], taken);
    if (at < 0) continue;
    guess[means] = at;
    taken.add(at);
  }
  return guess;
}

export interface FileBatch {
  readonly id: string;
  readonly on: PlainDate;
  readonly minutes: number | null;
  readonly coffee: string;
  readonly greenLb: number;
  readonly roastedLb: number;
  readonly note: string | null;
}
const IN_LB: Readonly<Record<string, number>> = {
  lb: 1,
  lbs: 1,
  kg: 2.20462262,
  g: 0.00220462262,
  oz: 0.0625,
};
const round = (n: number): number => Math.round(n * 100) / 100;

export function readRoasts(
  sheet: Sheet,
  columns: RoastColumns,
  timeZone: string,
): { readonly batches: readonly FileBatch[]; readonly skipped: number } {
  const cell = (row: readonly string[], means: RoastMeaning): string => {
    const at = columns[means];
    return at === undefined ? "" : (row[at] ?? "").trim();
  };
  /** The unit stands in the cell, in its own column, or in the name of the column. */
  const pounds = (row: readonly string[], means: "green" | "roasted"): number | null => {
    const text = cell(row, means);
    const number = Number(
      /[\d.,]+/
        .exec(text)?.[0]
        ?.replace(/,(?=\d{3}\b)/g, "")
        .replace(",", ".") ?? "",
    );
    if (!(number > 0)) return null;
    const title = columns[means] === undefined ? "" : (sheet.columns[columns[means] ?? 0] ?? "");
    const unit =
      /(kg|lbs?|oz|g)\b/i.exec(text)?.[1] ??
      /\((kg|lbs?|oz|g)\)/i.exec(title)?.[1] ??
      cell(row, "unit") ??
      "";
    return round(number * (IN_LB[unit.toLowerCase()] ?? 1));
  };
  const batches: FileBatch[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  for (const row of sheet.rows) {
    if (row.every((c) => c.trim() === "")) continue;
    const when = whenOf(cell(row, "date"), cell(row, "time"), timeZone);
    const greenLb = pounds(row, "green");
    const roastedLb = pounds(row, "roasted");
    const coffee = cell(row, "coffee");
    // Coffee never gets heavier in a roaster, and never loses half.
    if (!when || !greenLb || !roastedLb || coffee === "" || roastedLb > greenLb || roastedLb < greenLb / 2) {
      skipped++;
      continue;
    }
    const id =
      cell(row, "batch") || `${when.on} ${when.minutes ?? ""} ${nameKey(coffee)} ${greenLb} ${roastedLb}`;
    if (seen.has(id)) {
      skipped++;
      continue;
    }
    seen.add(id);
    batches.push({
      id: id.slice(0, 200),
      on: when.on,
      minutes: when.minutes,
      coffee,
      greenLb,
      roastedLb,
      note: cell(row, "note").slice(0, 500) || null,
    });
  }
  return {
    batches: batches.sort((a, b) =>
      a.on < b.on ? -1 : a.on > b.on ? 1 : (a.minutes ?? 0) - (b.minutes ?? 0),
    ),
    skipped,
  };
}
