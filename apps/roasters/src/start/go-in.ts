import { acceptInvite, whoAmI } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { queries } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { feel } from "@eightblocks/phone/platform/feel";
import { keep } from "@eightblocks/phone/platform/kept-value";
import { mayNotify } from "@eightblocks/phone/platform/notices";
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { paths } from "../paths";
import { comesIn } from "../shop/whose";

/** Somebody came with an invite and has to sign in first. After that they are on the team. */
export const invited = makeShared<{ readonly link: string | null }>({ link: null });

/** Nothing of these first pages stays behind the one that comes now. */
export function useGoOn() {
  const router = useRouter();
  return useCallback(
    (to: (typeof paths)["today"]) => {
      if (router.canDismiss()) router.dismissAll();
      router.replace(to);
    },
    [router],
  );
}

/** They are in: every page asks anew, and they come to the first one that has something to ask. */
export function useGoIn() {
  const goOn = useGoOn();
  return useCallback(async () => {
    feel.done();
    const { link } = invited.now();
    let joined: string | null = null;
    if (link) {
      joined = (await ask(acceptInvite, { params: { link }, body: {} })).slug;
      invited.reset();
    }
    await queries.invalidateQueries();
    const { me } = await queries.query({ queryKey: [whoAmI.id, {}], queryFn: () => ask(whoAmI, {}) });
    if (!me) return goOn(paths.start);
    await comesIn(me.email);
    const shops = me.shops ?? [];
    const only = joined ?? (shops.length === 1 ? shops[0]?.slug : undefined);
    if (only) keep("shop", only);
    if (shops.length === 0) return goOn(paths.none);
    if (!only) return goOn(paths.which);
    // The phone asks once whether we may, and only after it has said what for.
    goOn((await mayNotify().catch(() => "no")) === "not_asked" ? paths.tellMe : paths.today);
  }, [goOn]);
}
