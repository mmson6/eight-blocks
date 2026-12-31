import { type AnswerOf, askForShop, didTheyLetMeIn, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { auth } from "@eightblocks/phone/api/auth";
import { queries } from "@eightblocks/phone/api/query";
import { byOs, OS } from "@eightblocks/phone/look/os";
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import { useCallback, useEffect, useRef, useState } from "react";

// A tablet or a phone that belongs to the shop (12.1, 12.2, 1.7). Nobody types a password on it: it shows a code, and whoever leads the shop lets
// it in with their own phone.

export type Asked = AnswerOf<typeof askForShop>;

/** What this device is, and a long word that it has made up. Only with this word can it take the yes. */
export async function whatThisIs() {
  const type = await Device.getDeviceTypeAsync().catch(() => Device.DeviceType.TABLET);
  const kind = type === Device.DeviceType.PHONE ? ("phone" as const) : ("tablet" as const);
  // "iPad (9th generation)" is an iPad to everybody who looks for it in a list.
  const model =
    (Device.modelName ?? "").replace(/\s*\(.*\)$/, "").trim() ||
    (kind === "tablet" ? byOs("iPad", "Android tablet") : byOs("iPhone", "Android phone"));
  const secret = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { kind, platform: OS, model: model.slice(0, 80), secret };
}

/** After a yes: from here on it works as staff of the shop. */
export async function signInAsDevice(o: { readonly id: string; readonly secret: string }): Promise<void> {
  await auth("/sign-in/device", o);
  await queries.invalidateQueries();
  await queries.query({ queryKey: [whoAmI.id, {}], queryFn: () => ask(whoAmI, {}) });
}

export type KindOfDevice = Awaited<ReturnType<typeof whatThisIs>>["kind"];

const EVERY_MS = 3000;
/** Shows a code, a new one when it has ended, and calls `onIn` when somebody has said yes. */
export function usePairing(onIn: (kind: KindOfDevice) => void): {
  readonly asked: Asked | null;
  readonly isLost: boolean;
  readonly again: () => void;
} {
  const [asked, setAsked] = useState<Asked | null>(null);
  const [isLost, setIsLost] = useState(false);
  const secret = useRef("");
  const kind = useRef<KindOfDevice>("tablet");
  const begin = useCallback(async () => {
    setIsLost(false);
    try {
      const me = await whatThisIs();
      secret.current = me.secret;
      kind.current = me.kind;
      setAsked(await ask(askForShop, { body: me }));
    } catch {
      setAsked(null);
      setIsLost(true);
    }
  }, []);
  useEffect(() => void begin(), [begin]);
  useEffect(() => {
    if (!asked) return;
    let isOver = false;
    let isBusy = false;
    const look = async () => {
      if (isBusy) return;
      isBusy = true;
      try {
        const { state } = await ask(didTheyLetMeIn, {
          params: { id: asked.id },
          body: { secret: secret.current },
        });
        if (isOver) return;
        if (state === "added") {
          // Only then it is over: without an answer this time the next look tries it again.
          await signInAsDevice({ id: asked.id, secret: secret.current });
          isOver = true;
          onIn(kind.current);
        } else if (state === "ended") {
          isOver = true;
          void begin();
        }
      } catch {
        // No answer this time. The next look is in three seconds.
      } finally {
        isBusy = false;
      }
    };
    const timer = setInterval(() => void look(), EVERY_MS);
    return () => {
      isOver = true;
      clearInterval(timer);
    };
  }, [asked, begin, onIn]);
  return { asked, isLost, again: () => void begin() };
}
/** "K7M 42Q": in two parts somebody reads it out and types it. */
export const inTwo = (code: string): string => `${code.slice(0, 3)} ${code.slice(3)}`;
