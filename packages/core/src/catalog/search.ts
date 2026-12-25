import { type InAList, inOrder } from "./in-order";

/** What the search box looks in (Web 1.17, App 3.26 to 3.29). A city has some hundred coffees at most, so
 * the server reads the list it already has for the home page. No search service is needed. */
export interface Findable extends InAList {
  readonly name: string;
  readonly roaster: string;
  readonly neighborhood: string;
  /** Everything else a customer can read: origin, producer, variety, process, notes, the taste. */
  readonly facts: string;
}

/** "Tarrazú" is found by "tarrazu". */
const wordsOf = (text: string): string[] =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

/** One letter wrong, missing or too many. */
function oneLetterOff(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}

/** Typed letters find the beginning of a word. From five letters on, one of them may be wrong. */
const fits = (typed: string, word: string): boolean =>
  word.startsWith(typed) || (typed.length >= 5 && oneLetterOff(typed, word));

const allIn = (typed: readonly string[], text: string): boolean => {
  const words = wordsOf(text);
  return typed.every((t) => words.some((w) => fits(t, w)));
};

/**
 * Every word that was typed has to be in the coffee somewhere. Coffees with all of it in their name come
 * first, then the others, both in the usual order. Nothing typed finds nothing.
 */
export function searchCoffees<T extends Findable>(typed: string, coffees: readonly T[]): T[] {
  const words = wordsOf(typed);
  if (words.length === 0) return [];
  const byName = coffees.filter((c) => allIn(words, c.name));
  const elsewhere = coffees.filter(
    (c) => !byName.includes(c) && allIn(words, `${c.name} ${c.roaster} ${c.neighborhood} ${c.facts}`),
  );
  return [...inOrder(byName), ...inOrder(elsewhere)];
}
