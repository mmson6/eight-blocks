import {
  getOrder,
  getShelf,
  home,
  listFollowing,
  listOrders,
  type Order,
  type RoastLine,
  type ShelfBag,
  whoAmI,
} from "@eightblocks/contracts";
import { answerOf, onAnswers } from "@eightblocks/phone/api/query";
import { isBrowser } from "@eightblocks/phone/look/os";
import { keptValue } from "@eightblocks/phone/platform/kept-value";
import { now, zoneHere } from "@eightblocks/phone/platform/now";
import * as w from "@eightblocks/words";
import { useEffect } from "react";
import { AppState } from "react-native";
import type { Area } from "../me/visitor";
import { outside } from "../platform/outside";
import type { Found } from "../platform/outside.types";
import { iconMenu } from "./icon-menu";
import { opens } from "./opens";
import { keptPicture } from "./pictures";
import { sayings } from "./sayings";
import { type CardSays, pickupTurns, roastTurns, shelfTurns, type Turn } from "./turns";
import { widgets } from "./widgets";

// What our app leaves on the phone when it is closed: the widgets, the menu behind the icon, the search of the phone, and what Siri says
// (App 9.7 to 9.13). It is written anew each time the app opens, when something in it changes, and when our server wakes it.

/** So many orders fit into two weeks. */
const MOST = 4;

interface Facts {
  readonly isIn: boolean;
  readonly orders: readonly Order[];
  readonly bags: readonly ShelfBag[];
  readonly zone: string;
  readonly roasts: readonly RoastLine[];
  readonly follows: readonly string[];
}

/** Asks for what is older than this, and takes the rest from the phone. */
async function facts(seconds: number): Promise<Facts> {
  const me = await answerOf(whoAmI, {}, seconds);
  const isIn = me.me !== null;
  const area = keptValue<Area>("area");
  const start = await answerOf(
    home,
    { query: area ? { market: area.market, near: area.slug } : {} },
    seconds,
  );
  const [list, shelf, follows] = isIn
    ? await Promise.all([
        answerOf(listOrders, { query: {} }, seconds),
        answerOf(getShelf, {}, seconds),
        answerOf(listFollowing, {}, 3600),
      ])
    : [null, null, null];
  const numbers = (list?.now ?? []).slice(0, MOST).map((o) => o.number);
  return {
    isIn,
    orders: await Promise.all(numbers.map((number) => answerOf(getOrder, { params: { number } }, seconds))),
    bags: shelf?.bags ?? [],
    zone: shelf?.timeZone ?? start.roasts[0]?.timeZone ?? zoneHere(),
    roasts: start.roasts,
    follows: follows?.shops.map((s) => s.slug) ?? [],
  };
}

/** A widget opens a page by its whole address, and shows only a picture that lies on the phone. */
const ready = (turns: readonly Turn<CardSays>[]): Promise<Turn<CardSays>[]> =>
  Promise.all(
    turns.map(async ({ from, says }) => ({
      from,
      says: { ...says, opens: opens(says.opens), bag: says.bag && (await keptPicture(says.bag)) },
    })),
  );

let isAtWork = false;
/** Writes all of it. `seconds`: so old an answer may be. */
export async function bringOutside(seconds = 60): Promise<void> {
  if (isBrowser || isAtWork) return;
  isAtWork = true;
  try {
    const f = await facts(seconds);
    const at = now();
    const [pickup, roast] = [
      await ready(pickupTurns(f.orders, f.roasts, at, f.isIn)),
      await ready(roastTurns(f.roasts, f.follows, at, f.isIn)),
    ];
    const shelf = shelfTurns(f.bags, at, f.zone, f.isIn).map(({ from, says }) => ({
      from,
      says: { ...says, opens: opens(says.opens) },
    }));
    widgets.pickup(pickup);
    widgets.roast(roast);
    widgets.shelf(shelf);
    outside.wakeWidgets([...pickup, ...roast, ...shelf].map((t) => t.from));
    outside.setSayings(sayings(f.orders, at, f.isIn));
    outside.toSearch(await foundIn(f));
    await iconMenu(f.orders, f.bags);
  } finally {
    isAtWork = false;
  }
}

/** "Guji Hambela, on your shelf", "Order EB-1042" (App 9.13). */
async function foundIn(f: Facts): Promise<Found[]> {
  const bags = f.bags.map(async (b) => ({
    opens: opens(`/shelf/${encodeURIComponent(b.id)}`),
    title: `${w.shortCoffee(b.name)}, on your shelf`,
    text: `Day ${b.daysOld}, from ${b.roaster}`,
    picture: b.look.bag ? await keptPicture(b.look.bag) : "",
  }));
  const orders = f.orders.map(async (o) => ({
    opens: opens(`/orders/${o.number}`),
    title: `Order ${o.number}`,
    text: `${w.list(o.items.map((i) => w.shortCoffee(i.name)))} from ${w.shortShop(o.shop.name)}`,
    picture: o.items[0]?.look.bag ? await keptPicture(o.items[0].look.bag) : "",
  }));
  return Promise.all([...bags, ...orders]);
}

/** They signed out: nothing of theirs stays on a screen that anybody can see. */
export async function clearOutside(): Promise<void> {
  if (isBrowser) return;
  const at = now();
  widgets.pickup(await ready(pickupTurns([], [], at, false)));
  widgets.roast(await ready(roastTurns([], [], at, false)));
  widgets.shelf(
    shelfTurns([], at, zoneHere(), false).map((t) => ({
      ...t,
      says: { ...t.says, opens: opens(t.says.opens) },
    })),
  );
  outside.setSayings(sayings([], at, false));
  outside.toSearch([]);
  await iconMenu([], []);
  await outside.keepOnly([]);
}

/** Something that stands outside has a new answer. A few of them come together, and are written once. */
const ABOUT = new Set<string>([listOrders.id, getOrder.id, getShelf.id, listFollowing.id, home.id]);
const TOGETHER = 3_000;

/** Stands once in the app. */
export function useOutsideIsRight(): void {
  useEffect(() => {
    if (isBrowser) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void bringOutside(600).catch(() => undefined), TOGETHER);
    };
    void bringOutside().catch(() => undefined);
    const app = AppState.addEventListener("change", (state) => {
      if (state === "active") void bringOutside().catch(() => undefined);
    });
    const answers = onAnswers((id) => {
      if (ABOUT.has(id) && !isAtWork) soon();
    });
    return () => {
      clearTimeout(timer);
      app.remove();
      answers();
    };
  }, []);
}
