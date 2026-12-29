import type { LiveCards } from "./live-cards.types";

/** A browser has no lock screen. */
export const liveCards: LiveCards = {
  show: async () => undefined,
  keepOnly: async () => undefined,
};
