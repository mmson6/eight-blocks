import type { CallOnPaper } from "@eightblocks/phone/api/ask";
import type { Turn } from "../out/turns";

/** What Siri says, and from when on. */
export interface Sayings {
  /** When the app wrote them down, in milliseconds. */
  readonly at: number;
  readonly roast: readonly Turn<Saying>[];
  readonly waits: readonly Turn<Saying>[];
}
export interface Saying {
  readonly now: string;
  /** A quarter of an hour later: "As of 8:05: ...". On a busy shelf that is another number. */
  readonly later: string;
}
export interface OutsidePhone {
  /** One of our widgets stands on a screen of it. Only then our server wakes the app for them. */
  hasWidget(): Promise<boolean>;
  /** An Android phone draws its widgets again at these moments. An iPhone does it by itself. */
  wakeWidgets(moments: readonly number[]): void;
  setSayings(all: Sayings): void;
  /** The phone sends these by itself as soon as it has a signal, also while the app is closed. They take the place of the ones before. */
  sendLater(calls: readonly LaterCall[]): void;
}
export interface LaterCall extends CallOnPaper {
  /** After that nobody means it any more. In milliseconds. */
  readonly until: number;
}
