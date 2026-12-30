import {
  type AnswerOf,
  APP_HEADER,
  ApiError,
  call,
  type EndpointSpec,
  type InputOf,
} from "@eightblocks/contracts";
import { randomUUID } from "expo-crypto";
import { isBrowser } from "../look/os";
import { cookies } from "./cookies";
import { APP, SITE, USER_AGENT } from "./site";
import { tooOld } from "./too-old";

/** One call, with our cookies and our name on it. After so long nobody waits any more: a button must not spin on for ever. */
const fetchWithin =
  (patience: number): typeof fetch =>
  async (address, init = {}) => {
    const line = cookies.line();
    if (line === null) throw new Error("The phone has not been unlocked yet");
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), patience);
    try {
      const answer = await fetch(address, {
        ...init,
        signal: stop.signal,
        credentials: isBrowser ? "include" : "omit",
        headers: {
          ...(init.headers as Record<string, string>),
          [APP_HEADER]: APP,
          ...(isBrowser ? {} : { "user-agent": USER_AGENT, ...(line ? { cookie: line } : {}) }),
        },
      });
      if (!isBrowser) cookies.take(answer.headers.get("set-cookie"));
      return answer;
    } finally {
      clearTimeout(timer);
    }
  };
export const ourFetch = fetchWithin(30_000);
/** A photo over a slow line. */
const patientFetch = fetchWithin(75_000);

/** Asks the API. Every screen goes through here. */
export const ask = <const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  how: { readonly key?: string } = {},
): Promise<AnswerOf<E>> =>
  call(spec, input, { baseUrl: SITE, fetch: ourFetch, ...how }).catch((error: unknown) => {
    if (error instanceof ApiError && error.code === "update_needed") tooOld.set({ is: true });
    throw error;
  });

/** Sends a photo to an address of the API. The file itself is the body. */
export async function sendFile<T>(path: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<T> {
  const answer = await patientFetch(`${SITE}${path}`, {
    method: "POST",
    headers: { "content-type": type },
    body: bytes,
  }).catch(() => null);
  if (!answer) throw new ApiError("no_answer", 0, {});
  const said = (await answer.json().catch(() => ({}))) as T & { error?: { code?: ApiError["code"] } };
  if (!answer.ok) throw new ApiError(said.error?.code ?? "went_wrong", answer.status, {});
  return said;
}

/** One sentence for everything a screen has no words of its own for. */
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
      return "Somebody was faster. Pull the page down to see how it stands.";
    case "sign_in":
      return "Please sign in again.";
    case "update_needed":
      return "This needs the new version of the app.";
    case "invalid_request":
      return "Please check what you typed.";
    default:
      return "Something did not work. Please try again.";
  }
}

/** For a call that must happen once. The same key again gives the same answer. */
export const newKey = (): string => `app-${randomUUID()}`;

export { ApiError };
