import type { ViewInstance } from "react-native";

/** Where the first card of each letter is. There is one shelf on the screen at a time. */
export const letterCards = new Map<string, ViewInstance>();
/** The first card with this letter tells where it stands. */
export const standsFor = (letter: string) => (card: ViewInstance | null) => {
  if (card) letterCards.set(letter, card);
  else letterCards.delete(letter);
};
