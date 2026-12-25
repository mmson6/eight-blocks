"use client";

import { ApiError } from "@hereabouts/contracts";

/** Better Auth answers under /v1/auth. We need few of its calls, so no client library comes with them. */
export async function auth<T = unknown>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/v1/auth${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? {} : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError("no_answer", 0);
  }
  const text = await response.text();
  const json = text ? (JSON.parse(text) as { code?: string; message?: string }) : {};
  if (!response.ok) {
    throw new ApiError(response.status === 429 ? "too_often" : (json.code ?? "internal"), response.status);
  }
  return json as T;
}

export async function signOut(to: string): Promise<void> {
  await auth("/sign-out", {}).catch(() => undefined);
  // A fresh load, so nothing of the last person stays in this window.
  window.location.assign(to);
}
