import { crc32, inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { folderFile } from "../numbers/folder";
import { csvText } from "./csv";
import { zipOf } from "./zip";

/** Reads a ZIP the way a computer does: from the list at its end. */
function unzip(zip: Buffer): Record<string, string> {
  const end = zip.lastIndexOf(Buffer.from("PK\u0005\u0006", "latin1"));
  const files: Record<string, string> = {};
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    expect(zip.toString("latin1", at, at + 4)).toBe("PK\u0001\u0002");
    const [sum, packed, size] = [16, 20, 24].map((o) => zip.readUInt32LE(at + o)) as [number, number, number];
    const nameLength = zip.readUInt16LE(at + 28);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString("utf8", at + 46, at + 46 + nameLength);
    const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const text = inflateRawSync(zip.subarray(from, from + packed));
    expect(text.length).toBe(size);
    expect(crc32(text)).toBe(sum);
    files[name] = text.toString("utf8");
    at += 46 + nameLength;
  }
  return files;
}

describe("files that people download", () => {
  it("a ZIP holds every file, also with letters outside English", () => {
    const files = { "a/one.csv": "x,y\r\n".repeat(500), "a/café.txt": "Tomás" };
    const zip = zipOf(
      Object.entries(files).map(([name, text]) => ({ name, text })),
      new Date("2027-04-15T12:00:00Z"),
    );
    expect(unzip(zip)).toEqual(files);
    expect(zip.length).toBeLessThan(800);
  });
  it("a spreadsheet never runs what somebody typed", () => {
    expect(csvText([['=HYPERLINK("x")', "a,b", -5, null]])).toBe('\uFEFF"\'=HYPERLINK(""x"")","a,b",-5,\r\n');
  });
  it("the folder writes cents as dollars, and kinds of costs in words", async () => {
    const answer = folderFile({
      name: "blue-door-2026",
      on: "2026-12-31",
      about: ["Blue Door"],
      tables: [
        {
          file: "costs",
          columns: [
            { name: "For", as: "cost" },
            { name: "Amount", as: "money" },
          ],
          rows: [["bags_labels", 61_250]],
        },
      ],
    });
    expect(answer.headers.get("content-disposition")).toContain("blue-door-2026.zip");
    const files = unzip(Buffer.from(await answer.arrayBuffer()));
    expect(files["blue-door-2026/costs.csv"]).toBe("\uFEFFFor,Amount\r\nBags and labels,612.5\r\n");
    expect(files["blue-door-2026/read-me.txt"]).toBe("Blue Door\r\n");
  });
});
