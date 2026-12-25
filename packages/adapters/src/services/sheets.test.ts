import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { makeSheets, readCsv } from "./sheets";
import { isInside } from "./their-store";

const bytes = (text: string) => new TextEncoder().encode(text);
const { read } = makeSheets();

describe("a file with commas", () => {
  it("knows quotes, line breaks inside of them, and other separators", () => {
    expect(readCsv('a,b\r\n"1, 2","He said ""no""\nand left"\r\n')).toEqual([
      ["a", "b"],
      ["1, 2", 'He said "no"\nand left'],
    ]);
    expect(readCsv("a;b;c\n1;2,5;3")).toEqual([
      ["a", "b", "c"],
      ["1", "2,5", "3"],
    ]);
    expect(readCsv("a\tb\n1\t2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });
  it("finds the line with the names under a title, and tells two equal names apart", async () => {
    expect(await read(bytes("\uFEFFMy coffees\n\nName,Price,Price\nGuji,22,23\n"))).toEqual({
      columns: ["Name", "Price", "Price (2)"],
      rows: [["Guji", "22", "23"]],
    });
  });
  it("reads what Excel on Windows writes", async () => {
    const old = new Uint8Array([...bytes("Name,Price\nCaf"), 0xe9, ...bytes(",22\n")]);
    expect(await read(old)).toMatchObject({ rows: [["Café", "22"]] });
  });
  it.each([
    ["%PDF-1.7", "a_pdf"],
    ["", "empty"],
    ["\n\n", "empty"],
    ["only one word\nand another", "not_a_sheet"],
  ])("says what %j is", async (text, answer) => expect(await read(bytes(text))).toBe(answer));
  it("says that a photo is no sheet", async () => {
    expect(await read(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]))).toBe("a_picture");
    expect(await read(new Uint8Array([1, 0, 2, 0, 3, 0]))).toBe("not_a_sheet");
  });
});

it("reads an Excel file: texts, numbers and days", async () => {
  const file = readFileSync(path.resolve(import.meta.dirname, "fixtures/square.xlsx"));
  expect(await read(new Uint8Array(file))).toEqual({
    columns: ["Item Name", "Variation Name", "Price", "Description", "Last sold"],
    rows: [
      ["Guji Hambela", "12oz", "22", "Jasmine & peach <natural>", "2027-04-12"],
      ["Guji Hambela", "2lb", "52.5", "", "2027-04-13 09:30"],
      ["House “Espresso”", "lg", "42.00", "Dark\nand sweet"],
    ],
  });
  // Half a file is no file.
  expect(await read(new Uint8Array(file.subarray(0, 900)))).toBe("not_a_sheet");
});

describe("an address that an owner typed", () => {
  it.each([
    "127.0.0.1",
    "10.1.2.3",
    "172.20.0.5",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "fd00::1",
    "fe80::1",
    "::ffff:10.0.0.1",
    "2002:0a00:0001::1",
  ])("never opens %s", (address) => expect(isInside(address)).toBe(true));
  it.each(["23.227.38.65", "172.32.0.1", "2620:0:ccc::2", "2a06:98c1:3121::3"])("may open %s", (address) =>
    expect(isInside(address)).toBe(false),
  );
});
