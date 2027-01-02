import { expect, it } from "vitest";
import { isTalkNews, isTalkOver, type TalkFacts, talkNow } from "./talk-now";

// It is Thursday, April 22, 2027, noon in Chicago. Somebody wrote at ten, and one of us answers within four hours.
const NOW = new Date("2027-04-22T17:00:00Z");
const at = (hour: string, day = 22): Date => new Date(`2027-04-${day}T${hour}:00Z`);
const talk = (t: Partial<TalkFacts> = {}): TalkFacts => ({
  status: "answered",
  startedAt: at("15:00"),
  askedAt: at("15:00"),
  lastAt: at("15:07"),
  solvedAt: null,
  wasAllRight: null,
  timeZone: "America/Chicago",
  answerHours: 4,
  ...t,
});
const solvedAt = at("15:07");

it.each<[says: string, facts: TalkFacts, now: object, isOver: boolean, isNews: boolean]>([
  [
    "they wait for us",
    talk({ status: "open" }),
    { is: "open", answerBy: at("19:00"), isLate: false },
    false,
    true,
  ],
  [
    "the hour that we had named is over",
    talk({ status: "open", askedAt: at("20:00", 21) }),
    { is: "open", answerBy: at("16:00"), isLate: true },
    false,
    true,
  ],
  [
    "they wrote once more after it was solved",
    talk({ status: "open", solvedAt, lastAt: at("10:00", 2) }),
    { is: "open" },
    false,
    true,
  ],
  ["we have answered, also a month ago", talk({ lastAt: at("15:00", 1) }), { is: "answered" }, false, true],
  ["solved", talk({ solvedAt }), { is: "solved", inMinutes: 7, isRecent: true }, false, true],
  [
    "“Not yet”, and then the shop found it",
    talk({ solvedAt, wasAllRight: false }),
    { is: "solved" },
    false,
    true,
  ],
  [
    "solved a week ago",
    talk({ solvedAt, lastAt: at("16:59", 15) }),
    { is: "solved", isRecent: false },
    false,
    false,
  ],
  [
    "they said that it was all right",
    talk({ status: "closed", solvedAt, wasAllRight: true }),
    { is: "all_right" },
    true,
    false,
  ],
  ["one of us has settled it", talk({ status: "closed" }), { is: "closed", isRecent: true }, true, true],
  [
    "the same, after it was solved",
    talk({ status: "closed", solvedAt, lastAt: at("16:59", 15) }),
    { is: "closed", isRecent: false },
    true,
    false,
  ],
])("a conversation: %s", (_, facts, now, isOver, isNews) => {
  const it = talkNow(facts, NOW);
  expect(it).toMatchObject(now);
  expect([isTalkOver(it), isTalkNews(it)]).toEqual([isOver, isNews]);
});
