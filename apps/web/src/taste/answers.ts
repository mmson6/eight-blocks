import type { TasteAnswers } from "@hereabouts/contracts";
import * as w from "@hereabouts/words";

// The three answers in the address of a page, so that "back" works and nobody needs an account.

type Query = Readonly<Record<string, string | string[] | undefined>>;
export const NO_ANSWERS: TasteAnswers = { brew: null, family: null, bagLastsDays: null };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const known = <T extends object>(all: T, key: string): (keyof T & string) | null =>
  Object.hasOwn(all, key) ? (key as keyof T & string) : null;

export function readAnswers(q: Query): TasteAnswers {
  const days = known(w.BAG_LASTS, one(q.bag));
  return {
    brew: known(w.BREW_WAYS, one(q.brew)),
    family: known(w.TASTE_ANSWERS, one(q.taste)),
    bagLastsDays: days ? Number(days) : null,
  };
}
export const answersInAddress = (a: TasteAnswers): Readonly<Record<string, string | undefined>> => ({
  brew: a.brew ?? undefined,
  taste: a.family ?? undefined,
  bag: a.bagLastsDays ? String(a.bagLastsDays) : undefined,
});
export const saysSomething = (a: TasteAnswers): boolean =>
  a.brew !== null || a.family !== null || a.bagLastsDays !== null;
