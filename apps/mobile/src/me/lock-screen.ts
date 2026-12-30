import {
  getLockScreen,
  getPhoneTopics,
  type LiveCard,
  type Order,
  setLockScreen,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { know, renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { useMe } from "@eightblocks/phone/me/me";
import { feel } from "@eightblocks/phone/platform/feel";
import { useKept } from "@eightblocks/phone/platform/kept-value";
import { mayNotify, phoneAddress } from "@eightblocks/phone/platform/notices";
import { useEffect } from "react";
import { AppState } from "react-native";
import { isBetween } from "../orders/words";
import { outside } from "../platform/outside";

// The order on the lock screen (App C.1). Our server decides which order belongs there, and sends it to phones that let us. The app only
// puts right what a lost message has left behind, and it shows by itself what somebody has just asked for.

/** The address of this phone, if it shows our notices. The server then leaves this one out, and it does not ring twice. */
const thisPhone = async (): Promise<string | null> =>
  (await mayNotify().catch(() => "no")) === "yes" ? ((await phoneAddress())?.token ?? null) : null;

/** Asks what belongs there, and makes it so. */
export async function lookAtLockScreen(): Promise<readonly LiveCard[]> {
  const { cards } = await ask(getLockScreen, {});
  know(getLockScreen, {}, { cards });
  await outside.keepOnly(cards);
  return cards;
}

/** Stands once in the app. Each time somebody opens it, the lock screen is right again. */
export function useLockScreenIsRight(): void {
  useEffect(() => {
    const look = () => void lookAtLockScreen().catch(() => undefined);
    look();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") look();
    });
    return () => listener.remove();
  }, []);
}

/** "I am coming today" (App C.7), for a day between the first and the last one, and for whoever wants it on their lock screen (App 8.17). */
export function useComing(o: Order | undefined) {
  const number = o?.number ?? "";
  const isOpen = o !== undefined && isBetween(o) && !o.friend;
  const me = useMe();
  const topics = useAsk(getPhoneTopics, {}, { keep: true, fresh: 300, when: isOpen && Boolean(me) }).data
    ?.topics;
  const isOffered = isOpen && (topics?.find((t) => t.topic === "lock_screen")?.on ?? true);
  const { data } = useAsk(getLockScreen, {}, { when: isOpen, fresh: 10 });
  // Our server knows no card of a phone without our notices. The page still goes on as they have said.
  const [said, setSaid] = useKept<{ readonly number: string; readonly on: string } | null>(
    "coming_today",
    null,
  );
  const { busy, wrong, run } = usePress();
  const today = () =>
    void run(async () => {
      const { card } = await ask(setLockScreen, {
        params: { number },
        body: { today: true, phone: await thisPhone() },
      });
      if (card) await outside.show(card).catch(() => undefined);
      if (o) setSaid({ number, on: o.today });
      feel.done();
      await renew(getLockScreen);
    });
  const isComing =
    (said?.number === number && said.on === o?.today) ||
    (data?.cards.some((c) => c.number === number) ?? false);
  return { isComing, isOffered, busy, wrong, today };
}
