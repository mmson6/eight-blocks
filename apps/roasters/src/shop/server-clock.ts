// A clock of a tablet can be wrong by some minutes. Whatever stands beside a time of our server is told by the clock of our server, too.

let ahead = 0;

/** What our server has said, and what this device showed in that moment. */
export function learnServerClock(said: string, here: number): void {
  ahead = Date.parse(said) - here;
}
/** The clock of our server, as far as this device knows it. */
export const serverNow = (): number => Date.now() + ahead;
/** A moment that this device has written down, by the clock of our server. */
export const byServer = (here: number): number => here + ahead;
