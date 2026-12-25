import { atLocal, localTime } from "../shared/local-time";
import { addDays, nextWorkday, type PlainDate } from "../shared/plain-date";

/** "A person answers within 4 working hours, Monday to Friday, 9 to 5" (Web 11.2, 3.26, App 5.27). */
export const ANSWER_HOURS = 4;
const OPENS = 9 * 60;
const CLOSES = 17 * 60;

/**
 * Until when we promised an answer to a question that came at `askedAt`. Pages show this time, the inbox
 * sorts by it, and the alarm “waits too long” rings at it. Nights, weekends and `holidays` do not count.
 * A safety report has no such time: somebody is called at once.
 */
export function answerBy(
  askedAt: Date,
  timeZone: string,
  holidays: readonly PlainDate[] = [],
  hours = ANSWER_HOURS,
): Date {
  const now = localTime(askedAt, timeZone);
  let left = hours * 60;
  let day = nextWorkday(now.day, holidays);
  let from = day === now.day ? Math.max(OPENS, now.minutes) : OPENS;
  while (from + left > CLOSES) {
    left -= Math.max(0, CLOSES - from);
    day = nextWorkday(addDays(day, 1), holidays);
    from = OPENS;
  }
  return atLocal(day, from + left, timeZone);
}

const EVENING = 18 * 60;
/** "We look within one working day": a claim, a license, an opening (Web 6.10, 6.21). The evening of the next one. */
export const lookedAtBy = (sentAt: Date, timeZone: string, holidays: readonly PlainDate[] = []): Date =>
  atLocal(nextWorkday(addDays(localTime(sentAt, timeZone).day, 1), holidays), EVENING, timeZone);
