/** What time it is. Only what a phone has to know without a signal asks here: whether a shop is open, how long a brew runs. */
export const now = (): Date => new Date();
/** The time zone of this phone: for what it says about itself. A shop has its own. */
export const zoneHere = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;
