import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { Secrets } from "@hereabouts/core";

/** `key` signs links. It is the same secret that signs the cookies, used under another name. */
export function makeSecrets(key: string): Secrets {
  const mac = (text: string) => createHmac("sha256", `links:${key}`).update(text).digest();
  return {
    token: () => randomBytes(32).toString("base64url"),
    code: (digits) => String(randomInt(0, 10 ** digits)).padStart(digits, "0"),
    fingerprint: (text) => createHash("sha256").update(text).digest("hex"),
    sign: (text) => `${Buffer.from(text).toString("base64url")}.${mac(text).toString("base64url")}`,
    readSigned(signed) {
      const [body = "", seal = ""] = signed.split(".");
      const text = Buffer.from(body, "base64url").toString();
      const [given, right] = [Buffer.from(seal, "base64url"), mac(text)];
      return given.length === right.length && timingSafeEqual(given, right) ? text : null;
    },
  };
}
