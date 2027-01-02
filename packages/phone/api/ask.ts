import {
  type AnswerOf,
  APP_HEADER,
  ApiError,
  call,
  type EndpointSpec,
  type InputOf,
} from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { onlineManager } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { isBrowser } from "../look/os";
import { cookies } from "./cookies";
import { APP, SITE, USER_AGENT } from "./site";
import { tooOld } from "./too-old";
import { within } from "./within";

/** Our name, and who is signed in here. null: the phone has not been unlocked since it was switched on. */
function ourHeaders(): Readonly<Record<string, string>> | null {
  const line = cookies.line();
  if (line === null) return null;
  return {
    [APP_HEADER]: APP,
    ...(isBrowser ? {} : { "user-agent": USER_AGENT, ...(line ? { cookie: line } : {}) }),
  };
}
/** One call, with our cookies and our name on it. After so long nobody waits anymore, also not for the rest of an answer that has begun. */
const fetchWithin =
  (patience: number): typeof fetch =>
  async (address, init = {}) => {
    const ours = ourHeaders();
    if (ours === null) throw new Error("The phone has not been unlocked yet");
    return within(patience, async (stop) => {
      const answer = await fetch(address, {
        ...init,
        signal: stop,
        credentials: isBrowser ? "include" : "omit",
        headers: { ...(init.headers as Record<string, string>), ...ours },
      });
      if (!isBrowser) cookies.take(answer.headers.get("set-cookie"));
      const words = await answer.text();
      // So there is a line, also if the phone has not noticed yet that it is back. Lists that wait for one go on.
      onlineManager.setOnline(true);
      return new Response(words || null, { status: answer.status });
    });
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

/** A call written down, for a phone that sends it by itself later. */
export interface CallOnPaper {
  readonly url: string;
  readonly method: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
}
/** The same call as `ask`, but nothing goes out. null: nobody could send it now, or it has no words of its own. */
export async function onPaper<const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  how: { readonly key?: string } = {},
): Promise<CallOnPaper | null> {
  const ours = ourHeaders();
  if (ours === null) return null;
  const written: CallOnPaper[] = [];
  const writes: typeof fetch = async (address, init = {}) => {
    written.push({
      url: String(address),
      method: init.method ?? "GET",
      headers: { ...(init.headers as Record<string, string>), ...ours },
      body: typeof init.body === "string" ? init.body : "",
    });
    throw new Error("Only written down");
  };
  await call(spec, input, { baseUrl: SITE, fetch: writes, ...how }).catch(() => undefined);
  return written[0] ?? null;
}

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
    case "with_the_bank":
      return w.WITH_THE_BANK;
    case "invalid_request":
      return "Please check what you typed.";
    default:
      return "Something did not work. Please try again.";
  }
}

/** For a call that must happen once. The same key again gives the same answer. */
export const newKey = (): string => `app-${randomUUID()}`;

export { ApiError };
