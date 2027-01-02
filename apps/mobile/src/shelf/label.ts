import * as w from "@eightblocks/words";

// What the label of a bag says (App 6.6 and 6.7). The phone reads the letters, and this finds the coffee, the roast date and the weight.

export interface ReadLine {
  readonly text: string;
  /** How high the letters are, as a part of the picture. The name of a coffee is the largest thing on most labels. */
  readonly size: number;
  /** How far from the top. */
  readonly top: number;
}

/** A coffee that we know, so that its own name and picture can stand on the shelf. */
export interface Known {
  readonly id: string;
  readonly name: string;
  readonly shop: string;
}

export interface Label<K extends Known> {
  readonly coffee: K | null;
  /** What we would call it if we do not know it. */
  readonly name: string | null;
  readonly roastedOn: string | null;
  readonly grams: number | null;
}

// ---- The roast date ------------------------------------------------------------------------------

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const GAP = "[\\s./\\-–]*";
/** "Apr 2027" is not the 20th of April in 27. */
const YEAR = "[\\s.,/\\-–']+(20\\d\\d|\\d\\d)\\b";
const NO_YEAR = "(?![\\s.,/\\-–']*\\d)";
const DATES: readonly (readonly [RegExp, (m: RegExpExecArray) => readonly (string | undefined)[]])[] = [
  // 2027-04-16
  [/\b(20\d\d)[-./](\d{1,2})[-./](\d{1,2})\b/g, (m) => [m[1], m[2], m[3]]],
  // 4/16/27, 04.16.2027, 04-16-27
  [/\b(\d{1,2})\s?[-./]\s?(\d{1,2})\s?[-./]\s?(20\d\d|\d\d)\b/g, (m) => [m[3], m[1], m[2]]],
  // Apr 16, 2027 and APR 16 '27
  [new RegExp(`\\b${MONTH}${GAP}(\\d{1,2})(?:st|nd|rd|th)?${YEAR}`, "gi"), (m) => [m[3], m[1], m[2]]],
  // 16 Apr 2027, 16APR27
  [
    new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?${GAP}${MONTH}${GAP}'?(20\\d\\d|\\d\\d)\\b`, "gi"),
    (m) => [m[3], m[2], m[1]],
  ],
  // Apr 16
  [
    new RegExp(`\\b${MONTH}${GAP}(\\d{1,2})(?:st|nd|rd|th)?\\b${NO_YEAR}`, "gi"),
    (m) => [undefined, m[1], m[2]],
  ],
  // Roasted 4/16
  [/(?<![\d./-])(\d{1,2})\/(\d{1,2})(?![\d./-])/g, (m) => [undefined, m[1], m[2]]],
];

/** Older than this is another year, or not a roast date. */
const OLDEST_DAYS = 400;
const dayOf = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

function isoOf(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10)
    : null;
}

/** A day that can be a roast date. Without a year it is the last time that this day was. */
function possible(
  parts: readonly (string | undefined)[],
  today: string,
): { readonly on: string; readonly hasYear: boolean } | null {
  const [y, m = "", d = ""] = parts;
  const named = MONTHS.indexOf(m.slice(0, 3).toLowerCase());
  let [month, day] = [named >= 0 ? named + 1 : Number(m), Number(d)];
  // 16/04/2027 is no American date, and still only one day fits.
  if (named < 0 && month > 12 && day <= 12) [month, day] = [day, month];
  const thisYear = Number(today.slice(0, 4));
  const years = y ? [Number(y) < 100 ? 2000 + Number(y) : Number(y)] : [thisYear, thisYear - 1];
  for (const year of years) {
    const on = isoOf(year, month, day);
    if (!on) continue;
    const age = dayOf(today) - dayOf(on);
    if (age >= 0 && age <= OLDEST_DAYS) return { on, hasYear: y !== undefined };
  }
  return null;
}

/** An O in a number is a zero. */
const digits = (text: string): string =>
  text
    .replace(/(?<=\d)[oO](?=[\d/.\-\s]|$)|(?<=[\s/.-]|^)[oO](?=\d)/g, "0")
    .replace(/(?<=\d)[Il|](?=\d)/g, "1");

const ROAST = /roast(ed)?|baked|fresh/i;
const END = /best\s*(by|before)|use\s*by|sell\s*by|exp|enjoy\s*by|drink\s*by/i;

/** The day of the roast. A line that says so wins, and "best by" is another day. */
export function roastDateIn(lines: readonly Pick<ReadLine, "text">[], today: string): string | null {
  const found: { readonly on: string; readonly points: number }[] = [];
  for (const [i, line] of lines.entries()) {
    const text = digits(line.text);
    const before = lines[i - 1]?.text ?? "";
    for (const [pattern, partsOf] of DATES)
      for (const m of text.matchAll(pattern)) {
        const day = possible(partsOf(m as RegExpExecArray), today);
        if (!day) continue;
        const says = text.slice(0, m.index);
        // "Roasted on" stands in the same line or above it.
        const isEnd = END.test(says) || (!ROAST.test(says) && END.test(before));
        const isRoast = ROAST.test(says) || (!isEnd && ROAST.test(before));
        if (isEnd) continue;
        found.push({ on: day.on, points: (isRoast ? 10 : 0) + (day.hasYear ? 2 : 0) });
      }
  }
  return found.sort((a, b) => b.points - a.points || b.on.localeCompare(a.on))[0]?.on ?? null;
}

// ---- The weight ----------------------------------------------------------------------------------

const UNITS: readonly (readonly [RegExp, number])[] = [
  [/(\d+(?:[.,]\d+)?)\s*(?:oz|ounces?)\b/gi, 28.349523125],
  [/(\d+(?:[.,]\d+)?)\s*(?:lbs?|pounds?)\b/gi, 453.59237],
  [/(\d+(?:[.,]\d+)?)\s*kg\b/gi, 1000],
  [/(\d{2,5})\s*(?:g|gr|grams?)\b/gi, 1],
];
/** What a bag holds, in grams. A label mostly says it twice. */
export function gramsIn(lines: readonly Pick<ReadLine, "text">[]): number | null {
  for (const [pattern, grams] of UNITS)
    for (const { text } of lines)
      for (const m of digits(text).matchAll(pattern)) {
        const all = Math.round(Number((m[1] ?? "").replace(",", ".")) * grams);
        if (all >= 50 && all <= 5_000) return all;
      }
  return null;
}

// ---- The name ------------------------------------------------------------------------------------

/** Words as they are compared: no accents, no signs, "&" as nothing. */
const wordsOf = (text: string): readonly string[] =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1);

/** One letter off is still the same word if it is long enough. A camera reads "Harnbela" for "Hambela". */
function isAlike(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false;
  let [i, j, off] = [0, 0, 0];
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++off > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return off + (a.length - i) + (b.length - j) <= 1;
}

/** Words that stand on every bag and say nothing about which one it is. */
const COMMON = new Set(
  "coffee roasters roastery roasting company co whole bean beans blend single origin".split(" "),
);

/** So much of a name has to stand on the bag. */
const ENOUGH = 0.6;

/** The coffee that is on the label, if we know it. Two of the same name are told apart by their roaster. */
export function coffeeOn<K extends Known>(
  lines: readonly Pick<ReadLine, "text">[],
  known: readonly K[],
): K | null {
  const there = lines.flatMap((l) =>
    wordsOf(l.text.replaceAll("rn", "m") === l.text ? l.text : `${l.text} ${l.text.replaceAll("rn", "m")}`),
  );
  const has = (word: string) => there.some((t) => isAlike(t, word));
  const share = (words: readonly string[]): number =>
    words.length === 0 ? 0 : words.filter(has).length / words.length;
  let best: { readonly coffee: K; readonly points: number } | null = null;
  for (const coffee of known) {
    const own = wordsOf(coffee.name).filter((word) => !COMMON.has(word));
    const name = share(own);
    const shop = share(wordsOf(w.shortShop(coffee.shop)).filter((word) => !COMMON.has(word)));
    // "House Blend" is on many bags. Then the roaster has to be on it, too.
    const points = name + shop * 0.5;
    const isIt = name === 1 ? shop > 0 || own.length > 1 : name >= ENOUGH && shop === 1;
    if (isIt && (!best || points > best.points)) best = { coffee, points };
  }
  return best?.coffee ?? null;
}

const NOT_A_NAME =
  /roast|net\s*w|weight|\boz\b|\blb\b|\d{3,}|www|\.com|http|best by|whole bean|ground|espresso$|filter$|notes?:|altitude|process/i;
/** Lines of the same size that stand below each other are one name: "Colombia", "Pink Bourbon". */
const SAME_SIZE = 0.72;

/** The number of an order stands only on a sticker of ours, and there the name of a person is the largest word (roasters 4.9). */
const OUR_STICKER = /\bEB\s?[-–]\s?\d{4}/i;

/** What the largest letters say. It is a guess, and somebody looks at it before it goes on the shelf. */
export function nameOn(lines: readonly ReadLine[]): string | null {
  const words = lines.filter((l) => /\p{L}{3}/u.test(l.text));
  const person = lines.some((l) => OUR_STICKER.test(l.text)) ? Math.max(0, ...words.map((l) => l.size)) : 0;
  const some = words.filter(
    (l) => !NOT_A_NAME.test(l.text) && l.text.length <= 40 && (person === 0 || l.size < person * SAME_SIZE),
  );
  const largest = Math.max(0, ...some.map((l) => l.size));
  if (largest === 0) return null;
  const large = some.filter((l) => l.size >= largest * SAME_SIZE).sort((a, b) => a.top - b.top);
  const name = large
    .slice(0, 2)
    .map((l) => l.text.trim())
    .join(" ")
    .replace(/\s+/g, " ")
    .slice(0, 80);
  // "KENYA KARIMIKUI" shouts.
  return name === name.toUpperCase()
    ? name.toLowerCase().replace(/(?<=^|[\s\-/])\p{L}/gu, (l) => l.toUpperCase())
    : name;
}

export function readLabel<K extends Known>(
  lines: readonly ReadLine[],
  known: readonly K[],
  today: string,
): Label<K> {
  const coffee = coffeeOn(lines, known);
  return {
    coffee,
    name: coffee ? coffee.name : nameOn(lines),
    roastedOn: roastDateIn(lines, today),
    grams: gramsIn(lines),
  };
}
