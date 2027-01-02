import { createHash, type KeyObject, sign, X509Certificate } from "node:crypto";

// A signature that lies beside what it signs (CMS, RFC 5652). Apple wants it for cards in the wallet, and Node has no word for it. It is a tree of
// small boxes: a letter for the kind of the box, how long it is, and what is in it (DER). openssl reads ours in the test.

const box = (kind: number, ...parts: readonly Uint8Array[]): Buffer => {
  const inside = Buffer.concat(parts);
  const n = inside.length;
  if (n < 0x80) return Buffer.concat([Buffer.from([kind, n]), inside]);
  const size: number[] = [];
  for (let left = n; left > 0; left = Math.floor(left / 256)) size.unshift(left % 256);
  return Buffer.concat([Buffer.from([kind, 0x80 | size.length, ...size]), inside]);
};
const row = (...parts: readonly Uint8Array[]) => box(0x30, ...parts);
/** The order of things in a set has no meaning. So that everybody signs the same bytes, they stand sorted. */
const set = (...parts: readonly Buffer[]) => box(0x31, ...parts.toSorted(Buffer.compare));
const small = (n: number) => box(0x02, Buffer.from([n]));
const bytes = (value: Uint8Array) => box(0x04, value);
const NOTHING = box(0x05);
/** The number of a thing in the big list of all things, like 1.2.840.113549. */
const name = (numbers: string): Buffer => {
  const [first = 0, second = 0, ...rest] = numbers.split(".").map(Number);
  const out = [first * 40 + second];
  for (const n of rest) {
    const digits = [n % 128];
    for (let left = Math.floor(n / 128); left > 0; left = Math.floor(left / 128))
      digits.unshift(0x80 | (left % 128));
    out.push(...digits);
  }
  return box(0x06, Buffer.from(out));
};
const DATA = name("1.2.840.113549.1.7.1");
const SIGNED = name("1.2.840.113549.1.7.2");
const WHAT_IT_IS = name("1.2.840.113549.1.9.3");
const ITS_PRINT = name("1.2.840.113549.1.9.4");
const SIGNED_AT = name("1.2.840.113549.1.9.5");
const SHA_256 = row(name("2.16.840.1.101.3.4.2.1"), NOTHING);
const RSA = row(name("1.2.840.113549.1.1.1"), NOTHING);

/** Reads one box: its kind, where its inside begins, and where the next one stands. */
function open(
  from: Buffer,
  at: number,
): { readonly kind: number; readonly inside: number; readonly end: number } {
  const kind = from[at] ?? 0;
  const first = from[at + 1] ?? 0;
  if (first < 0x80) return { kind, inside: at + 2, end: at + 2 + first };
  const count = first & 0x7f;
  const size = from.readUIntBE(at + 2, count);
  return { kind, inside: at + 2 + count, end: at + 2 + count + size };
}
/** Who made this certificate, and which number it has there. Exactly as it is written in it. */
function whoAndNumber(certificate: X509Certificate): Buffer {
  const { raw } = certificate;
  const body = open(raw, open(raw, 0).inside);
  let at = body.inside;
  // A version may stand before the number.
  if (open(raw, at).kind === 0xa0) at = open(raw, at).end;
  const number = open(raw, at);
  const how = open(raw, number.end);
  const who = open(raw, how.end);
  return row(raw.subarray(how.end, who.end), raw.subarray(at, number.end));
}

const twoDigits = (n: number) => String(n).padStart(2, "0");
const moment = (at: Date): Buffer =>
  box(
    0x17,
    Buffer.from(
      `${[
        at.getUTCFullYear() % 100,
        at.getUTCMonth() + 1,
        at.getUTCDate(),
        at.getUTCHours(),
        at.getUTCMinutes(),
        at.getUTCSeconds(),
      ]
        .map(twoDigits)
        .join("")}Z`,
    ),
  );

/** `chain`: ours first, and behind it the one that vouches for ours. */
export function signatureBeside(
  what: Uint8Array,
  {
    chain,
    key,
    at,
  }: { readonly chain: readonly X509Certificate[]; readonly key: KeyObject; readonly at: Date },
): Buffer {
  const [ours] = chain;
  if (!ours) throw new Error("Nothing to sign with");
  const said = [
    row(WHAT_IT_IS, set(DATA)),
    row(SIGNED_AT, set(moment(at))),
    row(ITS_PRINT, set(bytes(createHash("sha256").update(what).digest()))),
  ];
  const signature = sign("sha256", set(...said), key);
  // What was signed as a set stands inside with another letter in front.
  const saidInside = set(...said);
  saidInside[0] = 0xa0;
  const signer = row(small(1), whoAndNumber(ours), SHA_256, saidInside, RSA, bytes(signature));
  const certificates = box(0xa0, ...chain.map((c) => c.raw));
  return row(SIGNED, box(0xa0, row(small(1), set(SHA_256), row(DATA), certificates, set(signer))));
}

/** One or more certificates in one text, as they stand in a .pem file. */
export const readCertificates = (text: string, setting: string): X509Certificate[] => {
  const found = text
    .replaceAll("\\n", "\n")
    .match(/-----BEGIN CERTIFICATE-----[^-]+-----END CERTIFICATE-----/g);
  if (!found) throw new Error(`${setting} holds no certificate. Take the whole text of the .pem files`);
  return found.map((one) => new X509Certificate(one));
};
