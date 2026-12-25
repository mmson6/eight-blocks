import "server-only";
import { type AnswerOf, ApiError, call, type EndpointSpec, type InputOf } from "@hereabouts/contracts";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";

const API = process.env.API_URL ?? "http://127.0.0.1:4000";

/** Asks the API for this visitor: with their cookies, and saying where they are. */
export async function ask<const E extends EndpointSpec>(spec: E, input: InputOf<E>): Promise<AnswerOf<E>> {
  const [jar, from] = await Promise.all([cookies(), headers()]);
  const cookie = jar.toString();
  return call(spec, input, {
    baseUrl: API,
    init: { cache: "no-store" },
    headers: {
      // The key says that this is the website, so the API believes it whose call this is.
      ...(process.env.WEB_KEY ? { "x-web-key": process.env.WEB_KEY } : {}),
      ...(cookie ? { cookie } : {}),
      "user-agent": from.get("user-agent") ?? "",
      "x-forwarded-for": from.get("x-forwarded-for") ?? "",
      "x-forwarded-proto": from.get("x-forwarded-proto") ?? "http",
      "x-forwarded-host": from.get("x-forwarded-host") ?? from.get("host") ?? "",
    },
  });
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
      if (error.code === "sign_in") redirect(`/signin?next=${encodeURIComponent(here)}`);
    }
    throw error;
  }
}
