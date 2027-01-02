import type { KeyObject } from "node:crypto";
import { HelperSilent } from "@eightblocks/core";
import { signedWord } from "./signed-word";

const MINUTE = 60_000;
/** Apple wants a new one every hour, and not more often than every 20 minutes. Google's is good for an hour, too. */
export const WORD_MINUTES = 40;
const PATIENCE_MS = 10_000;

export interface Kept<T> {
  get(): Promise<T>;
  forget(): void;
}
/** Makes something again when it is older than so many minutes. */
export function keptFor<T>(minutes: number, now: () => Date, make: () => Promise<T> | T): Kept<T> {
  let made: { readonly value: Promise<T>; readonly at: number } | null = null;
  return {
    get() {
      const at = now().getTime();
      if (!made || Math.abs(at - made.at) > minutes * MINUTE) {
        const value = Promise.resolve(make());
        made = { value, at };
        // A try that failed is not kept.
        value.catch(() => {
          made = null;
        });
      }
      return made.value;
    },
    forget() {
      made = null;
    },
  };
}

const TOKENS = "https://oauth2.googleapis.com/token";
/** Google lets our server in with a letter that it has signed itself, and gives it a word for the next hour. `scope`: which door it opens. */
export function googleWord({
  email,
  key,
  scope,
  helper,
  now,
}: {
  readonly email: string;
  readonly key: KeyObject;
  readonly scope: string;
  readonly helper: string;
  readonly now: () => Date;
}): Kept<string> {
  return keptFor(WORD_MINUTES, now, async () => {
    const seconds = Math.floor(now().getTime() / 1000);
    const assertion = signedWord(
      key,
      { typ: "JWT" },
      { iss: email, scope, aud: TOKENS, iat: seconds, exp: seconds + 3600 },
    );
    const answer = await fetch(TOKENS, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
      signal: AbortSignal.timeout(PATIENCE_MS),
    }).catch((error: unknown) => {
      throw new HelperSilent(helper, { cause: error });
    });
    if (answer.status >= 500 || answer.status === 429) throw new HelperSilent(helper);
    const said = ((await answer.json().catch(() => ({}))) ?? {}) as { readonly access_token?: string };
    if (!answer.ok || !said.access_token) throw new Error(`Google does not let us in: ${answer.status}`);
    return said.access_token;
  });
}
