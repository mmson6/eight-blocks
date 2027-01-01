import { SECOND_LOOK_DAYS } from "../shared/limits";
import { atLocal, localTime } from "../shared/local-time";
import { addDays, nextWorkday } from "../shared/plain-date";

const OPENS = 9 * 60;
const CLOSES = 17 * 60;
/** "Ask us to look again": within two working days, as hours of a working day. */
export const SECOND_LOOK_HOURS = (SECOND_LOOK_DAYS * (CLOSES - OPENS)) / 60;

/**
 * "A person answers within 4 working hours, Monday to Friday, 9 to 5" (Web 11.2, 3.26, App 5.27): until when we promised an
 * answer to a question that came at `askedAt`. `hours` is a rule of the city (`market.support_answer_hours`). Pages show this
 * time, the inbox sorts by it, and the alarm “waits too long” rings at it. Nights and weekends do not count.
 * A safety report has no such time: somebody is called at once.
 */
export function answerBy(askedAt: Date, timeZone: string, hours: number): Date {
  const now = localTime(askedAt, timeZone);
  let left = hours * 60;
  let day = nextWorkday(now.day);
  let from = day === now.day ? Math.max(OPENS, now.minutes) : OPENS;
  while (from + left > CLOSES) {
    left -= Math.max(0, CLOSES - from);
    day = nextWorkday(addDays(day, 1));
    from = OPENS;
  }
  return atLocal(day, from + left, timeZone);
}

const EVENING = 18 * 60;
/** "We look within one working day": a claim, a license, an opening (Web 6.10, 6.21). The evening of the next one. */
export const lookedAtBy = (sentAt: Date, timeZone: string): Date =>
  atLocal(nextWorkday(addDays(localTime(sentAt, timeZone).day, 1)), EVENING, timeZone);
