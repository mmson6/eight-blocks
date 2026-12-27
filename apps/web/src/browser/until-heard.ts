import { ApiError } from "@eightblocks/contracts";

const WAITS_S = [0, 2, 5, 15, 60];

/**
 * Says something to the server until it was heard, for what a visitor never sees and somebody else would pay for: a weak signal at a
 * counter must not cost a shop its customer without a fee. It goes on while they walk through our pages. A clear no is an answer, too.
 */
export async function untilHeard(
  say: () => Promise<unknown>,
  waits: readonly number[] = WAITS_S,
): Promise<void> {
  for (const seconds of waits) {
    if (seconds > 0) await new Promise((later) => setTimeout(later, seconds * 1000));
    try {
      await say();
      return;
    } catch (error) {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) return;
    }
  }
}
