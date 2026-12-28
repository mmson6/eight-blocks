import { createHash } from "node:crypto";
import { HelperSilent, type NoticeSender, type PhoneNotice } from "@eightblocks/core";
import { readKey, signedWord } from "./signed-word";

// Our notices go to Apple and to Google directly. Nobody in between knows who gets which one (docs/decisions/0033).

export interface ApplePush {
  readonly teamId: string;
  readonly keyId: string;
  /** What stands in the file AuthKey_….p8. The same key as for "Sign in with Apple", with push switched on. */
  readonly privateKey: string;
  /** Our app, like market.eightblocks.app. */
  readonly appId: string;
  /** Versions that a developer has put on a phone with a cable live in another house of Apple. */
  readonly isSandbox: boolean;
}
/** What stands in the file of the service account. */
export interface GooglePush {
  readonly projectId: string;
  readonly email: string;
  readonly privateKey: string;
}
export interface PushSettings {
  readonly apple: ApplePush | null;
  readonly google: GooglePush | null;
}

const PATIENCE_MS = 10_000;
/** Apple wants a new one every hour, and not more often than every 20 minutes (Google's is good for an hour, too). */
const WORD_MINUTES = 40;
const MINUTE = 60_000;

/** Makes something again when it is older than so many minutes. */
function keptFor<T>(minutes: number, now: () => Date, make: () => Promise<T> | T) {
  let made: { readonly value: Promise<T>; readonly at: number } | null = null;
  return {
    get(): Promise<T> {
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
    forget(): void {
      made = null;
    },
  };
}

async function ask(helper: string, url: string, init: RequestInit): Promise<Response> {
  const answer = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(PATIENCE_MS),
    ...init,
  }).catch((error: unknown) => {
    throw new HelperSilent(helper, { cause: error });
  });
  if (answer.status >= 500 || answer.status === 429) throw new HelperSilent(helper);
  return answer;
}
const jsonOf = async <T>(answer: Response): Promise<Partial<T>> =>
  ((await answer.json().catch(() => ({}))) ?? {}) as Partial<T>;

/** What our own code in the app reads when somebody taps. */
const ours = (n: PhoneNotice) => ({ opens: n.opens, kind: n.kind });

/** The same key is the same place on the screen. Apple takes 64 letters at most, and this is as many. */
const place = (key: string): string => createHash("sha256").update(key).digest("hex");

/**
 * Apple's own service (https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns). It speaks
 * HTTP/2 only, and so does `fetch`.
 */
export function makeAppleSender(settings: ApplePush, now: () => Date) {
  const { teamId, keyId, privateKey, appId, isSandbox } = settings;
  const key = readKey(privateKey, "APPLE_PRIVATE_KEY");
  const word = keptFor(WORD_MINUTES, now, () =>
    signedWord(key, { kid: keyId }, { iss: teamId, iat: Math.floor(now().getTime() / 1000) }),
  );
  const house = isSandbox ? "https://api.sandbox.push.apple.com" : "https://api.push.apple.com";
  return async (token: string, n: PhoneNotice, id: string): ReturnType<NoticeSender["send"]> => {
    const answer = await ask("Apple push", `${house}/3/device/${encodeURIComponent(token)}`, {
      headers: {
        authorization: `bearer ${await word.get()}`,
        "apns-topic": appId,
        "apns-push-type": "alert",
        "apns-priority": "10",
        "apns-expiration": String(Math.floor(n.until.getTime() / 1000)),
        "apns-collapse-id": place(id),
      },
      body: JSON.stringify({
        aps: {
          alert: { title: n.title, body: n.body },
          category: n.kind,
          "thread-id": n.pile,
          sound: "default",
          "interruption-level": n.urgent ? "time-sensitive" : "active",
        },
        // `content.data` in the app.
        body: ours(n),
      }),
    });
    if (answer.ok) return { id: answer.headers.get("apns-id") };
    const { reason } = await jsonOf<{ reason: string }>(answer);
    // The app was removed, or this address belongs to a version from the other house.
    if (answer.status === 410 || reason === "BadDeviceToken" || reason === "DeviceTokenNotForTopic")
      return "gone";
    if (reason === "ExpiredProviderToken") {
      word.forget();
      throw new HelperSilent("Apple push");
    }
    throw new Error(`Apple refused a notice: ${answer.status} ${reason ?? ""}`.trim());
  };
}

/** Google's own service (https://firebase.google.com/docs/reference/fcm/rest/v1/projects.messages/send). */
export function makeGoogleSender({ projectId, email, privateKey }: GooglePush, now: () => Date) {
  const key = readKey(privateKey, "The private_key in FIREBASE_KEY");
  const TOKENS = "https://oauth2.googleapis.com/token";
  const word = keptFor(WORD_MINUTES, now, async () => {
    const seconds = Math.floor(now().getTime() / 1000);
    const assertion = signedWord(
      key,
      { typ: "JWT" },
      {
        iss: email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: TOKENS,
        iat: seconds,
        exp: seconds + 3600,
      },
    );
    const answer = await ask("Google push", TOKENS, {
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
    });
    const { access_token } = await jsonOf<{ access_token: string }>(answer);
    if (!answer.ok || !access_token) throw new Error(`Google does not let us in: ${answer.status}`);
    return access_token;
  });
  return async (token: string, n: PhoneNotice, id: string): ReturnType<NoticeSender["send"]> => {
    const seconds = Math.max(0, Math.round((n.until.getTime() - now().getTime()) / 1000));
    const answer = await ask(
      "Google push",
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`,
      {
        headers: { authorization: `Bearer ${await word.get()}`, "content-type": "application/json" },
        body: JSON.stringify({
          message: {
            token,
            // Only data: then our app draws it itself, with its buttons. Every value has to be text.
            data: {
              title: n.title,
              message: n.body,
              body: JSON.stringify(ours(n)),
              categoryId: n.kind,
              channelId: n.urgent ? "safety" : n.topic,
              threadIdentifier: n.pile,
              tag: place(id),
            },
            android: { priority: "HIGH", ttl: `${seconds}s` },
          },
        }),
      },
    );
    const said = await jsonOf<{
      name: string;
      error: { status?: string; details?: { errorCode?: string }[] };
    }>(answer);
    if (answer.ok) return { id: said.name ?? null };
    const why = said.error?.details?.find((d) => d.errorCode)?.errorCode ?? said.error?.status;
    if (why === "UNREGISTERED" || why === "SENDER_ID_MISMATCH" || answer.status === 404) return "gone";
    if (answer.status === 401) {
      word.forget();
      throw new HelperSilent("Google push");
    }
    throw new Error(`Google refused a notice: ${answer.status} ${why ?? ""}`.trim());
  };
}

export function makeNoticeSender(
  { apple, google }: PushSettings,
  now: () => Date = () => new Date(),
): NoticeSender {
  const toApple = apple && makeAppleSender(apple, now);
  const toGoogle = google && makeGoogleSender(google, now);
  return {
    ready: { ios: toApple !== null, android: toGoogle !== null },
    send({ platform, token }, notice, key) {
      const send = platform === "ios" ? toApple : toGoogle;
      if (!send) throw new Error(`No push service is connected for ${platform}`);
      return send(token, notice, key);
    },
  };
}
