import { getTaste, saveTaste, type TasteAnswers, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { queries } from "@eightblocks/phone/api/query";
import { useLeaveSignIn } from "@eightblocks/phone/kit/go";
import { feel } from "@eightblocks/phone/platform/feel";
import { keep, keptValue } from "@eightblocks/phone/platform/kept-value";
import { goingIn } from "@eightblocks/phone/signin/going-in";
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

/** They are in: every page asks anew, and they come to where they wanted to go. */
export function useGoIn() {
  const router = useRouter();
  const leave = useLeaveSignIn();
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
    const { next } = goingIn.now();
    goingIn.reset();
    leave(next);
  }, [router, leave]);
}
