/** So many milliseconds is the clock of the pretend world ahead of the one of this phone (pretend.ts). For everybody else: none. */
let ahead = 0;
export const setAhead = (ms: number): void => {
  ahead = ms;
};
/** What time it is. Only what a phone has to know without a signal asks here: whether a shop is open, how long a brew runs. */
export const now = (): Date => new Date(Date.now() + ahead);
/** The time zone of this phone: for what it says about itself. A shop has its own. */
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
