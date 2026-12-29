import type { TasteAnswers } from "@eightblocks/contracts";
import { useKept } from "@eightblocks/phone/platform/kept-value";

export const NO_TASTE: TasteAnswers = { brew: null, family: null, bagLastsDays: null };
/** The three answers stay on this phone. Whoever signs in takes them along (`src/signin/welcome-back.ts`). */
export const useTasteKept = () => useKept<TasteAnswers>("taste", NO_TASTE);
export const saysSomething = (t: TasteAnswers): boolean =>
  t.brew !== null || t.family !== null || t.bagLastsDays !== null;
