import type { LineOnPage } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import type { LineItem, WorkLine } from "@eightblocks/contracts";
import { type Address, isOwnTest, nameForShop, personOf, roastedOnOf } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import { iso, isoOrNull, lookOf, sent } from "../views";

// An order, a bag and a roast as the pages of the shop get them, and the door of a shop.

export const townOf = (to: Address | null): string | null => (to ? `${to.city}, ${to.region}` : null);

export const coffeesIn = (o: LineOnPage["order"]): string => w.bagsOnList(o.items);

export const nameOn = (o: LineOnPage["order"]): string => w.shortName(nameForShop(o));

/** They wrote it in other letters. null: the counter reads what they have typed. An insult is not repeated. */
export const typedName = (o: LineOnPage["order"]): string | null =>
  !o.gift && o.pickupName && o.counterName !== o.pickupName && o.counterName !== o.number
    ? o.pickupName
    : null;

/** Two people with the same name are two people at the counter. Without our key nobody finds out from it who they are. */
export const personAt = (app: App, o: LineOnPage["order"]): string =>
  (
    app.secrets
      .sign(`person at ${o.shop.id}: ${personOf(o)}`)
      .split(".")
      .at(-1) ?? ""
  ).slice(0, 16);

export const itemsOf = (
  app: App,
  l: Pick<LineOnPage, "coffees" | "held"> & { readonly order: Pick<LineOnPage["order"], "items"> },
): LineItem[] =>
  l.order.items.map((i) => {
    const coffee = l.coffees.get(i.productId) ?? null;
    return {
      item: i.id,
      product: i.productId,
      name: i.name,
      size: i.size,
      grind: i.grind,
      quantity: i.quantity,
      look: lookOf(app, coffee),
      decaf: coffee?.decaf ?? false,
      stopped: l.held.has(i.id),
    };
  });

export const lineOf =
  (app: App) =>
  (l: LineOnPage): WorkLine => ({
    number: l.order.number,
    name: nameOn(l.order),
    coffees: coffeesIn(l.order),
    bags: l.order.items.reduce((n, i) => n + i.quantity, 0),
    get: l.order.fulfillment,
    state: sent(l.state),
    roastOn: l.order.roastOn,
    roastedOn: roastedOnOf(l.order.items),
    readyAt: l.order.status === "ready" || l.order.status === "expired" ? isoOrNull(l.readyAt) : null,
    town: l.order.fulfillment === "shipping" ? townOf(l.order.shipTo) : null,
    label: l.label,
    isTest: isOwnTest(l.order),
    isNewBag: l.order.isNewBag ?? false,
    stopped: l.held.size > 0,
    isGift: l.order.gift !== null,
    called: nameForShop(l.order),
    person: personAt(app, l.order),
    items: itemsOf(app, l),
    regular: l.everyWeeks,
    holdUntil: l.order.holdUntil,
    pickupFrom: isoOrNull(l.order.pickupFrom),
    newTime: l.order.newTime,
    friend: l.friend,
    fromReady: l.order.roastId === null,
    wasBoxed: l.wasBoxed,
    leavesOn: l.order.leavesOn,
    arrives: l.order.arrives,
    placedAt: isoOrNull(l.order.placedAt),
    handed: l.handed && { ...l.handed, at: iso(l.handed.at) },
  });
