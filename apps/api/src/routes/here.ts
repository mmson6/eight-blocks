import type { App } from "@eightblocks/backend";
import {
  done,
  endFriendLink,
  type FriendPickup,
  friendSays,
  getFriendPickup,
  type Here,
  lookAtHere,
  makeFriendLink,
  nameForCounter,
  sayGotIt,
  sayHere,
  undoGotIt,
} from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import type { HereNow } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Open } from "../open";
import { iso, isoOrNull, photoOf, shopBrief } from "../views";

// At the counter, for whoever picks up: the customer, or a friend with a link (App C.1 to C.13).

export function hereRoutes(open: Open, app: App) {
  const view = (h: HereNow): Here => ({
    state: h.state,
    at: isoOrNull(h.at),
    opensAt: isoOrNull(h.opensAt),
    rings: h.rings,
    isOpen: h.isOpen,
    left: h.left,
    together: [...h.together],
    now: iso(app.clock.now()),
  });

  open(lookAtHere, async (call) => view(await app.lookAtHere(call.params.number)));
  open(sayHere, async (call) => view(await app.sayHere(call.params.number, call.body.what)));
  open(sayGotIt, async (call) => ({
    numbers: [...(await app.sayGotIt(call.who, call.params.number)).numbers],
  }));
  open(undoGotIt, async (call) => {
    await app.undoGotIt(call.who, call.params.number);
    return done;
  });
  open(nameForCounter, async (call) => {
    await app.nameForCounter(call.who, call.params.number, call.body.name);
    return done;
  });

  open(makeFriendLink, async (call) => {
    const { token } = await app.friendPickup.make(call.who, call.params.number, call.body.email ?? null);
    return { url: `${app.config.webUrl}${paths.pickup(token)}` };
  });
  open(endFriendLink, async (call) => {
    await app.friendPickup.end(call.who, call.params.number);
    return done;
  });
  open(getFriendPickup, async (call): Promise<FriendPickup> => {
    const { state, order, here } = await app.friendPickup.look(call.params.token);
    if (!order || !here || state === "over" || state === "picked_up")
      return { state: state === "picked_up" ? "picked_up" : "over", pickup: null };
    const { shop } = order;
    const coffees = await app.pages.shop.coffeesById(order.items.map((i) => i.productId));
    return {
      state,
      pickup: {
        from: w.firstName(order.pickupName ?? "") || "Somebody",
        name: order.counterName,
        code: (await app.pages.orders.codeOf(order.id)) ?? "",
        shop: {
          ...shopBrief(shop, app.clock.now()),
          at: shop.at,
          pickupNote: shop.pickupNote,
          phone: shop.phone,
        },
        coffees: order.items.map((i) => ({
          name: i.name,
          size: i.size,
          grind: i.grind,
          quantity: i.quantity,
          photo: photoOf(app, coffees.get(i.productId) ?? null),
        })),
        pickupFrom: isoOrNull(order.pickupFrom),
        newTime: order.newTime,
        holdUntil: order.holdUntil,
        here: view(here),
      },
    };
  });
  open(friendSays, async (call) => view(await app.friendPickup.says(call.params.token, call.body.what)));
}
