import { HelperSilent } from "../ports/helper-silent";

// A timed job goes through a list at four in the morning, and nobody stands beside it. One order that cannot be closed must not keep
// forty others waiting behind it. So each one has its own turn and its own transaction, and what failed is told at the end: the job
// comes again in five minutes, and one of us hears of it (docs/JOBS_AND_MESSAGES.md, part 1).

/** A company that was silent so many times in a row is silent for the next one, too. The rest waits for the next time. */
const SILENT_IN_A_ROW = 3;

/** Everything else is done. */
export class SomeFailed extends AggregateError {
  override readonly name = "SomeFailed";
}

/** The mistakes themselves, one by one, also when a job had several lists. */
export const whatFailed = (error: unknown): readonly unknown[] =>
  error instanceof SomeFailed ? error.errors.flatMap(whatFailed) : [error];

const textOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const isSilent = (error: unknown): boolean => whatFailed(error).every((e) => e instanceof HelperSilent);

async function goThrough<T>(list: readonly T[], work: (one: T) => Promise<unknown>, mostSilent: number) {
  const wrong: unknown[] = [];
  let [done, tried, silent] = [0, 0, 0];
  for (const one of list) {
    if (silent === mostSilent) break;
    tried += 1;
    try {
      const what = await work(one);
      done += typeof what === "number" ? what : 0;
      silent = 0;
    } catch (error) {
      wrong.push(error);
      silent = isSilent(error) ? silent + 1 : 0;
    }
  }
  return { done, wrong, left: list.length - tried };
}

/** Adds up the numbers that the turns bring back: how much was done. Fails at the end when one of them did. */
export async function oneByOne<T>(list: readonly T[], work: (one: T) => Promise<unknown>): Promise<number> {
  const { done, wrong, left } = await goThrough(list, work, SILENT_IN_A_ROW);
  if (wrong.length === 0) return done;
  const waiting = left > 0 ? `, ${left} have to wait` : "";
  throw new SomeFailed(wrong, `${wrong.length} of ${list.length} failed${waiting}: ${textOf(wrong[0])}`);
}

/** A job with several steps does all of them, whatever became of the one before. */
export async function allOf(...steps: readonly (() => Promise<unknown>)[]): Promise<number> {
  const { done, wrong } = await goThrough(steps, (step) => step(), Number.POSITIVE_INFINITY);
  if (wrong.length === 0) return done;
  throw new SomeFailed(wrong, wrong.map(textOf).join("; "));
}
