import { dropPhone } from "@eightblocks/contracts";
import { ask } from "../api/ask";
import { auth } from "../api/auth";
import { forgetAnswers } from "../api/query";
import { type KeptKey, keep } from "../platform/kept-value";
import { forgetPaying } from "../platform/pay";
import { forgetGoogle } from "../platform/who";

/** What this phone knows about a person. Its look, its area, the bag and the grinder at home belong to the phone, and stay. */
const THEIRS: readonly KeptKey[] = [
  "lock_app",
  "was_in",
  "seen_notices",
  "searches",
  "taste",
  "low_bags",
  "brewing",
];

/** Nothing of the last person stays. */
export async function forgetPerson(): Promise<void> {
  for (const key of THEIRS) keep(key, null);
  await Promise.allSettled([forgetAnswers(), forgetGoogle(), forgetPaying()]);
}

/** First the phone gets no more notices of this account, then the server ends it here. Without a signal nothing happens, and it says so. */
export async function signOut(): Promise<void> {
  await ask(dropPhone, {}).catch(() => undefined);
  await auth("/sign-out", {});
  await forgetPerson();
}
