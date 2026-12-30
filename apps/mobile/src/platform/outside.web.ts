import type { OutsidePhone } from "./outside.types";

/** Which orders stand on the lock screen. A test looks here. */
const there = new Set<string>();
const show = () => void Object.assign(window, { onLockScreen: [...there] });

/** A browser has nothing outside of the page. */
export const outside: OutsidePhone = {
  setPhone: () => undefined,
  liveToken: () => null,
  show: async (card) => {
    there.add(card.number);
    show();
  },
  keepOnly: async (cards) => {
    there.clear();
    for (const card of cards) there.add(card.number);
    show();
  },
  toSearch: () => undefined,
  setSayings: () => undefined,
  hasWidget: async () => false,
  wakeWidgets: () => undefined,
};
