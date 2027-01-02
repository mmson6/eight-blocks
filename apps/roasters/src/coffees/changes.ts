import type { CoffeeSheet } from "@eightblocks/contracts";

const MOST_NOTES = 6;

/** What stands in the fields. Numbers are text while somebody types them. */
export interface Typed {
  readonly name: string;
  readonly taste: CoffeeSheet["taste"];
  readonly roastLevel: CoffeeSheet["roastLevel"];
  readonly notes: string;
  readonly origin: string;
  readonly process: string;
  readonly decaf: boolean;
  readonly organic: boolean;
  readonly flavored: boolean;
  readonly ingredients: string;
  readonly allergens: string;
  readonly bestFrom: string;
  readonly bestUntil: string;
  readonly maxBags: string;
  readonly days: readonly string[];
}
export const typedOf = (c: CoffeeSheet): Typed => ({
  name: c.name,
  taste: c.taste,
  roastLevel: c.roastLevel,
  notes: c.notes.join(", "),
  origin: c.origin ?? "",
  process: c.process ?? "",
  decaf: c.decaf,
  organic: c.organic,
  flavored: c.flavored,
  ingredients: c.ingredients ?? "",
  allergens: c.allergens ?? "",
  bestFrom: c.bestFrom === null ? "" : String(c.bestFrom),
  bestUntil: c.bestUntil === null ? "" : String(c.bestUntil),
  maxBags: c.maxBags === null ? "" : String(c.maxBags),
  days: c.days,
});
const words = (text: string): string | null => text.trim() || null;
const number = (text: string): number | null => (/^\d{1,4}$/.test(text.trim()) ? Number(text) : null);
const notesOf = (text: string): string[] =>
  text
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean)
    .slice(0, MOST_NOTES);

/** What was typed, without the fields that say again what stood there before. null: nothing is left. */
export function onlyNew(before: Typed, typed: Partial<Typed>): Partial<Typed> | null {
  const left = Object.entries(typed).filter(
    ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof Typed]),
  );
  return left.length === 0 ? null : (Object.fromEntries(left) as Partial<Typed>);
}

/** Only what is different now, so that nobody overwrites what somebody else changes at the same time. */
export function changesOf(before: Typed, now: Typed) {
  const is = <K extends keyof Typed>(key: K) => JSON.stringify(before[key]) !== JSON.stringify(now[key]);
  return {
    ...(is("name") ? { name: now.name.trim() } : {}),
    ...(is("taste") ? { taste: now.taste } : {}),
    ...(is("roastLevel") ? { roastLevel: now.roastLevel } : {}),
    ...(is("notes") ? { notes: notesOf(now.notes) } : {}),
    ...(is("origin") ? { origin: words(now.origin) } : {}),
    ...(is("process") ? { process: words(now.process) } : {}),
    ...(is("decaf") ? { decaf: now.decaf } : {}),
    ...(is("organic") ? { organic: now.organic } : {}),
    ...(is("flavored") ? { flavored: now.flavored } : {}),
    ...(is("ingredients") ? { ingredients: words(now.ingredients) } : {}),
    ...(is("allergens") ? { allergens: words(now.allergens) } : {}),
    ...(is("bestFrom") ? { bestFrom: number(now.bestFrom) } : {}),
    ...(is("bestUntil") ? { bestUntil: number(now.bestUntil) } : {}),
    ...(is("maxBags") ? { maxBags: number(now.maxBags) } : {}),
    ...(is("days") ? { days: [...now.days] } : {}),
  };
}
