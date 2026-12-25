import type { FlavorFamily } from "./publish";
import { tasteFromWords } from "./taste";

// Coffees come in from a shop's own store, or from a file of it (Web 8.4, 8.5, 8.23, 8.24). Nothing here touches the
// database: what was found is shown first, and only then brought in, as drafts.

export type ImportSource =
  "shopify_feed" | "shopify" | "square" | "squarespace" | "wix" | "woocommerce" | "csv" | "label_photo";
export type ColumnMeans = "name" | "size" | "price" | "description" | "taste" | "leave_out";

/** A sheet: the names of its columns, and the lines. */
export interface Sheet {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
export interface FoundSize {
  readonly label: string;
  /** null: the label says no weight, such as "bag" or "lg". */
  readonly grams: number | null;
  readonly cents: number | null;
  readonly available: boolean;
}
export interface FoundCoffee {
  /** The same coffee next time. */
  readonly ref: string;
  readonly name: string;
  readonly taste: FlavorFamily | null;
  readonly notes: readonly string[];
  readonly description: string | null;
  readonly photo: string | null;
  readonly sizes: readonly FoundSize[];
}
export interface Found {
  readonly coffees: readonly FoundCoffee[];
  readonly skipped: readonly string[];
  readonly unclear: readonly string[];
  readonly lines: number;
  readonly coffeeLines: number;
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

export const plainWords = (html: string): string =>
  html
    .replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;|&apos;/g, "’")
    .replace(/&quot;|&ldquo;|&rdquo;/g, "“")
    .replace(/&[a-z]+;|&#\d+;/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const NOTES =
  /(?:tasting notes?|flavou?r notes?|cupping notes?|notes? of|notes?|tastes? like|we taste|flavou?rs? of)\s*[:–-]?\s*([^\n.!?|]{4,120})/i;

/** "Notes of jasmine, peach and black tea" as three words. */
export function notesFrom(words: string): string[] {
  const hit = NOTES.exec(words);
  if (!hit?.[1]) return [];
  return hit[1]
    .split(/,|\/|\+|&|•|\band\b/i)
    .map((n) =>
      n
        .trim()
        .replace(/^(?:hints? of|a|an|the)\s+/i, "")
        .toLowerCase(),
    )
    .filter((n) => n.length >= 3 && n.length <= 30 && n.split(" ").length <= 3)
    .slice(0, 3);
}

const NOT_COFFEE =
  /\b(mugs?|cups?|tumblers?|gift ?cards?|t-?shirts?|shirts?|hoodies?|hats?|caps?|beanies?|totes?|stickers?|filters?|kettles?|grinders?|scales?|drippers?|chemex|aeropress|v60|french press(?:es)?|press pots?|servers?|brewers?|machines?|spoons?|books?|classes?|class|workshops?|subscriptions?|memberships?|merch|gear|equipment|syrups?|sauces?|tea|teas|chai|matcha|chocolates?|candles?|posters?|pins?|patch|socks|parts?|cold brew cans?|rtd)\b/i;
const COFFEE = /\b(coffee|beans?|espresso|roast|blend|single origin|decaf)\b/i;

/** A mug is no coffee, also when the shop files it under "Coffee". */
function looksLikeCoffee(name: string, kind: string, sizes: readonly FoundSize[]): boolean {
  const weighs = sizes.some((s) => s.grams !== null);
  if (NOT_COFFEE.test(name) && !(weighs && /\b(blend|roast|decaf|espresso)\b/i.test(name))) return false;
  if (weighs) return true;
  if (NOT_COFFEE.test(kind)) return false;
  return COFFEE.test(`${name} ${kind}`);
}

const roastOf = (words: string): "dark" | null =>
  /\b(dark|french|italian) roast\b/i.test(words) ? "dark" : null;

interface Raw {
  readonly ref: string;
  readonly name: string;
  readonly kind: string;
  readonly words: string;
  readonly photo: string | null;
  readonly sizes: readonly { readonly label: string; readonly price: string; readonly available: boolean }[];
}

/** From raw products to what the page shows. `weighs`: what the owner said before about unclear sizes. */
function sort(raws: readonly Raw[], weighs: Readonly<Record<string, number>>, lines: number): Found {
  const coffees: FoundCoffee[] = [];
  const skipped: string[] = [];
  const unclear = new Set<string>();
  let coffeeLines = 0;
  for (const raw of raws) {
    const sizes = sizesOf(raw, weighs);
    if (!looksLikeCoffee(raw.name, raw.kind, sizes) || sizes.every((s) => s.cents === null)) {
      skipped.push(raw.name);
      continue;
    }
    coffeeLines += raw.sizes.length;
    for (const s of sizes) if (s.grams === null) unclear.add(s.label);
    const words = `${raw.kind} ${raw.words}`;
    const notes = notesFrom(raw.words);
    coffees.push({
      ref: raw.ref,
      name: raw.name.trim().slice(0, 80),
      taste: tasteFromWords(notes.length > 0 ? notes.join(", ") : words, roastOf(`${raw.name} ${words}`)),
      notes,
      description: raw.words.slice(0, 2000) || null,
      photo: raw.photo,
      sizes,
    });
  }
  return { coffees, skipped, unclear: [...unclear], lines, coffeeLines };
}

/** "12 oz / Whole Bean" and "12 oz / Drip" are one size here. The grind is asked at the order. */
function sizesOf(raw: Raw, weighs: Readonly<Record<string, number>>): FoundSize[] {
  const byWeight = new Map<string, FoundSize>();
  const known = Object.fromEntries(Object.entries(weighs).map(([k, v]) => [k.toLowerCase(), v]));
  for (const s of raw.sizes) {
    const label = s.label.trim();
    const usual = /^(default title|regular|default|)$/i.test(label);
    // Without a size the weight may stand in the name: "Guji, 12 oz".
    const grams = known[label.toLowerCase()] ?? gramsOf(label) ?? (usual ? gramsOf(raw.name) : null);
    const cents = centsOf(s.price);
    const key = grams === null ? label.toLowerCase() : String(grams);
    const before = byWeight.get(key);
    byWeight.set(key, {
      label: label || "bag",
      grams,
      // The whole beans are never the dearer ones, so the lowest price is theirs.
      cents:
        before?.cents != null && cents !== null
          ? Math.min(before.cents, cents)
          : (cents ?? before?.cents ?? null),
      available: (before?.available ?? false) || s.available,
    });
  }
  return [...byWeight.values()].sort((a, b) => (a.grams ?? 1e9) - (b.grams ?? 1e9));
}

// ---- The public product list of a Shopify store ----------------------------------------------------

export interface ShopifyProduct {
  readonly id: number | string;
  readonly title: string;
  readonly handle?: string;
  readonly body_html?: string | null;
  readonly product_type?: string | null;
  readonly tags?: readonly string[] | string;
  readonly variants?: readonly {
    readonly title?: string | null;
    readonly price?: string | number | null;
    readonly available?: boolean;
  }[];
  readonly images?: readonly { readonly src?: string | null }[];
}

export function foundInFeed(
  products: readonly ShopifyProduct[],
  weighs: Readonly<Record<string, number>> = {},
): Found {
  const raws = products.map((p): Raw => {
    const tags = Array.isArray(p.tags) ? p.tags.join(" ") : String(p.tags ?? "");
    return {
      ref: `shopify:${p.id}`,
      name: p.title,
      kind: `${p.product_type ?? ""} ${tags}`,
      words: plainWords(p.body_html ?? ""),
      photo: p.images?.[0]?.src ?? null,
      sizes: (p.variants ?? []).map((v) => ({
        label: v.title ?? "",
        price: String(v.price ?? ""),
        available: v.available ?? true,
      })),
    };
  });
  return sort(
    raws,
    weighs,
    raws.reduce((n, r) => n + r.sizes.length, 0),
  );
}

// ---- A file ------------------------------------------------------------------------------------------

/** What the columns of each system are called. */
const NAMES: Readonly<Record<Exclude<ColumnMeans, "leave_out">, RegExp>> = {
  name: /^(title|name|item name|product name|product title|product|item|coffee)$/i,
  size: /^(option1 value|option value 1|variation name|size|weight|variant|option|product ?option ?description ?1|attribute 1 value\(s\))$/i,
  price: /^(variant price|price|regular price|item price|price \(usd\)|retail price|sale price)$/i,
  description:
    /^(body \(html\)|description|body|short description|product description|your words|tasting notes|notes)$/i,
  taste: /^(taste|flavou?r|flavou?r family|flavou?r profile)$/i,
};
/** Other columns that help, wherever they stand. */
const HELP = {
  handle: /^(handle|handleid|sku group|id|product id|token)$/i,
  kind: /^(type|product category|category|categories|collection|tags|reporting category)$/i,
  photo: /^(image src|image|images|hosted image urls|productimageurl|photo)$/i,
} as const;

export function guessColumns(columns: readonly string[]): Record<string, ColumnMeans> {
  const guess: Record<string, ColumnMeans> = {};
  const used = new Set<ColumnMeans>();
  for (const means of ["name", "size", "price", "description", "taste"] as const) {
    // The first name in the pattern is the best one, so look for them in that order.
    const names = NAMES[means].source
      .slice(2, -2)
      .split("|")
      .map((n) => new RegExp(`^${n}$`, "i"));
    const column = names
      .map((n) => columns.find((c) => n.test(c.trim()) && guess[c] === undefined))
      .find((c) => c !== undefined);
    if (column !== undefined && !used.has(means)) {
      guess[column] = means;
      used.add(means);
    }
  }
  for (const c of columns) guess[c] ??= "leave_out";
  return guess;
}

export function foundInSheet(
  sheet: Sheet,
  means: Readonly<Record<string, ColumnMeans>>,
  weighs: Readonly<Record<string, number>> = {},
): Found {
  const at = (what: ColumnMeans) => sheet.columns.findIndex((c) => means[c] === what);
  const helps = (what: keyof typeof HELP) => sheet.columns.findIndex((c) => HELP[what].test(c.trim()));
  const [name, size, price, description, taste] = (
    ["name", "size", "price", "description", "taste"] as const
  ).map(at);
  const [handle, kind, photo] = [helps("handle"), helps("kind"), helps("photo")];
  const cell = (row: readonly string[], i: number | undefined): string =>
    i === undefined || i < 0 ? "" : (row[i] ?? "").trim();
  const raws = new Map<string, { raw: Raw; sizes: { label: string; price: string; available: boolean }[] }>();
  let last = "";
  for (const row of sheet.rows) {
    if (row.every((c) => c.trim() === "")) continue;
    // Many systems write the name only into the first line of a product.
    const id = cell(row, handle);
    const own = cell(row, name);
    const key = (id || own || last).toLowerCase();
    if (key === "") continue;
    last = key;
    const before = raws.get(key);
    const line = { label: cell(row, size), price: cell(row, price), available: true };
    if (before) {
      if (line.price !== "" || line.label !== "") before.sizes.push(line);
      continue;
    }
    raws.set(key, {
      sizes: line.price === "" && line.label === "" ? [] : [line],
      raw: {
        ref: `file:${key}`,
        name: own || id,
        kind: cell(row, kind),
        words: plainWords([cell(row, taste), cell(row, description)].filter(Boolean).join("\n")),
        photo: /^https?:\/\//.test(cell(row, photo)) ? (cell(row, photo).split(/[\s,;]+/)[0] ?? null) : null,
        sizes: [],
      },
    });
  }
  return sort(
    [...raws.values()].map(({ raw, sizes }) => ({ ...raw, sizes })),
    weighs,
    sheet.rows.length,
  );
}

// ---- A look every night ------------------------------------------------------------------------------

export interface HereCoffee {
  readonly id: string;
  readonly ref: string;
  readonly name: string;
  readonly saleState: "on_sale" | "sold_out" | "season_over";
  readonly sizes: readonly { readonly grams: number; readonly cents: number }[];
}
export type StoreDifference =
  | {
      readonly kind: "price";
      readonly ref: string;
      readonly coffeeId: string;
      readonly name: string;
      readonly grams: number;
      readonly here: number;
      readonly there: number;
    }
  | {
      readonly kind: "sold_out" | "back" | "gone";
      readonly ref: string;
      readonly coffeeId: string;
      readonly name: string;
    }
  | { readonly kind: "new_coffee"; readonly ref: string; readonly coffee: FoundCoffee };

/** What changed in their own store since the coffees came from there (Web 8.20). Stock is never compared. */
export function differences(there: readonly FoundCoffee[], here: readonly HereCoffee[]): StoreDifference[] {
  const list: StoreDifference[] = [];
  for (const h of here) {
    const t = there.find((x) => x.ref === h.ref);
    if (!t) {
      list.push({ kind: "gone", ref: h.ref, coffeeId: h.id, name: h.name });
      continue;
    }
    for (const size of h.sizes) {
      const now = t.sizes.find((s) => s.grams === size.grams);
      if (now?.cents != null && now.cents !== size.cents) {
        list.push({
          kind: "price",
          ref: h.ref,
          coffeeId: h.id,
          name: h.name,
          grams: size.grams,
          here: size.cents,
          there: now.cents,
        });
      }
    }
    const on = t.sizes.some((s) => s.available);
    if (!on && h.saleState === "on_sale")
      list.push({ kind: "sold_out", ref: h.ref, coffeeId: h.id, name: h.name });
    if (on && h.saleState === "sold_out")
      list.push({ kind: "back", ref: h.ref, coffeeId: h.id, name: h.name });
  }
  for (const t of there) {
    if (!here.some((h) => h.ref === t.ref) && t.sizes.some((s) => s.available)) {
      list.push({ kind: "new_coffee", ref: t.ref, coffee: t });
    }
  }
  return list;
}
