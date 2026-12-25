import { createHash, randomBytes, randomInt } from "node:crypto";
import type { Secrets } from "@hereabouts/core";

export const systemSecrets: Secrets = {
  token: () => randomBytes(32).toString("base64url"),
  code: (digits) => String(randomInt(0, 10 ** digits)).padStart(digits, "0"),
  fingerprint: (text) => createHash("sha256").update(text).digest("hex"),
};
