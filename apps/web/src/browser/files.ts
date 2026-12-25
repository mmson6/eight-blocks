import { ApiError } from "@hereabouts/contracts";

/** A CSV or Excel file to an address of our API. The file itself is the body, under one name for all of them. */
export async function sendFile<T>(to: string, file: File): Promise<T> {
  const answer = await fetch(to, {
    method: "POST",
    headers: { "content-type": "application/x-sheet" },
    body: file,
  }).catch(() => null);
  if (!answer) throw new ApiError("no_answer", 0, {});
  const said = (await answer.json().catch(() => ({}))) as T & {
    error?: { code?: string; details?: Record<string, unknown> };
  };
  if (!answer.ok) {
    throw new ApiError(said.error?.code ?? "went_wrong", answer.status, said.error?.details ?? {});
  }
  return said;
}
