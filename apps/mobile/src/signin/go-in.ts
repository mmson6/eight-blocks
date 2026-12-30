import { getTaste, saveTaste, type TasteAnswers, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { queries } from "@eightblocks/phone/api/query";
import { useLeaveSignIn } from "@eightblocks/phone/kit/go";
import { feel } from "@eightblocks/phone/platform/feel";
import { ownWay } from "@eightblocks/phone/platform/its-me";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { knowsPasskeys } from "@eightblocks/phone/platform/passkey";
import { goingIn } from "@eightblocks/phone/signin/going-in";
import { listKeys } from "@eightblocks/phone/signin/passkeys";
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { comesIn } from "../me/whose";
import { paths } from "../paths";
import { NO_TASTE, saysSomething } from "../start/taste-kept";

/** What somebody answered before they had an account comes along, if the account knows nothing yet. */
async function takeTasteAlong(): Promise<void> {
  const here = keptValue<TasteAnswers>("taste") ?? NO_TASTE;
  if (!saysSomething(here)) return;
  const { answers } = await ask(getTaste, {});
  if (!saysSomething(answers)) await ask(saveTaste, { body: here });
}

/** Once on each phone: whoever waited for a code could look at it the next time (App 1.19). A phone without a lock cannot keep a key. */
async function wantsKey(): Promise<boolean> {
  if (!goingIn.now().byCode || keptValue("asked_passkey") || !knowsPasskeys()) return false;
  if ((await ownWay()) === null) return false;
  return (await listKeys().catch(() => null))?.length === 0;
}

/** The last step: to where they wanted to go, and once past the offer of a passkey. */
export function useArrive() {
  const router = useRouter();
  const leave = useLeaveSignIn();
  return useCallback(async () => {
    if (await wantsKey()) {
      keep("asked_passkey", true);
      return router.replace(paths.signinPasskey);
    }
    const { next } = goingIn.now();
    goingIn.reset();
    leave(next);
  }, [router, leave]);
}

/** They are in: every page asks anew. */
export function useGoIn() {
  const router = useRouter();
  const arrive = useArrive();
  return useCallback(async () => {
    feel.done();
    keep("welcomed", true);
    await queries.invalidateQueries();
    const { me } = await queries.query({
      queryKey: [whoAmI.id, {}],
      queryFn: () => ask(whoAmI, {}),
    });
    if (me) await comesIn(me.email);
    await takeTasteAlong().catch(() => undefined);
    if (me && !me.name.trim()) return router.replace(paths.signinName);
    await arrive();
  }, [router, arrive]);
}
