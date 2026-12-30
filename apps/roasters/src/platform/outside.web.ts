import type { OutsidePhone } from "./outside.types";

/** A browser has no home screen, and nobody there who speaks. */
export const outside: OutsidePhone = {
  hasWidget: () => Promise.resolve(false),
  wakeWidgets: () => undefined,
  setSayings: () => undefined,
  sendLater: () => undefined,
};
