import { makeShared } from "@eightblocks/phone/api/shared";

/** The name above the list of a tablet. It stands there until somebody has found it, or until nobody looks for it anymore. */
const looked = makeShared<{ readonly words: string }>({ words: "" });
export const useWords = (): string => looked.useNow().words;
export const lookFor = (words: string): void => looked.set({ words });
