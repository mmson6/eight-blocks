import { answerBy } from "./answer-by";

// How a conversation with us stands: what customers, businesses and shops write to us, and what we write to them (docs/FLOWS.md, part 4). It is decided
// here and nowhere else. The website, both apps and our own pages get the answer (`state`).

export type TalkNow<Moment = Date> =
  /** They wait for us, also if they have written once more after it was solved. `isLate`: the hour that we had named is over. */
  | { readonly is: "open"; readonly answerBy: Moment; readonly isLate: boolean }
  /** We have answered, or the shop has. */
  | { readonly is: "answered" }
  /** What it was about is solved, and nobody has said yet whether everything was all right. `isRecent`: the last line is less than a week old. */
  | { readonly is: "solved"; readonly inMinutes: number; readonly isRecent: boolean }
  /** They said that it was. */
  | { readonly is: "all_right" }
  /** One of us said that nothing is left to say. */
  | { readonly is: "closed"; readonly isRecent: boolean };

export interface TalkFacts {
  readonly status: "open" | "answered" | "closed";
  readonly startedAt: Date;
  /** Their last line. */
  readonly askedAt: Date;
  /** The last line of anybody. */
  readonly lastAt: Date;
  readonly solvedAt: Date | null;
  readonly wasAllRight: boolean | null;
  /** Of its shop, or ours. */
  readonly timeZone: string;
  /** What the city promises. */
  readonly answerHours: number;
}

const WEEK = 7 * 86_400_000;

export function talkNow(t: TalkFacts, now: Date): TalkNow {
  if (t.status === "open") {
    const by = answerBy(t.askedAt, t.timeZone, t.answerHours);
    return { is: "open", answerBy: by, isLate: by < now };
  }
  const isRecent = now.getTime() - t.lastAt.getTime() < WEEK;
  if (t.status === "closed") return t.wasAllRight ? { is: "all_right" } : { is: "closed", isRecent };
  if (!t.solvedAt) return { is: "answered" };
  const minutes = Math.round((t.solvedAt.getTime() - t.startedAt.getTime()) / 60_000);
  return { is: "solved", inMinutes: Math.max(1, minutes), isRecent };
}

/** What they ask next starts a new one. */
export const isTalkOver = (t: TalkNow<unknown>): boolean => t.is === "all_right" || t.is === "closed";
/** An app names it above everything else: it goes on, or our last word is not a week old. */
export const isTalkNews = (t: TalkNow<unknown>): boolean =>
  "isRecent" in t ? t.isRecent : t.is !== "all_right";
