import type { App } from "@eightblocks/backend";
import {
  addToShelf,
  changeOnShelf,
  done,
  dropPhone,
  getPhoneTopics,
  getShelf,
  keepPhone,
  listNotices,
  saveBrew,
  setPhoneTopic,
} from "@eightblocks/contracts";
import { plainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { signedIn } from "./account";

/** What only the app has: the coffee at home, the timer, and what the phone shows on its lock screen. */
export function appRoutes(open: Open, app: App) {
  const { homeShelf, phones, pages } = app;

  open(getShelf, async (call) => pages.shop.homeShelf(signedIn(call).userId));
  open(addToShelf, async (call) => {
    const { coffeeId, roaster, roastedOn, cups, ...bag } = call.body;
    await homeShelf.add(signedIn(call).userId, {
      ...bag,
      shop: roaster,
      coffeeId: coffeeId ?? null,
      roastedOn: plainDate(roastedOn),
      cups: cups ?? null,
    });
    return done;
  });
  open(changeOnShelf, async (call) => {
    await homeShelf.change(signedIn(call).userId, call.params.id, call.body);
    return done;
  });
  open(saveBrew, async (call) => {
    const { bag, method, coffeeGrams, verdict } = call.body;
    await homeShelf.brew(signedIn(call).userId, {
      bagId: bag,
      method,
      coffeeGrams,
      verdict: verdict ?? null,
    });
    return done;
  });

  open(keepPhone, async (call) => {
    const { userId, sessionId } = signedIn(call);
    const { platform, token, liveToken = null, hasWidget = false } = call.body;
    await phones.keep({ userId, sessionId, platform, token, liveToken, hasWidget });
    return done;
  });
  open(dropPhone, async (call) => {
    await phones.drop(signedIn(call).sessionId);
    return done;
  });
  open(getPhoneTopics, async (call) => pages.phoneTopics(signedIn(call).userId));
  open(setPhoneTopic, async (call) => {
    await phones.answer(signedIn(call).userId, call.params.topic, call.body.on);
    return done;
  });
  open(listNotices, async (call) => pages.notices(signedIn(call).userId));
}
