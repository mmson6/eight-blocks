import type { OutsidePhone } from "./outside.types";

/** A browser has nothing outside of the page. */
export const outside: OutsidePhone = {
  setPhone: () => undefined,
  liveToken: () => null,
  show: async () => undefined,
  keepOnly: async () => undefined,
  toSearch: () => undefined,
  setSayings: () => undefined,
  hasWidget: async () => false,
  wakeWidgets: () => undefined,
};
