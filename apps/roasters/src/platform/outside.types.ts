import type { Turn } from "../out/turns";

/** What Siri says, and from when on. */
export interface Sayings {
  readonly roast: readonly Turn<string>[];
  readonly waits: readonly Turn<string>[];
}
export interface OutsidePhone {
  /** One of our widgets stands on a screen of it. Only then our server wakes the app for them. */
  hasWidget(): Promise<boolean>;
  /** An Android phone draws its widgets again at these moments. An iPhone does it by itself. */
  wakeWidgets(moments: readonly number[]): void;
  setSayings(all: Sayings): void;
}
