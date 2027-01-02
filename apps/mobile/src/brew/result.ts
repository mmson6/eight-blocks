import type { From } from "./source";

/** The cup that somebody just made, for the page that asks how it was (App 6.13). */
export interface Cup {
  readonly guide: string;
  readonly from: From;
  /** Null: nobody measured it, because it took a night. */
  readonly seconds: number | null;
}
let last: Cup | null = null;
export const keepCup = (cup: Cup): void => {
  last = cup;
};
export const lastCup = (): Cup | null => last;
