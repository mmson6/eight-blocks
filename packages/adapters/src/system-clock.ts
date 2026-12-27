import type { Clock } from "@eightblocks/core";

/** The real clock. The only place in the system that reads the machine's time. */
export const systemClock: Clock = {
  now: () => new Date(),
};
