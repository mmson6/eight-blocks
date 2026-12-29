import { type App, liveCard } from "@eightblocks/backend";
import {
  done,
  getLockScreen,
  keepGuestPhone,
  keepLiveCard,
  setLockScreen,
  tapLockScreen,
} from "@eightblocks/contracts";
import type { OnScreen } from "@eightblocks/core";
import { guestCheckouts } from "../door";
import type { Open } from "../open";

// The order on the lock screen (App C.1).

export function liveRoutes(open: Open, app: App) {
  const { lockScreens } = app;
  const view = (screen: OnScreen | null) => ({ card: screen && liveCard(screen) });

  open(keepGuestPhone, async (call) => {
    await lockScreens.keepGuest({ checkoutId: call.params.id, ...call.body });
    return done;
  });
  open(getLockScreen, async (call) => {
    const checkoutIds = guestCheckouts(call.request);
    const cards = await lockScreens.cardsFor({ userId: call.me?.userId ?? null, checkoutIds });
    return { cards: cards.map(liveCard) };
  });
  open(setLockScreen, async (call) =>
    view(await lockScreens.setToday(call.params.number, call.body.today, call.body.phone)),
  );
  open(keepLiveCard, async (call) => {
    await lockScreens.keepToken(call.params.number, call.body.phone, call.body.token);
    return done;
  });
  open(tapLockScreen, async (call) => view(await lockScreens.tap(call.body.key, call.body.what)));
}
