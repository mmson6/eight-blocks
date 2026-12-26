import type { App } from "@hereabouts/backend";
import { done, getInvite, getMyInvite, listNotes, openInvite } from "@hereabouts/contracts";
import { INVITE_KEPT_DAYS, NotFound } from "@hereabouts/core";
import * as w from "@hereabouts/words";
import type { Open } from "../open";
import { signedIn } from "./account";
import { INVITE_COOKIE, personOf, setOurCookie } from "./buying";

/** What somebody has tried (Web 12.8), and bringing a friend (12.10). */
export function friendRoutes(open: Open, app: App) {
  open(listNotes, (call) => app.pages.notes(signedIn(call).userId));

  open(getMyInvite, async (call) => {
    const i = await app.invites.mine(signedIn(call).userId);
    return {
      invite: i && {
        url: `${app.config.webUrl}/hi/${i.word}`,
        points: i.each,
        worthCents: i.eachWorth,
        joined: i.joined,
        waiting: i.waiting,
        got: i.points,
        gotCents: i.worth,
      },
    };
  });
  open(getInvite, async ({ params, me }) => {
    const seen = await app.invites.look(params.word, personOf(me));
    if (!seen) throw new NotFound("invite");
    return { from: w.firstName(seen.from), points: seen.points, worthCents: seen.worth, you: seen.you };
  });
  open(openInvite, async ({ params, me, reply }) => {
    const seen = await app.invites.look(params.word, personOf(me));
    if (!seen) throw new NotFound("invite");
    if (seen.you === "new") setOurCookie(app, reply, INVITE_COOKIE, params.word, INVITE_KEPT_DAYS);
    return done;
  });
}
