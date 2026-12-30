import { createContext, use } from "react";

/**
 * Whom a page is about, if that is not clear without it: somebody works at two shops, and pauses the wrong one. It stands in the bar of each page
 * and below the name of each sheet. null: there is only one.
 */
const Whose = createContext<string | null>(null);
export const WhoseIs = Whose.Provider;
export const useWhose = (): string | null => use(Whose);
