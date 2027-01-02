import { dropTeamPhone } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { auth } from "@eightblocks/phone/api/auth";
import { forgetAnswers, forgetSeen } from "@eightblocks/phone/api/query";
import { useMe } from "@eightblocks/phone/me/me";
import { type KeptKey, keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { forgetNotices } from "@eightblocks/phone/platform/notices";
import { forgetTyped } from "@eightblocks/phone/platform/typed";
import { forgetGoogle } from "@eightblocks/phone/platform/who";
import { useEffect } from "react";
import { beginAnew } from "../counter/anew";
import { closeEverything } from "../kit/beside";
import { clearOutside } from "../out/keep";
import { numbersLock } from "../settings/numbers-lock";
import { forgetLeaving, sendNow } from "../taps/leaves";
import { forgetTaps, sendWaiting } from "../taps/queue";
import { beat } from "./pulse";
import type { WasAt } from "./was-at";

// What a phone knows about a person and about a shop goes with the person. How stickers are printed and whether somebody weighs in pounds belongs
// to the device, and stays.

/** What came together while they were signed in. */
const SEEN: readonly KeptKey[] = ["seen_note", "green_count", "taps", "tablet", "shop"];
/** What waits for them: "Sign in again" knows their email. */
const WAITS: readonly KeptKey[] = ["lock_numbers", "was_in", "was_at"];
const forget = (keys: readonly KeptKey[]) => {
  for (const key of keys) keep(key, null);
};

/** Whose answers lie on this phone, by email. null: nobody's. */
let whose: string | null = null;

const elsewhere = () => {
  closeEverything();
  beginAnew();
  beat.reset();
  numbersLock.reset();
  forgetTaps();
  forgetLeaving();
  forgetTyped();
  return [forgetNotices(), forgetGoogle(), clearOutside()];
};
/** Somebody else is here now: nothing of the last one is left. */
export const goes = (): Promise<unknown> => {
  forget(SEEN);
  return Promise.allSettled([forgetSeen(), ...elsewhere()]);
};

/** They signed out here, or this tablet belongs to no shop anymore: nothing stays, and no name of a customer either. */
export async function forgetPerson(): Promise<void> {
  whose = null;
  forget([...SEEN, ...WAITS]);
  await Promise.allSettled([forgetAnswers(), ...elsewhere()]);
}

/** First no more notices for this account, then the server ends it here. Without a signal nothing happens, and it says so. */
export async function signOut(): Promise<void> {
  // What was tapped and said here still goes out. Afterwards nobody could send it anymore.
  await sendNow();
  await sendWaiting();
  await ask(dropTeamPhone, {}).catch(() => undefined);
  await auth("/sign-out", {});
  await forgetPerson();
}

/** Another shop of the same person. Nothing of the last one stays open. */
export function workFor(shop: string): void {
  const now = keptValue<string>("shop") ?? beat.now().shop;
  if (now !== null && now !== shop) {
    closeEverything();
    beginAnew();
    beat.reset();
  }
  keep("shop", shop);
}

/** Somebody has signed in. Of somebody else, who was here before, nothing is left then. */
export async function comesIn(email: string): Promise<void> {
  if (keptValue<{ email: string }>("was_in")?.email !== email) keep("lock_numbers", null);
  if (whose !== null && whose !== email) await goes();
  whose = email;
  keep("was_in", { email });
  keep("was_at", null);
}

/**
 * Stands once in the app. Our server no longer knows who was signed in here: they signed out from another device, perhaps because this phone is
 * lost, or the owner has signed this tablet out. So what it has seen of the shop goes as well.
 */
export function useGoesWithThem(): void {
  const me = useMe();
  useEffect(() => {
    if (me === undefined) return;
    const email = me?.email ?? null;
    if (whose !== null && whose !== email) {
      // What was tapped here before still counts, and our server takes it for three days.
      const last = email === null ? sendWaiting().catch(() => undefined) : Promise.resolve();
      void last.then(goes);
    }
    // The same person, but no longer on the team of the shop where they worked until now: its customers go from here as well.
    const was = keptValue<WasAt>("was_at");
    if (me && was && whose === email && !me.shops.some((s) => s.slug === was.slug)) void goes();
    whose = email;
  }, [me]);
}
