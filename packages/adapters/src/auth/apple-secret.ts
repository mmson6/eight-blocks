import { createPrivateKey, type KeyObject, sign } from "node:crypto";

export interface AppleKey {
  /** The "Services ID", like market.eightblocks.web. */
  readonly clientId: string;
  /** Our app, like market.eightblocks.app. Somebody who signs in there brings a letter of Apple to it, and not to the website. */
  readonly appId?: string | null;
  readonly teamId: string;
  readonly keyId: string;
  /** What stands in the file AuthKey_….p8. */
  readonly privateKey: string;
}

export const APPLE = "https://appleid.apple.com";
/** Apple takes one that is good for half a year at most. */
const DAYS = 30;
const DAY = 86_400_000;

const part = (value: object): string => Buffer.from(JSON.stringify(value)).toString("base64url");

/**
 * Apple gives no password. We sign a short letter with our key each time, and it is good for a month, so nobody has to remember to
 * make a new one twice a year (https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret).
 */
export function appleSecrets(
  { clientId, teamId, keyId, privateKey }: AppleKey,
  now: () => Date,
): () => string {
  let key: KeyObject;
  try {
    // A setting holds one line, so the lines of the file are written with \n.
    key = createPrivateKey(privateKey.replaceAll("\\n", "\n"));
  } catch (cause) {
    throw new Error("APPLE_PRIVATE_KEY is not a key. Take the whole text of the .p8 file", { cause });
  }
  let made = { secret: "", at: 0 };
  return () => {
    const at = now().getTime();
    if (made.secret && Math.abs(at - made.at) < DAY) return made.secret;
    const seconds = Math.floor(at / 1000);
    const text = `${part({ alg: "ES256", kid: keyId })}.${part({
      iss: teamId,
      iat: seconds,
      exp: seconds + DAYS * 86_400,
      aud: APPLE,
      sub: clientId,
    })}`;
    const signature = sign("sha256", Buffer.from(text), { key, dsaEncoding: "ieee-p1363" });
    made = { secret: `${text}.${signature.toString("base64url")}`, at };
    return made.secret;
  };
}
