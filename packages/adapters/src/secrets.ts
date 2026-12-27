import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import type { Secrets } from "@eightblocks/core";

/** `key` signs links. It is the same secret that signs the cookies, used under another name. */
export function makeSecrets(key: string): Secrets {
  const mac = (text: string) => createHmac("sha256", `links:${key}`).update(text).digest();
  const safe = createHash("sha256").update(`keys:${key}`).digest();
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
    // AES-256-GCM: twelve bytes that are never the same, then the seal, then the text.
    seal(text) {
      const once = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", safe, once);
      const closed = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
      return Buffer.concat([once, cipher.getAuthTag(), closed]).toString("base64url");
    },
    unseal(sealed) {
      const all = Buffer.from(sealed, "base64url");
      if (all.length < 28) return null;
      try {
        const open = createDecipheriv("aes-256-gcm", safe, all.subarray(0, 12), { authTagLength: 16 });
        open.setAuthTag(all.subarray(12, 28));
        return Buffer.concat([open.update(all.subarray(28)), open.final()]).toString("utf8");
      } catch {
        return null;
      }
    },
  };
}
