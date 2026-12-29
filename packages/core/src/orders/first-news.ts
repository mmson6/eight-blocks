import { atLocal, localTime } from "../shared/local-time";

/** Nobody is woken up by a bag of coffee: from seven in the morning on. */
const FIRST_NEWS_MINUTES = 7 * 60;
/** When a customer hears that the bag is ready, if somebody puts it on the shelf before that. null: right away. */
export function firstNewsAt(now: Date, timeZone: string): Date | null {
  const { day, minutes } = localTime(now, timeZone);
  return minutes < FIRST_NEWS_MINUTES ? atLocal(day, FIRST_NEWS_MINUTES, timeZone) : null;
}
