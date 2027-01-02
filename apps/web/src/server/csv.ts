import "server-only";
import { ApiError } from "@eightblocks/contracts";
import { NextResponse } from "next/server";

type Cell = string | number | null;

/** A spreadsheet would run a text that begins like a formula. A name must never do that. */
const safe = (text: string): string => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
const cell = (value: Cell): string => {
  if (value === null) return "";
  if (typeof value === "number") return String(value);
  return /[",\n\r]/.test(value) ? `"${safe(value).replaceAll('"', '""')}"` : safe(value);
};

/** Cents as a spreadsheet wants them: 284.28 */
export const inDollars = (cents: number): number => cents / 100;

/** A table as text that opens in Excel, Numbers and Sheets, also with names like Tomás. */
export const csvText = (rows: readonly (readonly Cell[])[]): string =>
  `\uFEFF${rows.map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

/**
 * A file to keep. Called `text/csv`, Safari's engine inside another app shows it as a page of text, although the next line says that it
 * is a file. What opens it goes by the end of its name.
 *
 * A link to it has no `download`: then somebody whose sign-in has ended would keep our sign-in page under the name of the file.
 */
export function csvFile(name: string, rows: readonly (readonly Cell[])[]): Response {
  return new Response(csvText(rows), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${name.replace(/[^\w.-]+/g, "-")}.csv"`,
      "cache-control": "no-store",
    },
  });
}

/** For an address that gives a file: who has to sign in goes there, and what does not exist is a plain 404. */
export async function fileFor(request: Request, work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    if (error.code === "sign_in" || error.code === "passkey_needed") {
      const back = new URL(request.url).pathname.replace(/\/(csv|folder|everything)$/, "");
      const door = error.code === "sign_in" ? "/signin" : "/admin/signin";
      return new NextResponse(null, {
        status: 303,
        headers: { location: `${door}?next=${encodeURIComponent(back)}` },
      });
    }
    return new Response("Nothing is here.", { status: error.status || 502 });
  }
}
