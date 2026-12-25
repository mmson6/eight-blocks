import type { App } from "@hereabouts/backend";
import { done, follow, unfollow, whoAmI } from "@hereabouts/contracts";
import { Refused } from "@hereabouts/core";
import type { Entered } from "../door";
import type { Open } from "../open";

/** Behind the door "signed_in" there is always somebody. */
export function signedIn({ me }: Pick<Entered, "me">) {
  if (!me) throw new Refused("sign_in");
  return me;
}

export function accountRoutes(open: Open, app: App) {
  open(whoAmI, async ({ who, me }) => {
    if (!me || who.kind !== "user") return { me: null };
    return { me: { name: me.name, email: me.email, ...(await app.pages.me(who, me.email)) } };
  });
  open(follow, async (call) => {
    await app.follow(signedIn(call).userId, call.params.shop, true);
    return done;
  });
  open(unfollow, async (call) => {
    await app.follow(signedIn(call).userId, call.params.shop, false);
    return done;
  });
}
