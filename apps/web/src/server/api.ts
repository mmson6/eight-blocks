import "server-only";
import { type AnswerOf, ApiError, call, type EndpointSpec, type InputOf } from "@eightblocks/contracts";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { DOWN } from "../down";
import { paths } from "../paths";
import { VISITOR, visitorAddress } from "../visitor-address";

export const API = process.env.API_URL ?? "http://127.0.0.1:4000";

/**
 * The API does not answer at all, or says that it cannot now. Next sends only this word to the page that catches it
 * (app/error.tsx), and never the message.
 */
class Down extends Error {
  readonly digest = DOWN;
}
const isDown = (error: unknown): boolean =>
  error instanceof ApiError ? [0, 502, 503, 504].includes(error.status) : error instanceof TypeError;
/** Nobody waits longer for a page. The API gives up on its own questions before (`LONGEST_MS` in packages/adapters). */
const PATIENCE_MS = 20_000;

/** Asks the API for this visitor: with their cookies, and saying where they are. */
export async function ask<const E extends EndpointSpec>(spec: E, input: InputOf<E>): Promise<AnswerOf<E>> {
  try {
    return await askNow(spec, input);
  } catch (error) {
    throw downOr(spec, error);
  }
}
const downOr = (spec: EndpointSpec, error: unknown): unknown =>
  isDown(error) ? new Down(`The API does not answer: ${spec.id}`, { cause: error }) : error;

async function askNow<const E extends EndpointSpec>(spec: E, input: InputOf<E>): Promise<AnswerOf<E>> {
  const [jar, from] = await Promise.all([cookies(), headers()]);
  const cookie = jar.toString();
  return call(spec, input, {
    baseUrl: API,
    init: { cache: "no-store", signal: AbortSignal.timeout(PATIENCE_MS) },
    headers: forVisitor(from, cookie),
  });
}

/** What the website says about a visitor with everything that it asks. Without it all of them are one visitor to the API, and share one limit. */
export const forVisitor = (from: Headers, cookie: string): Record<string, string> => ({
  // The key says that this is the website, so the API believes it whose call this is.
  ...(process.env.WEB_KEY ? { "x-web-key": process.env.WEB_KEY } : {}),
  ...(cookie ? { cookie } : {}),
  "x-request-id": from.get("x-request-id") ?? "",
  "user-agent": from.get("user-agent") ?? "",
  [VISITOR]: visitorAddress(from),
  "x-forwarded-proto": from.get("x-forwarded-proto") ?? "http",
  "x-forwarded-host": from.get("x-forwarded-host") ?? from.get("host") ?? "",
});

/** For what a page can do without while a partner of ours is silent, like the cards at Stripe. Then it is null. */
export async function askOrNot<const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
): Promise<AnswerOf<E> | null> {
  try {
    return await askNow(spec, input);
  } catch (error) {
    if (error instanceof ApiError && error.code === "helper_silent") return null;
    throw downOr(spec, error);
  }
}

/** The same for a page: what does not exist is the 404 page, who has to sign in goes there and comes back. */
export async function askForPage<const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  here: string,
): Promise<AnswerOf<E>> {
  try {
    return await ask(spec, input);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === "not_found" || error.code === "not_yours" || error.code === "invalid_request")
        notFound();
      if (error.code === "sign_in") redirect(paths.signIn(here));
      // One of us, at a shop that we type in.
      if (error.code === "passkey_needed") redirect(paths.admin("signin", { next: here }));
    }
    throw error;
  }
}
