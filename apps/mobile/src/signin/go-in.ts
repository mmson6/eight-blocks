import { getTaste, saveTaste, type TasteAnswers, whoAmI } from "@eightblocks/contracts";
import { type Href, useRouter } from "expo-router";
import { useCallback } from "react";
import { ask } from "../api/ask";
import { queries } from "../api/query";
import { makeShared } from "../api/shared";
import { useLeaveSignIn } from "../kit/go";
import { paths } from "../paths";
import { feel } from "../platform/feel";
import { keep, keptValue } from "../platform/kept-value";
import { NO_TASTE, saysSomething } from "../start/taste-kept";

/** Where somebody was going when they had to sign in first, and with which email. */
export const goingIn = makeShared<{ readonly next: Href | null; readonly email: string }>({
  next: null,
  email: "",
});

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
    const { me } = await queries.fetchQuery<{ me: { name: string; email: string } | null }>({
      queryKey: [whoAmI.id, {}],
      queryFn: () => ask(whoAmI, {}),
    });
    if (me) keep("was_in", { email: me.email });
    await takeTasteAlong().catch(() => undefined);
    if (me && !me.name.trim()) return router.replace(paths.signinName);
    const { next } = goingIn.now();
    goingIn.reset();
    leave(next);
  }, [router, leave]);
}
