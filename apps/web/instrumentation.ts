import { call, tellMistake } from "@eightblocks/contracts";
import { saidBy } from "@eightblocks/core/live";
import type { Instrumentation } from "next";
import { DOWN } from "./src/down";
import { VISITOR, visitorAddress } from "./src/visitor-address";

const API = process.env.API_URL ?? "http://127.0.0.1:4000";

/**
 * The server that makes the pages could not make one. The page says "we already know about it" (app/error.tsx), and this is how:
 * the API keeps it and tells us (docs/JOBS_AND_MESSAGES.md, part 4). Not when the API broke or is away. It has written that down
 * itself, or the monitor outside rings.
 */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  const { digest, name, status } = (error ?? {}) as { digest?: unknown; name?: unknown; status?: unknown };
  if (digest === DOWN || (name === "ApiError" && Number(status) >= 500)) return;
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(", ") : value);
  }
  try {
    await call(
      tellMistake,
      { body: { side: "website", place: context.routePath, said: saidBy(error) } },
      {
        baseUrl: API,
        headers: {
          ...(process.env.WEB_KEY ? { "x-web-key": process.env.WEB_KEY } : {}),
          [VISITOR]: visitorAddress(headers),
          // The same word as the calls of this page, so one search in the log finds all of it.
          "x-request-id": headers.get("x-request-id") ?? "",
        },
      },
    );
  } catch {
    // The API is away, or this visitor has told us ten already.
  }
};
