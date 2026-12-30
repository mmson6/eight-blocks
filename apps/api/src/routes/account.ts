import { type App, deviceName } from "@eightblocks/backend";
import {
  askForCopy,
  deleteAccount,
  deleteAddress,
  done,
  follow,
  getAccount,
  getEmailTopics,
  getPoints,
  getTaste,
  listAddresses,
  listCards,
  listFollowing,
  lookAtEmailChange,
  lookAtLeaving,
  openCardFields,
  openCopy,
  removeCard,
  saveAddress,
  saveName,
  saveTaste,
  setEmailTopic,
  setHearAbout,
  setTasteFromOrders,
  signEveryoneOut,
  signOutElsewhere,
  takeEmailBack,
  unfollow,
  whoAmI,
} from "@eightblocks/contracts";
import { isDevice, OUR_TIME_ZONE, Refused, type SavedAddress } from "@eightblocks/core";
import type { Entered } from "../door";
import type { Open } from "../open";

/** Behind the door "signed_in" there is always somebody. */
export function signedIn({ me }: Pick<Entered, "me">) {
  if (!me) throw new Refused("sign_in");
  return me;
}

const addressView = ({ checked, ...a }: SavedAddress) => ({ ...a, overruled: checked === "overruled" });

export function accountRoutes(open: Open, app: App) {
  const { me: self, goodbye, pages } = app;

  open(whoAmI, async ({ who, me }) => {
    if (!me || who.kind !== "user") return { me: null };
    const now = await pages.me(who, me.email);
    // Somebody has signed this tablet out from far away. Then nobody is signed in here.
    if (isDevice(who.userId) && now.shops.length === 0) return { me: null };
    return { me: { name: me.name, email: me.email, ...now } };
  });
  open(follow, async (call) => {
    await app.follow(signedIn(call).userId, call.params.shop, true);
    return done;
  });
  open(unfollow, async (call) => {
    await app.follow(signedIn(call).userId, call.params.shop, false);
    return done;
  });
  open(setHearAbout, async (call) => {
    await app.hearAbout(signedIn(call).userId, call.params.shop, call.body);
    return done;
  });

  // Details
  open(getAccount, async (call) => {
    const { userId, email, name, sessionId } = signedIn(call);
    const [brief, at, emails] = await Promise.all([
      pages.me({ kind: "user", userId }, email),
      pages.signIns(userId),
      self.emailTopics(userId, email),
    ]);
    const here = at.sessions.find((s) => s.id === sessionId);
    return {
      name,
      email,
      ways: (["apple", "google"] as const)
        .filter((way) => app.config[way])
        .map((way) => ({ way, connected: at.ways.includes(way) })),
      here: deviceName(here?.userAgent ?? call.request.headers["user-agent"] ?? ""),
      others: at.sessions
        .filter((s) => s.id !== sessionId)
        .map((s) => ({ device: deviceName(s.userAgent), since: s.since.toISOString() })),
      ordersOnTheWay: brief.ordersOnTheWay,
      following: brief.following,
      points: brief.points,
      pointsWorthCents: brief.pointsWorth,
      addresses: at.addresses,
      emails,
    };
  });
  open(getPoints, async (call) => {
    const { worth, ...page } = await pages.points(signedIn(call).userId, OUR_TIME_ZONE);
    return { ...page, worthCents: worth, rows: page.rows.map((r) => ({ ...r, shops: [...r.shops] })) };
  });
  open(getTaste, async (call) => {
    const { taste, ...page } = await pages.taste(signedIn(call).userId);
    return { ...page, taste };
  });
  open(saveTaste, async (call) => {
    await self.saveTaste(signedIn(call).userId, call.body);
    return done;
  });
  open(setTasteFromOrders, async (call) => {
    await self.tasteFromOrders(signedIn(call).userId, call.body.on);
    return done;
  });
  open(saveName, async (call) => {
    await self.saveName(signedIn(call).userId, call.body.name);
    return done;
  });
  open(signOutElsewhere, async (call) => {
    const { userId, sessionId } = signedIn(call);
    await self.signOutElsewhere(userId, sessionId);
    return done;
  });
  open(signEveryoneOut, async ({ params }) => {
    await self.signEveryoneOut(params.token);
    return done;
  });
  open(lookAtEmailChange, async ({ params }) => self.lookAtEmailChange(params.token));
  open(takeEmailBack, async ({ params }) => {
    await self.takeEmailBack(params.token);
    return done;
  });

  // Addresses and cards
  open(listAddresses, async (call) => ({
    addresses: (await self.addresses(signedIn(call).userId)).map(addressView),
  }));
  open(saveAddress, async (call) => ({
    id: await self.saveAddress(signedIn(call).userId, call.body),
  }));
  open(deleteAddress, async (call) => {
    await self.deleteAddress(signedIn(call).userId, call.params.id);
    return done;
  });
  open(listCards, async (call) => ({ cards: [...(await self.cards(signedIn(call).userId))] }));
  open(removeCard, async (call) => {
    await self.removeCard(signedIn(call).userId, call.params.id);
    return done;
  });
  open(openCardFields, async (call) => {
    const fields = await self.openCardFields(signedIn(call).userId, {
      offerToKeep: call.query.kept !== "1",
      forApp: call.query.app === "1",
    });
    return { browserSecret: fields?.browserSecret ?? null, holder: fields?.holder ?? null };
  });

  // Emails and roasters
  open(getEmailTopics, async (call) => {
    const { userId, email } = signedIn(call);
    return { topics: await self.emailTopics(userId, email) };
  });
  open(setEmailTopic, async (call) => {
    const { userId, email } = signedIn(call);
    await self.setEmailTopic(userId, email, call.params.topic, call.body.on);
    return done;
  });
  open(listFollowing, async (call) => pages.shop.following(signedIn(call).userId));

  // A copy, and leaving
  open(askForCopy, async (call) => {
    await goodbye.askForCopy(signedIn(call).userId);
    return done;
  });
  open(openCopy, async (call) => {
    const { userId } = signedIn(call);
    goodbye.mayOpenCopy(userId, call.params.token);
    return pages.copyOf(userId);
  });
  open(lookAtLeaving, async (call) => goodbye.lookAtLeaving(signedIn(call).userId));
  open(deleteAccount, async (call) => {
    await goodbye.leave(signedIn(call).userId, call.body.because);
    return done;
  });
}
