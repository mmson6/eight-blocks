import { ApiError } from "@eightblocks/contracts";

/**
 * A CSV, an Excel file or a PDF to an address of our API. The file itself is the body. The first two go under one name,
 * because every computer calls them something else.
 */
export async function sendFile<T>(
  to: string,
  file: File,
  type: "application/x-sheet" | "application/pdf" = "application/x-sheet",
): Promise<T> {
  const answer = await fetch(to, {
    method: "POST",
    headers: { "content-type": type },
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
