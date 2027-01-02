"use client";

import { type AnswerOf, ApiError, call, type EndpointSpec, type InputOf } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

/** Longer than anything takes that we wait for: a photo that is read, forty labels. Then a button must not spin on for ever. */
const PATIENCE_MS = 75_000;

/** Asks the API from the browser, over our own address. */
export const askApi = <const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  how: { readonly key?: string } = {},
): Promise<AnswerOf<E>> =>
  call(spec, input, { baseUrl: "", init: { signal: AbortSignal.timeout(PATIENCE_MS) }, ...how });

/** One sentence for everything a page has no words of its own for. */
export function wentWrong(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something did not work. Please try again.";
  switch (error.code) {
    case "too_often":
      return "Please wait a minute, then try again.";
    case "no_answer":
      return "We cannot reach our server. Check your connection and try again.";
    case "helper_silent":
      return "One of our partners does not answer right now. Please try again in a minute.";
    case "closed_for_a_moment":
      return "We are down for a moment. Nothing is lost. Please try again soon.";
    case "changed_meanwhile":
      return "Somebody was faster. Load the page again to see how it stands.";
    case "sign_in":
      return "Please sign in again.";
    case "with_the_bank":
      return w.WITH_THE_BANK;
    case "invalid_request":
      return "Please check what you typed.";
    default:
      return "Something did not work. Please try again.";
  }
}
export { ApiError };
