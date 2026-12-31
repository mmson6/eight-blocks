import { type Home, home, listOrders, type OrderBrief } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { makeShared } from "@eightblocks/phone/api/shared";
import { useMe } from "@eightblocks/phone/me/me";
import { usePathname } from "expo-router";
import { useHere } from "./visitor";

export type Live = NonNullable<Home["live"]>;

/** The order that stands large on Today. The bar above the tabs is then for another one. */
export const largeOrder = makeShared<{ readonly number: string | null }>({ number: null });

const STATE: Partial<Readonly<Record<OrderBrief["status"], Live["state"]>>> = {
  placed: "roasts",
  scheduled: "roasts",
  roasted: "roasted",
  ready: "ready",
  shipped: "on_the_way",
};
/** An order out of the list, as the bar shows it. */
export function liveOf(o: OrderBrief): Live | null {
  const state = o.asks ? "asks" : o.isLate ? "late" : STATE[o.status];
  const [first] = o.coffees;
  if (!state || !first || o.isTest) return null;
  return {
    number: o.number,
    shop: o.shop.name,
    timeZone: o.shop.timeZone,
    coffee: first.name,
    more: o.coffees.length - 1,
    photo: o.photo,
    look: o.look,
    get: o.get,
    state,
    orderedOn: o.today,
    roastOn: o.roastOn,
    pickupFrom: o.pickupFrom,
    holdUntil: o.holdUntil,
    arrives: o.arrives,
    box: o.box,
    today: o.today,
  };
}

/** The order that is on its way, for the bar above the tabs. Only somebody who is signed in has one. The page of the orders shows it itself. */
export function useLive(): Live | null {
  const place = usePathname();
  const here = useHere();
  const me = useMe();
  const { number: large } = largeOrder.useNow();
  const isToday = place === "/";
  const { data } = useAsk(
    home,
    { query: here ? { market: here.market, near: here.near } : {} },
    { keep: true, when: Boolean(here && me) },
  );
  const orders = useAsk(
    listOrders,
    { query: {} },
    { keep: true, fresh: 15, when: Boolean(me && isToday && large) },
  );
  if (!me || place === "/orders") return null;
  const live = data?.live ?? null;
  if (!isToday || large === null || live?.number !== large) return live;
  const other = orders.data?.now.find((o) => o.number !== large);
  return other ? liveOf(other) : null;
}
