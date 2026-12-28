import { tellMistake } from "@eightblocks/contracts";
import { patternOf, saidBy } from "@eightblocks/core/live";
import { keptValue } from "../platform/kept-value";
import { ApiError, ask } from "./ask";

/** What is broken breaks again and again. So many we tell from one start of the app, and each only once. */
const MOST = 5;
const told = new Set<string>();
let place = "/";
export const nowAt = (pattern: string): void => {
  place = pattern;
};

/** Tells us that something in the app stopped: on which page, and what it said. Nothing about the person (Web 10.30). */
export function tellMistakeOfOurs(error: unknown): void {
  // That a server does not answer is nothing that stopped in here.
  if (error instanceof ApiError || keptValue<boolean>("tell_mistakes") === false) return;
  const said = saidBy(error);
  if (told.size >= MOST || told.has(said)) return;
  told.add(said);
  ask(tellMistake, { body: { side: "app", place: patternOf(place), said } }).catch(() => undefined);
}
