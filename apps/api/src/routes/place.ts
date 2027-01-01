import type { App } from "@eightblocks/backend";
import {
  addDaysOff,
  addExtraRoast,
  addOwnCustomers,
  chooseLinkName,
  deleteDaysOff,
  done,
  getLinks,
  getMachine,
  getPageOfShop,
  getPlace,
  getRoastDays,
  lookAtDaysOff,
  lookAtMove,
  saveMachine,
  savePageOfShop,
  savePlace,
  saveRoastDay,
  stopRoastDay,
} from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import { cents, greenLbFor, type PlannedRoast, plainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { iso } from "../views";
import { atWork } from "./work";

// Days, hours, the page and the links of a shop, for its owner (Web 8.6 to 8.10, 8.18, 8.19, 8.25).

/** The usual bag, 12 oz. */
const GRAMS_IN_A_BAG = 340;

const plannedView = (r: PlannedRoast) => ({
  id: r.id,
  on: r.on,
  orderBy: iso(r.orderBy),
  pickupFrom: iso(r.pickupFrom),
  bags: r.bags,
});

export function placeRoutes(open: Open, app: App) {
  const { shopTools } = app.pages;
  const url = (key: string) => (/^https?:/.test(key) ? key : `${app.config.filesUrl}/${key}`);

  open(getRoastDays, async (call) => {
    const d = await shopTools.days(atWork(call).at);
    const now = app.clock.now();
    const names = new Map(d.coffees.map((c) => [c.id, c]));
    return {
      days: d.rhythms.map((r) => {
        const next = d.planned.find((p) => p.rhythmId === r.id && p.orderBy > now);
        return {
          id: r.id,
          weekday: r.weekday,
          everyWeeks: r.everyWeeks,
          firstOn: r.firstOn,
          closes: { ...r.closes },
          pickup: { ...r.pickup },
          boxes: { ...r.boxesLeave },
          maxBags: r.maxBags,
          coffees: r.coffees.flatMap((id) => names.get(id) ?? []),
          next: next ? plannedView(next) : null,
        };
      }),
      extras: d.planned.filter((p) => p.isExtra).map(plannedView),
      daysOff: d.off.map((o) => ({ ...o, skipped: [...o.skipped] })),
      coffees: [...d.coffees],
      openOn: [...new Set(d.shop.hours.map((h) => h.weekday))],
      seen: d.seen && {
        on: d.seen.on,
        orderBy: iso(d.seen.orderBy),
        pickupFrom: iso(d.seen.pickupFrom),
      },
      green: d.machine && {
        forABagLb: greenLbFor(GRAMS_IN_A_BAG, d.machine.lossBps),
        inABatchLb: d.machine.largestLb,
      },
    };
  });
  open(saveRoastDay, async (call) => {
    const b = call.body;
    const { id, offPage, onSale } = await app.saveRoastDay(atWork(call).member, {
      id: b.id ?? null,
      weekday: b.weekday,
      everyWeeks: b.everyWeeks,
      closes: { daysBefore: b.closesDaysBefore, at: b.closesAt },
      pickup: { daysAfter: b.pickupDaysAfter, at: b.pickupAt },
      boxesLeave: { daysAfter: b.boxesDaysAfter, at: b.boxesAt ?? null },
      maxBags: b.maxBags ?? null,
      coffees: b.coffees,
    });
    return { id, offPage: [...offPage], onSale: [...onSale] };
  });
  open(stopRoastDay, async (call) => {
    const { offPage } = await app.stopRoastDay(atWork(call).member, call.params.id);
    return { offPage: [...offPage] };
  });
  open(addExtraRoast, async (call) => {
    const b = call.body;
    return app.addExtraRoast(atWork(call).member, {
      on: plainDate(b.on),
      closes: { daysBefore: b.closesDaysBefore, at: b.closesAt },
      pickup: { daysAfter: b.pickupDaysAfter, at: b.pickupAt },
      maxBags: b.maxBags ?? null,
      coffees: b.coffees,
    });
  });
  open(lookAtMove, async (call) => {
    const { on } = call.query;
    const look = await app.lookAtMove(atWork(call).member, call.params.id, on ? plainDate(on) : null);
    return {
      id: look.roast.id,
      from: look.roast.on,
      orders: look.roast.orders,
      bags: look.roast.bags,
      boxes: look.roast.boxes,
      hear: look.hear,
      movedBefore: look.movedBefore,
      days: [...look.days],
      to: look.to && { ...look.to, pickupFrom: iso(look.to.pickupFrom) },
    };
  });

  open(lookAtDaysOff, async (call) => {
    const { from, until } = call.query;
    const look = await app.lookAtDaysOff(atWork(call).member, plainDate(from), plainDate(until));
    return {
      roasts: look.roasts.map((r) => ({ id: r.id, on: r.on, orders: r.orders })),
      waiting: look.waiting,
      next: look.next,
    };
  });
  open(addDaysOff, async (call) => {
    const { from, until, reason } = call.body;
    return app.addDaysOff(atWork(call).member, {
      from: plainDate(from),
      until: plainDate(until),
      reason: reason || null,
    });
  });
  open(deleteDaysOff, async (call) => {
    await app.deleteDaysOff(atWork(call).member, call.params.id);
    return done;
  });

  open(getPlace, async (call) => {
    const { shop, note, proof, waits, regular } = await shopTools.place(atWork(call).at);
    return {
      pickup: shop.pickup,
      street: shop.street,
      town: shop.town,
      region: shop.region,
      postalCode: shop.postalCode,
      hours: [...shop.hours],
      note,
      proof,
      ringsHere: shop.ringsHere,
      ships: shop.ships,
      shipsTo: [...shop.market.shipsTo],
      freeFromCents: shop.freeShippingFrom,
      addressWaits: waits.find((c) => c.field === "address")?.after ?? null,
      regular,
    };
  });
  open(savePlace, async (call) => {
    const { street, town, postalCode, freeFromCents, ...rest } = call.body;
    const address = {
      ...(street === undefined ? {} : { street }),
      ...(town === undefined ? {} : { town }),
      ...(postalCode === undefined ? {} : { postalCode }),
    };
    return app.savePlace(atWork(call).member, {
      ...(rest.pickup === undefined ? {} : { pickup: rest.pickup }),
      ...(rest.hours === undefined ? {} : { hours: rest.hours }),
      ...(rest.note === undefined ? {} : { note: rest.note }),
      ...(rest.proof === undefined ? {} : { proof: rest.proof }),
      ...(rest.ringsHere === undefined ? {} : { ringsHere: rest.ringsHere }),
      ...(rest.ships === undefined ? {} : { ships: rest.ships }),
      ...(freeFromCents === undefined
        ? {}
        : { freeFrom: freeFromCents === null ? null : cents(freeFromCents) }),
      ...(Object.keys(address).length > 0 ? { address } : {}),
    });
  });

  open(getPageOfShop, async (call) => {
    const p = await shopTools.page(atWork(call).at);
    return {
      name: p.page.name,
      path: p.page.isPublic ? paths.roaster(p.shop.market.slug, p.shop.slug) : null,
      story: p.story,
      phone: p.page.phone,
      website: p.website,
      instagram: p.instagram,
      prices: p.prices && { fromCents: p.prices.from, untilCents: p.prices.until },
      hours: [...p.shop.hours],
      photos: p.photos.map((f) => ({ id: f.id, url: url(f.url), alt: `${p.page.name}` })),
      waits: p.waits.map((c) => ({ ...c })),
      protected: p.protectedUntil !== null,
      protectedUntil: p.protectedUntil,
      confirmedOn: p.confirmedOn,
      seen: p.seen,
    };
  });
  open(savePageOfShop, async (call) => {
    const { name, story, phone, website, instagram, prices, photos } = call.body;
    return app.savePage(atWork(call).member, {
      ...(name === undefined ? {} : { name }),
      ...(story === undefined ? {} : { story }),
      ...(phone === undefined ? {} : { phone }),
      ...(website === undefined ? {} : { website }),
      ...(instagram === undefined ? {} : { instagram }),
      ...(prices === undefined
        ? {}
        : { prices: prices && { from: cents(prices.fromCents), until: cents(prices.untilCents) } }),
      ...(photos === undefined
        ? {}
        : { photos: photos.map((p) => ({ id: p.id ?? null, upload: p.upload ?? null })) }),
    });
  });

  open(getLinks, async (call) => shopTools.links(atWork(call).at));
  open(chooseLinkName, async (call) => ({
    linkName: await app.chooseLinkName(atWork(call).member, call.body.name),
  }));
  open(addOwnCustomers, async (call) => app.addOwnCustomers(atWork(call).member, call.body.text));

  open(getMachine, async (call) => shopTools.machine(atWork(call).at));
  open(saveMachine, async (call) => {
    const { name, ...rest } = call.body;
    await app.saveMachine(atWork(call).member, { ...rest, name: name || null });
    return done;
  });
}
