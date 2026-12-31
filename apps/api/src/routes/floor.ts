import type { DeviceNow, PulseNow } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  addShopDevice,
  answerHere,
  answerItsMe,
  askForShop,
  askItsMe,
  askItsMeByEmail,
  didTheyLetMeIn,
  didTheySayYes,
  done,
  dropTeamPhone,
  endItsMe,
  getAskingDevice,
  getPhoneAlerts,
  getPulse,
  keepTeamPhone,
  letItRing,
  listShopDevices,
  listShopNotes,
  type Pulse,
  type ShopDevice,
  setOffToday,
  setPhoneAlerts,
  setShopDevice,
  setThisDevice,
  setVacation,
  signOutDevice,
  typeItsMe,
  type Waiting,
  whoIsOnShift,
} from "@eightblocks/contracts";
import { localTime, plainDate, roastedOnOf } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Open } from "../open";
import { iso, isoOrNull, lookOf, photoOf } from "../views";
import { signedIn } from "./account";
import { atWork } from "./work";

// Who stands at the counter, the tablets of a shop, and the phones of its team (roasters 2.2, 8.7, 8.10, 12.1 to 12.17).

const waitingView = (app: App, p: PulseNow["here"][number]): Waiting => ({
  id: p.id,
  kind: p.kind,
  name: w.shortName(p.orders[0]?.order.counterName ?? ""),
  since: iso(p.since),
  seen: p.seen,
  opensAt: isoOrNull(p.opensAt),
  orders: p.orders.map(({ order, stopped, stays, staysHere, coffees }) => ({
    number: order.number,
    coffees: order.items.map((i) => {
      const coffee = coffees.get(i.productId) ?? null;
      return {
        name: i.name,
        size: i.size,
        grind: i.grind,
        quantity: i.quantity,
        look: lookOf(app, coffee),
        photo: photoOf(app, coffee),
        decaf: coffee?.decaf ?? false,
      };
    }),
    stopped,
    stays,
    staysHere: [...staysHere],
    fromShelf: order.status === "placed" && order.roastId === null,
    roastedOn: roastedOnOf(order.items),
  })),
});

export const deviceView = (d: DeviceNow, timeZone: string): ShopDevice => ({
  id: d.id,
  kind: d.kind,
  platform: d.platform,
  model: d.model,
  name: d.name,
  place: d.place,
  whenHere: d.whenHere ?? "until_tap",
  whenSold: d.whenSold,
  printsSold: d.printsSold,
  staysOn: d.staysOn,
  quietUntil: isoOrNull(d.quietUntil),
  seenAt: isoOrNull(d.seenAt),
  battery: d.battery,
  isCharging: d.isCharging,
  version: d.version,
  canRing: d.canRing,
  soundGoesTo: d.soundGoesTo,
  addedOn: localTime(d.addedAt, timeZone).day,
});

export function floorRoutes(open: Open, app: App) {
  const { shopDevices, teamPhones, pages } = app;
  const { floor } = pages;

  open(getPulse, async (call): Promise<Pulse> => {
    const { at } = atWork(call);
    const me = signedIn(call);
    const { tablet, browser } = call.body;
    if (tablet) await shopDevices.says({ userId: me.userId, shopId: at.shopId }, tablet);
    else if (browser) await app.browserPages.here(me.sessionId, at.shopId, browser.canRing);
    // A phone that is open in the shop is one of the shift. Whoever does the taxes is on none.
    else if (at.role !== "accountant") await teamPhones.used(me.sessionId, at.shopId);
    const p = await floor.pulse(at, me);
    return {
      stamp: p.stamp,
      now: iso(p.now),
      today: p.today,
      isOpen: p.isOpen,
      here: p.here.map((h) => waitingView(app, h)),
      toSetAside: p.aside.map(({ order, by, keep }) => ({
        number: order.number,
        name: w.shortName(order.counterName),
        coffees: w.bagsLine(order.items),
        by: iso(by),
        keep,
      })),
      itsMe: p.itsMe && { id: p.itsMe.id, device: p.itsMe.device, until: iso(p.itsMe.until) },
      device: p.device && {
        ...deviceView(p.device, "UTC"),
        addedOn: localTime(p.device.addedAt, "UTC").day,
        ringAskedAt: isoOrNull(p.device.ringAskedAt),
        acts: p.device.acts && { name: w.firstName(p.device.acts.name), until: iso(p.device.acts.until) },
      },
      isOffToday: p.isOffToday,
      tabletRings: p.tabletRings,
    };
  });
  open(answerHere, async (call) => {
    await app.answerHere(atWork(call).member, call.params.id, call.body.answer);
    return done;
  });

  // ---- Tablets and phones of the shop ----

  open(askForShop, async (call) => {
    const { id, code, until } = await shopDevices.asks(call.body);
    return { id, code, url: `${app.config.webUrl}/tablet/${code}`, until: iso(until) };
  });
  open(didTheyLetMeIn, async (call) => ({
    state: await shopDevices.stands(call.params.id, call.body.secret),
  }));
  open(getAskingDevice, async (call) => shopDevices.behindCode(call.params.code));
  open(addShopDevice, async (call) => shopDevices.add(atWork(call).member, call.body.code));
  open(listShopDevices, async (call) => {
    const { now, devices } = await floor.devices(atWork(call).at);
    return { now: iso(now), devices: devices.map((d) => deviceView(d, "UTC")) };
  });
  open(setShopDevice, async (call) => {
    await shopDevices.set({ shopId: atWork(call).at.shopId, id: call.params.id }, wishOf(call.body));
    return done;
  });
  open(setThisDevice, async (call) => {
    await shopDevices.set(thisDevice(call), wishOf(call.body));
    return done;
  });
  open(letItRing, async (call) => {
    await shopDevices.letRing(atWork(call).at.shopId, call.params.id);
    return done;
  });
  open(signOutDevice, async (call) => {
    await shopDevices.signOut(atWork(call).member, call.params.id);
    return done;
  });

  // ---- "It is me" ----

  open(whoIsOnShift, async (call) =>
    (await floor.people(atWork(call).at)).map((p) => ({ id: p.id, name: w.firstName(p.name) || "Somebody" })),
  );
  open(askItsMe, async (call) => {
    const { id, until } = await shopDevices.askPerson(thisDevice(call), call.body.person);
    return { id, until: iso(until) };
  });
  open(didTheySayYes, async (call) => ({
    said: await shopDevices.said(thisDevice(call), call.params.id),
  }));
  open(askItsMeByEmail, async (call) => {
    await shopDevices.askByEmail(thisDevice(call), call.params.id);
    return done;
  });
  open(typeItsMe, async (call) => {
    await shopDevices.typeCode(thisDevice(call), call.params.id, call.body.code);
    return done;
  });
  open(endItsMe, async (call) => {
    await shopDevices.endPerson(thisDevice(call));
    return done;
  });
  open(answerItsMe, async (call) => {
    await shopDevices.answer(signedIn(call).userId, call.params.id, call.body.isMe);
    return done;
  });

  // ---- The phones of the team ----

  open(keepTeamPhone, async (call) => {
    const { userId, sessionId } = signedIn(call);
    const { hasWidget = false, ...phone } = call.body;
    await teamPhones.keep({ userId, sessionId, hasWidget, ...phone });
    return done;
  });
  open(dropTeamPhone, async (call) => {
    await app.phones.drop(signedIn(call).sessionId);
    return done;
  });
  open(getPhoneAlerts, async (call) => {
    const { at, member } = atWork(call);
    return floor.phoneAlerts(at, member.userId);
  });
  open(setPhoneAlerts, async (call) => {
    await teamPhones.setAlerts(atWork(call).member, call.body);
    return done;
  });
  open(setVacation, async (call) => {
    const { until } = call.body;
    await teamPhones.setVacation(signedIn(call).userId, until ? plainDate(until) : null);
    return done;
  });
  open(setOffToday, async (call) => {
    await teamPhones.offToday(signedIn(call).sessionId, atWork(call).at.shopId, call.body.off);
    return done;
  });
  open(listShopNotes, async (call) => {
    const { at, member } = atWork(call);
    const { today, notes } = await floor.notes(at, member.userId);
    return { today, notes: notes.map((n) => ({ ...n, at: iso(n.at) })) };
  });
}

/** The sign-in of the tablet itself, also while somebody has said "It is me" on it. */
const thisDevice = (call: Parameters<typeof atWork>[0]) => ({
  userId: signedIn(call).userId,
  shopId: atWork(call).at.shopId,
});
/** Only what was sent. A missing one is not "off". */
const wishOf = <T extends object>(body: T) =>
  Object.fromEntries(Object.entries(body).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };
