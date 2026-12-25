import "server-only";
import { crc32, deflateRawSync } from "node:zlib";

// A folder as one file (ZIP, as every computer opens it). Small enough to be made while somebody waits.

export interface ZipEntry {
  readonly name: string;
  readonly text: string;
}
/** Names are written in UTF-8. */
const UTF8 = 0x0800;
const DEFLATE = 8;

export function zipOf(entries: readonly ZipEntry[], at: Date): Buffer {
  const time = (at.getUTCHours() << 11) | (at.getUTCMinutes() << 5) | (at.getUTCSeconds() >> 1);
  const date = ((at.getUTCFullYear() - 1980) << 9) | ((at.getUTCMonth() + 1) << 5) | at.getUTCDate();
  const files: Buffer[] = [];
  const list: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const whole = Buffer.from(entry.text, "utf8");
    const packed = deflateRawSync(whole);
    const about = Buffer.alloc(22);
    about.writeUInt16LE(20, 0);
    about.writeUInt16LE(UTF8, 2);
    about.writeUInt16LE(DEFLATE, 4);
    about.writeUInt16LE(time, 6);
    about.writeUInt16LE(date, 8);
    about.writeUInt32LE(crc32(whole), 10);
    about.writeUInt32LE(packed.length, 14);
    about.writeUInt32LE(whole.length, 18);
    const sizes = Buffer.alloc(4);
    sizes.writeUInt16LE(name.length, 0);
    const local = Buffer.concat([Buffer.from("PK\u0003\u0004", "latin1"), about, sizes, name, packed]);
    const more = Buffer.alloc(10);
    const place = Buffer.alloc(4);
    place.writeUInt32LE(offset, 0);
    const madeBy = Buffer.alloc(2);
    madeBy.writeUInt16LE(20, 0);
    list.push(
      Buffer.concat([Buffer.from("PK\u0001\u0002", "latin1"), madeBy, about, sizes, more, place, name]),
    );
    files.push(local);
    offset += local.length;
  }
  const index = Buffer.concat(list);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(entries.length, 4);
  end.writeUInt16LE(entries.length, 6);
  end.writeUInt32LE(index.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...files, index, Buffer.from("PK\u0005\u0006", "latin1"), end]);
}
