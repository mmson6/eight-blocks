import "server-only";
import { type AnswerOf, ApiError, type EndpointSpec, getOurMenu, type InputOf } from "@eightblocks/contracts";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { paths } from "../paths";
import { ask } from "./api";

/**
 * Asks for one of our own pages. Whoever is not one of us finds nothing here. One of us without a passkey of today shows it
 * first and comes back.
 */
export async function askOurs<const E extends EndpointSpec>(
  spec: E,
  input: InputOf<E>,
  here: string,
): Promise<AnswerOf<E>> {
  try {
    return await ask(spec, input);
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === "passkey_needed") redirect(paths.admin("signin", { next: here }));
      if (error.code === "not_found" || error.code === "not_yours" || error.code === "invalid_request")
        notFound();
    }
    throw error;
  }
}

/** Who I am here, and what waits. Asked once for each request. */
export const ourMenu = cache(() => askOurs(getOurMenu, {}, paths.admin()));
