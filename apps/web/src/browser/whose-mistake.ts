/** What a browser says when it is offline, when somebody leaves a page, or about sizes that settle one moment later. */
const NOTHING_BROKE =
  /ResizeObserver loop|^Script error\.?$|Failed to fetch|Load failed|NetworkError|network connection was lost|aborted/i;
/** Something that the visitor added to the browser. */
const ADDED = /-extension:\/\/|webkit-masked-url:/;

/**
 * Did a script of ours break? A browser also reports what its extensions do, what Stripe's own script does, and a call that was cut off
 * because somebody went on. `origin`: our address, where all of our scripts come from.
 */
export function isOurMistake(error: unknown, origin: string): error is Error {
  if (!(error instanceof Error) || error.name === "AbortError") return false;
  // The page has its own words for what the API says no to. Only a page that forgot one of them gets here.
  if ("code" in error && (error.code === "no_answer" || error.code === "helper_silent")) return false;
  const stack = error.stack ?? "";
  return !NOTHING_BROKE.test(error.message) && !ADDED.test(stack) && stack.includes(`${origin}/_next/`);
}
