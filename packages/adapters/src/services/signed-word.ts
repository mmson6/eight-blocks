import { createPrivateKey, type KeyObject, sign } from "node:crypto";

const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");

/** The text of a key file. A setting holds one line, so its lines are written with \n. */
export function readKey(text: string, name: string): KeyObject {
  try {
    return createPrivateKey(text.replaceAll("\\n", "\n"));
  } catch (cause) {
    throw new Error(`${name} is not a key. Take the whole text of the file`, { cause });
  }
}

/**
 * Apple and Google give no password. We sign a short letter with our key, and it is good for a while (a JSON web token, RFC 7519).
 * An elliptic key signs with ES256, as Apple wants it, and an RSA key with RS256, as Google does.
 */
export function signedWord(key: KeyObject, head: object, claims: object): string {
  const isElliptic = key.asymmetricKeyType === "ec";
  const text = `${part({ ...head, alg: isElliptic ? "ES256" : "RS256" })}.${part(claims)}`;
  const signature = sign("sha256", Buffer.from(text), {
    key,
    ...(isElliptic ? { dsaEncoding: "ieee-p1363" as const } : {}),
  });
  return `${text}.${signature.toString("base64url")}`;
}
