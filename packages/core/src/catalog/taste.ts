import type { FlavorFamily } from "./publish";

export type RoastLevel = "light" | "medium" | "dark";

export interface Tasted {
  readonly flavorFamily: FlavorFamily;
  readonly roastLevel: RoastLevel | null;
  readonly country: string | null;
  readonly notes: readonly string[];
  readonly decaf: boolean;
  readonly priceCents: number | null;
}

const note = (text: string): string => text.trim().toLowerCase();
/** "Red apple" is an apple, and "dark chocolate" is a chocolate. */
const sameNote = (a: string, b: string): boolean => a === b || a.endsWith(` ${b}`) || b.endsWith(` ${a}`);

function likeness(a: Tasted, b: Tasted): number {
  const theirs = b.notes.map(note);
  const shared = a.notes.map(note).filter((x) => theirs.some((y) => sameNote(x, y))).length;
  const country = a.country !== null && a.country === b.country ? 1 : 0;
  const roast = a.roastLevel !== null && a.roastLevel === b.roastLevel ? 1 : 0;
  return shared * 2 + country + roast;
}

/**
 * "Close in taste": the same taste, and decaf only for decaf. Two points for each tasting note they share,
 * one for the same country, one for the same roast. Then the closest price. Pass `others` without the
 * coffee itself and in the usual order (`inOrder`), which decides what is still equal. An empty list means:
 * do not say "close in taste".
 */
export function closeInTaste<T extends Tasted>(wanted: Tasted, others: readonly T[]): T[] {
  const apart = (c: Tasted) =>
    wanted.priceCents === null || c.priceCents === null ? 0 : Math.abs(c.priceCents - wanted.priceCents);
  return others
    .filter((c) => c.flavorFamily === wanted.flavorFamily && c.decaf === wanted.decaf)
    .map((coffee) => ({ coffee, like: likeness(wanted, coffee) }))
    .sort((a, b) => b.like - a.like || apart(a.coffee) - apart(b.coffee))
    .map((x) => x.coffee);
}

/** Names people search for that no roaster near them may sell. How such a coffee usually tastes. */
const USUALLY: Readonly<Record<string, readonly string[]>> = {
  geisha: ["jasmine", "bergamot", "peach"],
  gesha: ["jasmine", "bergamot", "peach"],
  "blue mountain": ["milk chocolate", "almond", "honey"],
  kona: ["milk chocolate", "almond", "honey"],
  mandheling: ["dark chocolate", "cedar", "spice"],
  sumatra: ["dark chocolate", "cedar", "spice"],
  yemen: ["blueberry", "wine", "cocoa"],
};

const FRUITY =
  /\b(berr(?:y|ies)|\w+berr(?:y|ies)|currant|blackcurrant|cherry|citrus|lemon|lime|orange|grapefruit|bergamot|tangerine|peach|apricot|nectarine|plum|apple|pear|grape|mango|pineapple|papaya|tropical|floral|jasmine|rose|hibiscus|tea|wine)\b/gi;
const NUTTY =
  /\b(chocolate|cocoa|cacao|nut|nutty|almond|hazelnut|pecan|walnut|peanut|caramel|toffee|honey|maple|vanilla|biscuit|graham|fig|brown sugar|butter)\b/gi;
const BOLD =
  /\b(dark chocolate|baker’s chocolate|smok[ey]\w*|tobacco|cedar|spice|clove|molasses|earthy|leather|char)\b/gi;

/**
 * The taste, from a shop's own words, when coffees come in from its store (Web 8.5). A dark roast is bold
 * and dark. For the others the side with more words wins. Null: the words do not decide, so we ask.
 */
export function tasteFromWords(words: string, roast: RoastLevel | null): FlavorFamily | null {
  if (roast === "dark" || /\bdark roast\b/i.test(words)) return "bold_dark";
  const count = (list: RegExp) => new Set((words.match(list) ?? []).map(note)).size;
  const bold = count(BOLD);
  const sides: [FlavorFamily, number][] = [
    ["fruity_bright", count(FRUITY)],
    ["chocolate_nutty", count(NUTTY)],
    ["bold_dark", bold],
  ];
  sides.sort((a, b) => b[1] - a[1]);
  const [first, second] = sides;
  return first && second && first[1] > second[1] ? first[0] : null;
}

/** What to look near when somebody searches for a name that nobody here sells (Web 1.18, App 3.29). */
export function tasteOfAName(search: string): Tasted | null {
  const notes = USUALLY[note(search)];
  const family = notes ? tasteFromWords(notes.join(", "), null) : null;
  if (!notes || !family) return null;
  return { flavorFamily: family, roastLevel: null, country: null, notes, decaf: false, priceCents: null };
}

/**
 * What somebody likes (App 8.8): how long each bar is, from 0 to 1. The answer to the question counts like
 * three bags. A bag counts once, twice after "would buy again", and against its taste after "not for me".
 */
export function likes(
  answer: FlavorFamily | null,
  bags: readonly { readonly flavorFamily: FlavorFamily; readonly again: boolean | null }[],
): Record<FlavorFamily, number> {
  const points: Record<FlavorFamily, number> = { fruity_bright: 0, chocolate_nutty: 0, bold_dark: 0 };
  if (answer) points[answer] += 3;
  for (const bag of bags) points[bag.flavorFamily] += bag.again === null ? 1 : bag.again ? 2 : -1;
  const most = Math.max(1, ...Object.values(points));
  const bar = (family: FlavorFamily) => Math.max(0, points[family]) / most;
  return {
    fruity_bright: bar("fruity_bright"),
    chocolate_nutty: bar("chocolate_nutty"),
    bold_dark: bar("bold_dark"),
  };
}

/** Without an answer one bag says little about somebody. From two on we dare. */
const BAGS_THAT_SAY_SOMETHING = 2;

/**
 * What stands under "For your taste" (Web 12.5), and how we know. The longest bar wins. When two are the same it is their own
 * answer, and then the taste of their latest bag. Null: we do not know yet. `bags`: the latest first.
 */
export function yourTaste(
  answer: FlavorFamily | null,
  bags: readonly { readonly flavorFamily: FlavorFamily; readonly again: boolean | null }[],
): { readonly family: FlavorFamily; readonly from: "answers" | "orders" | "both" } | null {
  if (!answer && bags.length < BAGS_THAT_SAY_SOMETHING) return null;
  const bars = likes(answer, bags);
  const inTurn = [...new Set([...(answer ? [answer] : []), ...bags.map((b) => b.flavorFamily)])];
  const [family] = inTurn.sort((a, b) => bars[b] - bars[a]);
  if (!family || bars[family] === 0) return null;
  const bought = bags.some((b) => b.flavorFamily === family && b.again !== false);
  return { family, from: answer !== family ? "orders" : bought ? "both" : "answers" };
}
