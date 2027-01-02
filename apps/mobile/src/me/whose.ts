import { forgetAnswers, forgetSeen } from "@eightblocks/phone/api/query";
import { useMe } from "@eightblocks/phone/me/me";
import { type KeptKey, keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { forgetNotices } from "@eightblocks/phone/platform/notices";
import { forgetGoogle } from "@eightblocks/phone/platform/who";
import { useEffect } from "react";
import { clearOutside } from "../out/keep";
import { forgetPaying } from "../platform/pay";

// What a phone knows about a person goes with the person. Its look, its area, the bag and the grinder at home belong to the phone, and stay.

/** What came together while they were signed in. */
const SEEN: readonly KeptKey[] = [
  "seen_notices",
  "searches",
  "taste",
  "low_bags",
  "brewing",
  "coming_today",
  "asked_passkey",
];
/** What waits for them: "Sign in again" knows their email. */
const WAITS: readonly KeptKey[] = ["lock_app", "was_in"];
const forget = (keys: readonly KeptKey[]) => {
  for (const key of keys) keep(key, null);
};

/** Whose answers lie on this phone, by email. null: nobody's. */
let whose: string | null = null;

/** They signed out here, or left: nothing stays. */
export async function forgetPerson(): Promise<void> {
  whose = null;
  forget([...SEEN, ...WAITS]);
  await Promise.allSettled([forgetAnswers(), ...elsewhere()]);
}
/** The same in the parts that are not ours. */
const elsewhere = () => [forgetNotices(), forgetGoogle(), forgetPaying(), clearOutside()];

const goes = (): Promise<unknown> => {
  forget(SEEN);
  return Promise.allSettled([forgetSeen(), ...elsewhere()]);
};

/** Somebody has signed in. Of somebody else, who was here before, nothing is left then. */
export async function comesIn(email: string): Promise<void> {
  if (keptValue<{ email: string }>("was_in")?.email !== email) keep("lock_app", null);
  if (whose !== null && whose !== email) await goes();
  hasEmail(email);
}

/** The same person under a new email. */
export function hasEmail(email: string): void {
  whose = email;
  keep("was_in", { email });
}

/**
 * Stands once in the app. Our server no longer knows who was signed in here: they signed out from another device, perhaps because this
 * phone is lost. So what it has seen of theirs goes as well.
 */
export function useGoesWithThem(): void {
  const me = useMe();
  useEffect(() => {
    if (me === undefined) return;
    const email = me?.email ?? null;
    if (whose !== null && whose !== email) void goes();
    whose = email;
  }, [me]);
}
