import { ApiError } from "@eightblocks/contracts";
import { ourFetch } from "./ask";
import { SITE } from "./site";

/** The library that signs people in answers under /v1/auth. We need few of its calls, so nothing of it lies in the app. */
export async function auth<T = unknown>(path: string, body?: unknown): Promise<T> {
  let answer: Response;
  try {
    answer = await ourFetch(`${SITE}/v1/auth${path}`, {
      ...(body === undefined
        ? {}
        : {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(body),
          }),
    });
  } catch {
    throw new ApiError("no_answer", 0);
  }
  const text = await answer.text();
  let said: { code?: string } = {};
  try {
    said = text ? (JSON.parse(text) as { code?: string }) : {};
  } catch {
    // A page of the host in front of us, and no answer of the library. The status says enough.
  }
  if (!answer.ok)
    throw new ApiError(answer.status === 429 ? "too_often" : (said.code ?? "internal"), answer.status);
  return said as T;
}
