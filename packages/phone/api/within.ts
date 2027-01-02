/**
 * Work that waits for somebody else, and ends after so many milliseconds in any case. On a phone the head of an answer comes first, and a line can
 * break before the rest of it: without an end a button would turn for ever, and a tablet would never ask again who is here.
 */
export async function within<T>(patience: number, work: (stop: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, fail) => {
    timer = setTimeout(() => {
      stop.abort();
      fail(new Error(`Nothing after ${patience} ms`));
    }, patience);
  });
  try {
    return await Promise.race([work(stop.signal), tooLong]);
  } finally {
    clearTimeout(timer);
  }
}
/** Goes on after so long, whether it is done or not. */
export const atMost = (patience: number, work: () => Promise<unknown>): Promise<void> =>
  within(patience, work).then(
    () => undefined,
    () => undefined,
  );
