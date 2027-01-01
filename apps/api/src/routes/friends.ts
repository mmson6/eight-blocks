import type { App } from "@eightblocks/backend";
import {
  answerGift,
  askFriendAgain,
  done,
  getInvite,
  getMyInvite,
  giftDays,
  listNotes,
  lookAtGift,
  openInvite,
} from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import { INVITE_KEPT_DAYS, localTime, NotFound } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Open } from "../open";
import { signedIn } from "./account";
import { INVITE_COOKIE, personOf, setOurCookie } from "./buying";

/** What somebody has tried (Web 12.8), bringing a friend (12.10), and coffee for somebody else (12.12). */
export function friendRoutes(open: Open, app: App) {
  open(listNotes, (call) => app.pages.notes(signedIn(call).userId));

  open(getMyInvite, async (call) => {
    const i = await app.invites.mine(signedIn(call).userId);
    return {
      invite: i && {
        url: `${app.config.webUrl}${paths.hi(i.word)}`,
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

  open(giftDays, async ({ query }) => {
    const { shop, days } = await app.giftDays(query);
    return {
      shop: { id: shop.id, name: shop.name, slug: shop.slug, market: shop.market.slug },
      timeZone: shop.timeZone,
      today: localTime(app.clock.now(), shop.timeZone).day,
      days: days.map((d) => ({ ...d, orderBy: d.orderBy.toISOString() })),
    };
  });
  open(lookAtGift, async ({ params }) => {
    const g = await app.pages.gift(params.token);
    return { ...g, from: w.firstName(g.from), answerBy: g.answerBy.toISOString() };
  });
  open(answerGift, async ({ params, body }) => {
    await app.gifts.answer(params.token, body);
    return done;
  });
  open(askFriendAgain, async ({ who, params, body }) => {
    await app.gifts.askAgain(who, params.number, body.email ?? null);
    return done;
  });
}
