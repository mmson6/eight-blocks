import { readKey, signedWord } from "../services/signed-word";

export interface AppleKey {
  /** The "Services ID", like market.eightblocks.web. */
  readonly clientId: string;
  /** Our apps, like market.eightblocks.app. Somebody who signs in there brings a letter of Apple to it, and not to the website. */
  readonly appIds?: readonly string[];
  readonly teamId: string;
  readonly keyId: string;
  /** What stands in the file AuthKey_….p8. */
  readonly privateKey: string;
}

export const APPLE = "https://appleid.apple.com";
/** Apple takes one that is good for half a year at most. */
const DAYS = 30;
const DAY = 86_400_000;

/**
 * Apple gives no password. We sign a short letter with our key each time, and it is good for a month, so nobody has to remember to
 * make a new one twice a year (https://developer.apple.com/documentation/accountorganizationaldatasharing/creating-a-client-secret).
 */
export function appleSecrets(
  { clientId, teamId, keyId, privateKey }: AppleKey,
  now: () => Date,
): () => string {
  const key = readKey(privateKey, "APPLE_PRIVATE_KEY");
  let made = { secret: "", at: 0 };
  return () => {
    const at = now().getTime();
    if (made.secret && Math.abs(at - made.at) < DAY) return made.secret;
    const seconds = Math.floor(at / 1000);
    const claims = { iss: teamId, iat: seconds, exp: seconds + DAYS * 86_400, aud: APPLE, sub: clientId };
    made = { secret: signedWord(key, { kid: keyId }, claims), at };
    return made.secret;
  };
}
