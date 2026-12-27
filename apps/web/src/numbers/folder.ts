import "server-only";
import type { FolderTable } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import { csvText, inDollars } from "../server/csv";
import { type ZipEntry, zipOf } from "../server/zip";

// The tables of a shop as spreadsheets in one folder (Web 17.8 and 18.6).

const cell = (value: string | number | null, as: FolderTable["columns"][number]["as"]) => {
  if (value === null) return null;
  if (as === "money") return typeof value === "number" ? inDollars(value) : value;
  if (as === "cost") return w.costName(String(value));
  if (as === "place") return w.placeName(String(value));
  return value;
};

export function folderFile(o: {
  readonly name: string;
  readonly about: readonly string[];
  readonly tables: readonly FolderTable[];
  readonly on: string;
}): Response {
  const entries: ZipEntry[] = [
    { name: `${o.name}/read-me.txt`, text: `${o.about.join("\r\n")}\r\n` },
    ...o.tables.map((t) => ({
      name: `${o.name}/${t.file}.csv`,
      text: csvText([
        t.columns.map((c) => c.name),
        ...t.rows.map((r) => r.map((value, i) => cell(value, t.columns[i]?.as ?? "text"))),
      ]),
    })),
  ];
  const zip = zipOf(entries, new Date(`${o.on}T12:00:00Z`));
  return new Response(new Uint8Array(zip), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${o.name}.zip"`,
      "cache-control": "no-store",
    },
  });
}
