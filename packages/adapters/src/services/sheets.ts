import { inflateRawSync } from "node:zlib";
import type { Sheet, Sheets } from "@eightblocks/core";

// Opens what a shop system exports: CSV with commas, semicolons or tabs, and Excel. An Excel file is a zip with a few
// XML files in it. We read the first sheet that has something in it, and only text, numbers and dates.

const MOST_ROWS = 100_000;
const MOST_COLUMNS = 200;
/** Unpacked. A small file can pretend to be a huge one. */
const LARGEST_PART = 120 * 1024 * 1024;

const startsWith = (bytes: Uint8Array, text: string): boolean =>
  text.split("").every((c, i) => bytes[i] === c.charCodeAt(0));

const isPicture = (b: Uint8Array): boolean =>
  (b[0] === 0xff && b[1] === 0xd8) ||
  (b[0] === 0x89 && startsWith(b.slice(1), "PNG")) ||
  startsWith(b, "GIF8") ||
  (startsWith(b, "RIFF") && startsWith(b.slice(8), "WEBP")) ||
  startsWith(b.slice(4), "ftyp");

export function makeSheets(): Sheets {
  return {
    async read(bytes) {
      if (bytes.length === 0) return "empty";
      if (startsWith(bytes, "%PDF")) return "a_pdf";
      if (isPicture(bytes)) return "a_picture";
      let rows: string[][];
      try {
        rows = startsWith(bytes, "PK\u0003\u0004") ? readExcel(Buffer.from(bytes)) : readText(bytes);
      } catch {
        return "not_a_sheet";
      }
      return sheetFrom(rows);
    },
  };
}

/** The line with the names of the columns is the first one with at least two words. A title may stand above it. */
function sheetFrom(rows: readonly (readonly string[])[]): Sheet | "not_a_sheet" | "empty" {
  const filled = rows.filter((r) => r.some((c) => c.trim() !== ""));
  if (filled.length === 0) return "empty";
  const head = filled.findIndex((r) => r.filter((c) => c.trim() !== "").length >= 2);
  const names = filled[head];
  if (head < 0 || !names) return "not_a_sheet";
  // Two columns with one name would be one column.
  const seen = new Map<string, number>();
  const columns = names.slice(0, MOST_COLUMNS).map((c, i) => {
    const name = c.trim().slice(0, 120) || `Column ${i + 1}`;
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return n === 1 ? name : `${name} (${n})`;
  });
  return {
    columns,
    rows: filled.slice(head + 1, head + 1 + MOST_ROWS).map((r) => r.slice(0, columns.length)),
  };
}

function readText(bytes: Uint8Array): string[][] {
  const utf16 = (bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff);
  if (!utf16 && bytes.slice(0, 4000).includes(0)) throw new Error("Not a text");
  let text: string;
  try {
    const kind = utf16 ? (bytes[0] === 0xff ? "utf-16le" : "utf-16be") : "utf-8";
    text = new TextDecoder(kind, { fatal: !utf16 }).decode(bytes);
  } catch {
    // Excel on Windows.
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return readCsv(text.replace(/^\uFEFF/, ""));
}

/** Quotes, line breaks inside of quotes, and whichever separator stands most often in the first line. */
export function readCsv(text: string): string[][] {
  const first = text.slice(0, text.search(/\r|\n|$/));
  const separator =
    [",", ";", "\t"]
      .map((s) => ({ s, n: first.split(s).length }))
      .sort((a, b) => b.n - a.n)
      .at(0)?.s ?? ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === separator) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      if (rows.length > MOST_ROWS + 50) return rows;
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length > 0) rows.push([...row, cell]);
  return rows;
}

// ---- Excel --------------------------------------------------------------------------------------------

/** The files in a zip, by name. Only those we ask for are unpacked. */
function openZip(file: Buffer): (name: string) => string | null {
  const parts = new Map<string, { method: number; size: number; at: number }>();
  let end = file.length - 22;
  while (end >= 0 && file.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("Not a zip");
  let at = file.readUInt32LE(end + 16);
  for (let i = file.readUInt16LE(end + 10); i > 0; i--) {
    if (file.readUInt32LE(at) !== 0x02014b50) throw new Error("A broken zip");
    const nameLength = file.readUInt16LE(at + 28);
    parts.set(file.toString("utf8", at + 46, at + 46 + nameLength), {
      method: file.readUInt16LE(at + 10),
      size: file.readUInt32LE(at + 20),
      at: file.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  return (name) => {
    const part = parts.get(name);
    if (!part) return null;
    const from = part.at + 30 + file.readUInt16LE(part.at + 26) + file.readUInt16LE(part.at + 28);
    const packed = file.subarray(from, from + part.size);
    if (part.method === 0) return packed.toString("utf8");
    if (part.method !== 8) throw new Error("Packed in a way we do not know");
    return inflateRawSync(packed, { maxOutputLength: LARGEST_PART }).toString("utf8");
  };
}

const plain = (xml: string): string =>
  xml
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(Number.parseInt(n, 16)))
    .replace(/&amp;/g, "&");

/** All the pieces of text in a cell, one after the other. */
const textIn = (xml: string): string =>
  [...xml.replace(/<rPh\b.*?<\/rPh>/gs, "").matchAll(/<t\b[^>]*?(?:\/>|>(.*?)<\/t>)/gs)]
    .map((m) => plain(m[1] ?? ""))
    .join("");

const attribute = (tag: string, name: string): string | null =>
  new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

/** "BC12" is column 54. */
const columnOf = (ref: string): number =>
  [...ref.replace(/\d+$/, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Excel counts days since the last day of 1899. As a person would write it: 2027-04-12, or with the time. */
function dateFrom(days: number, starts1904: boolean): string {
  const at = new Date(Math.round((days + (starts1904 ? 1462 : 0) - 25_569) * 86_400) * 1000);
  const iso = at.toISOString();
  return days % 1 === 0 ? iso.slice(0, 10) : iso.slice(0, 16).replace("T", " ");
}

/** Which looks of a cell mean a date: the ones Excel brings along, and those with a day or a year in them. */
function dateStyles(styles: string): Set<number> {
  const own = new Map(
    [...styles.matchAll(/<numFmt\b[^>]*>/g)].map((m) => [
      Number(attribute(m[0], "numFmtId")),
      plain(attribute(m[0], "formatCode") ?? ""),
    ]),
  );
  const isDate = (id: number): boolean => {
    if ((id >= 14 && id <= 22) || (id >= 45 && id <= 47)) return true;
    const code = own.get(id)?.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
    return code !== undefined && /[dy]|m{1,4}[/-]/i.test(code);
  };
  const looks = /<cellXfs\b.*?<\/cellXfs>/s.exec(styles)?.[0] ?? "";
  return new Set(
    [...looks.matchAll(/<xf\b[^>]*>/g)].flatMap((m, i) =>
      isDate(Number(attribute(m[0], "numFmtId"))) ? [i] : [],
    ),
  );
}

function readExcel(file: Buffer): string[][] {
  const open = openZip(file);
  const book = open("xl/workbook.xml");
  if (!book) throw new Error("Not an Excel file");
  const starts1904 = /date1904="(1|true)"/.test(book);
  const targets = new Map(
    [...(open("xl/_rels/workbook.xml.rels") ?? "").matchAll(/<Relationship\b[^>]*>/g)].map((m) => [
      attribute(m[0], "Id"),
      (attribute(m[0], "Target") ?? "").replace(/^\//, "").replace(/^(?!xl\/)/, "xl/"),
    ]),
  );
  const shared = [...(open("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*?(?:\/>|>(.*?)<\/si>)/gs)].map(
    (m) => textIn(m[1] ?? ""),
  );
  const dates = dateStyles(open("xl/styles.xml") ?? "");
  for (const sheet of book.matchAll(/<sheet\b[^>]*>/g)) {
    const xml = open(targets.get(attribute(sheet[0], "r:id")) ?? "");
    if (!xml) continue;
    const rows: string[][] = [];
    for (const line of xml.matchAll(/<row\b[^>]*?(?:\/>|>(.*?)<\/row>)/gs)) {
      const row: string[] = [];
      for (const c of (line[1] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
        const about = c[1] ?? "";
        const inside = c[2] ?? "";
        const ref = attribute(about, "r");
        const column = ref ? columnOf(ref) : row.length;
        if (column >= MOST_COLUMNS) continue;
        while (row.length < column) row.push("");
        const value = plain(/<v\b[^>]*>(.*?)<\/v>/s.exec(inside)?.[1] ?? "");
        const kind = attribute(about, "t");
        row[column] =
          kind === "s"
            ? (shared[Number(value)] ?? "")
            : kind === "inlineStr"
              ? textIn(inside)
              : value !== "" &&
                  (kind === null || kind === "n") &&
                  dates.has(Number(attribute(about, "s") ?? -1))
                ? dateFrom(Number(value), starts1904)
                : value;
      }
      rows.push(row);
      if (rows.length > MOST_ROWS + 50) break;
    }
    if (rows.some((r) => r.some((c) => c.trim() !== ""))) return rows;
  }
  return [];
}
