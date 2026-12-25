import type { Clock } from "@hereabouts/core";

/** The real clock. The only place in the system that reads the machine's time. */
export const systemClock: Clock = {
  now: () => new Date(),
};
