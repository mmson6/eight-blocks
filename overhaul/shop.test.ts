import { createElement } from "react";
import * as done from "../apps/roasters/src/orders/done-says";
import * as people from "../apps/roasters/src/orders/people";
import * as stands from "../apps/roasters/src/orders/stands-at";
import type { LineHere } from "../apps/roasters/src/taps/after";
import * as line from "../apps/web/src/work/line-words";
import * as where from "../apps/web/src/work/where";
import type { ShopOrder, WorkLine } from "../packages/contracts/src/index";
import { orderNow, placeOf } from "../packages/core/src/orders/order-now";
import * as words from "../packages/words/src/index";
import { type Both, before, facts, same, TODAY, text } from "./compare";
import { madeUp } from "./made-up";

// What a shop reads about an order, before and after `orderNow`: on the website and in the app for roasteries.

const was = await before("packages/contracts/src/work.ts");
const wordsBefore = await before("packages/words/src/index.ts");
const lineBefore = await before("apps/web/src/work/line-words.ts");
const whereBefore = await before("apps/web/src/work/where.tsx");
const _pageBefore = await before("apps/web/src/work/order.tsx");
const doneBefore = await before("apps/roasters/src/orders/done-says.ts");
const peopleBefore = await before("apps/roasters/src/orders/people.ts");
const standsBefore = await before("apps/roasters/src/orders/stands-at.ts");

// biome-ignore lint/suspicious/noExplicitAny: a thing of before has no type here.
type Was = any;
const ZONE = "America/Chicago";
const WAITS = ["placed", "scheduled", "roasted"];
// ---- One line of a list ----

const lineOf = (n: number): Both<WorkLine> => {
  const o: Was = madeUp(was.WorkLine, n);
  if (o.status === "draft") o.status = "placed";
  if (o.status === "shipped") o.get = "shipping";
  if (["ready", "expired"].includes(o.status)) o.get = "pickup";
  // A box that came back, and nobody has said yet what they want.
  const isBack = o.cameBack && o.status === "roasted" && o.get === "shipping";
  o.cameBack = isBack;
  // They have said it: it goes out again, or it waits at the counter.
  const chosen =
    !isBack && o.status === "roasted" && n % 5 === 0 ? (o.get === "pickup" ? "pick_up" : "ship") : null;
  if (!["placed"].includes(o.status)) o.gift = o.gift && "ready";
  if (o.status !== "fulfilled") o.neverLeft = false;
  if (!o.neverLeft) o.moneyInstead = false;
  if (o.status !== "shipped") o.box = null;
  else if (o.box && !["in_transit", "late", "returning"].includes(o.box.status)) o.box.status = "in_transit";
  if (o.neverLeft) o.handed = null;
  const live = [...WAITS, "ready", "shipped"].includes(o.status);
  if (!live || o.gift === "waits") o.asks = false;
  // Nothing of a gift without an address is roasted yet, and only what was roasted can be stopped.
  if (o.gift === "waits") o.stays = o.stopped = false;
  // Only what the shop still has. The server says it of a bag that has left, too, and no page reads it there.
  if (o.stays) o.stopped = true;
  const state = orderNow<string>(
    facts({
      status: o.status,
      get: o.get,
      waitsForAddress: o.gift === "waits",
      roastOn: o.roastOn,
      holdUntil: o.holdUntil,
      arrives: o.arrives,
      gotItAt: o.status === "fulfilled" && !o.neverLeft ? "2027-04-21T15:00:00.000Z" : null,
      box: o.box ?? (isBack || chosen ? { status: "returned", expectedOn: null } : null),
      wantsBack: chosen,
      instead: o.neverLeft ? (o.moneyInstead ? "money" : "new_bag") : null,
      isAllStopped: o.stays,
      isStopOpen: o.stopped && n % 3 === 0,
      choice: o.asks ? { kind: isBack ? "returned" : "moved", withoutAnswer: "refund", isPart: false } : null,
    }),
  );
  return { before: o, after: { ...o, isGift: o.gift !== null, state } };
};
same(
  "one line, website",
  lineOf,
  (o) => lineBefore.standOf(o, TODAY),
  (o) => line.standOf(o, TODAY),
);
same(
  "one line of the day, app",
  lineOf,
  (o) => doneBefore.doneSays(o, ZONE, TODAY),
  (o) => done.doneSays(o, ZONE, TODAY),
  [
    [
      "Nobody came for it, and its roast was stopped: that says more. Its page says the same",
      (o) => placeOf(o.state).is === "stays_in_shop",
    ],
  ],
);
same(
  "one word about a bag, app",
  lineOf,
  (o) => peopleBefore.badgeOf(o, TODAY),
  (o) => people.badgeOf(o as LineHere, TODAY),
  [
    [
      "A bag that left before its roast was stopped: it is not one that stays",
      (o) => (o as Was).stays && !["in_the_shop", "stays_in_shop"].includes(placeOf(o.state).is),
    ],
    [
      "One of two coffees was stopped, and they have to choose: now it says so",
      (o) => o.state.is === "asks" && o.state.about === "stop",
    ],
  ],
);

// ---- The page of one order ----

const orderOf = (n: number): Both<ShopOrder> => {
  const o: Was = madeUp(was.ShopOrder, n);
  if (o.status === "draft") o.status = "placed";
  const waits = WAITS.includes(o.status);
  if (o.status === "shipped") o.get = "shipping";
  if (["ready", "expired"].includes(o.status)) o.get = "pickup";
  if (o.status !== "expired") o.keptUntil = null;
  else o.keptUntil ??= TODAY;
  if (o.gift && o.status !== "placed") o.gift.waits = false;
  if (o.gift?.waits) o.get = "shipping";
  if (!["shipped", "fulfilled"].includes(o.status)) o.isReplaced = false;
  if (o.status === "shipped" && !o.box) o.isReplaced = false;
  if (!o.isReplaced) o.moneyInstead = false;
  if (o.box) {
    if (o.status === "shipped") {
      if (!["in_transit", "late", "returning"].includes(o.box.status)) o.box.status = "in_transit";
      // Another bag comes only once it is late, or goes back.
      if (o.isReplaced && o.box.status !== "returning")
        o.arrives = { from: "2027-04-12", until: "2027-04-19" };
    } else if (o.status === "roasted") {
      if (!["label", "returned"].includes(o.box.status)) o.box.status = "label";
      if (o.get === "pickup") o.box.status = "returned";
    } else if (waits) o.box = null;
    else if (o.status === "fulfilled" && o.get === "shipping") o.box.status = "delivered";
  }
  if (o.get === "pickup" && o.status !== "roasted") o.box = null;
  const isBack = o.box?.status === "returned" && o.status === "roasted";
  // Why they never had it: we believed them. Otherwise it never left.
  const kind = o.get === "pickup" ? "given_to_someone_else" : "not_here";
  o.problems =
    o.isReplaced && o.status === "fulfilled" && n % 2 ? [{ id: "1", kind, status: "approved" }] : [];
  if (o.problems.length > 0) o.history = o.history.filter((h: Was) => h.what !== "got_it");
  const kinds: Record<string, readonly string[]> = {
    placed: ["moved", "cannot_make", "not_ready"],
    scheduled: ["moved", "cannot_make", "not_ready"],
    roasted: isBack ? ["returned"] : ["not_ready"],
    ready: ["shop_closed"],
    shipped: o.box?.status === "returning" ? ["returned", "late"] : ["late"],
  };
  const stays = o.items.length > 0 && o.items.every((i: Was) => i.stopped);
  if (o.asks && !(kinds[o.status] ?? []).includes(o.asks.kind)) o.asks = null;
  if (o.asks && (o.isReplaced || stays || o.gift?.waits)) o.asks = null;
  if (o.asks)
    o.asks.chosen = o.asks.chosen && (o.asks.kind === "returned" ? (n % 3 ? "ship" : "pick_up") : "wait");
  if (o.gift?.waits) o.items = o.items.map((i: Was) => ({ ...i, stopped: false }));
  if (o.stop && !o.items.some((i: Was) => i.stopped)) o.stop = null;
  // With an answer about all of its bags it is over, if the mail does not have it.
  if (o.stop && o.items.every((i: Was) => i.stopped) && !["shipped", "fulfilled"].includes(o.status))
    o.stop.choice = null;
  const chosen = o.asks?.kind === "returned" ? o.asks.chosen : null;
  const state = orderNow<string>(
    facts({
      status: o.status,
      get: o.get,
      waitsForAddress: o.gift?.waits ?? false,
      roastOn: o.roastOn,
      holdUntil: o.holdUntil,
      keptUntil: o.keptUntil ?? TODAY,
      newTime: o.newTime ? { was: null } : null,
      arrives: o.arrives,
      box: o.box && {
        status: o.box.status === "buying" ? "label" : o.box.status,
        expectedOn: o.box.expectedOn,
      },
      wantsBack: chosen ?? (o.get === "pickup" && isBack ? "pick_up" : null),
      gotItAt:
        o.status === "fulfilled" && (!o.isReplaced || o.problems.length > 0)
          ? "2027-04-21T15:00:00.000Z"
          : null,
      instead: o.isReplaced ? (o.moneyInstead ? "money" : "new_bag") : null,
      isAllStopped: o.items.length > 0 && o.items.every((i: Was) => i.stopped),
      isStopOpen: o.stop?.told && o.stop.choice === null,
      isUnsafe: n % 7 === 0,
      choice: o.asks &&
        o.asks.chosen === null && { kind: o.asks.kind, withoutAnswer: o.asks.withoutAnswer, isPart: false },
    }),
  );
  const { asks } = o;
  return { before: o, after: { ...o, asks: asks?.chosen === null ? asks : null, state } };
};
const place = (o: ShopOrder) => placeOf(o.state);
const WORK = {
  slug: "blue-door",
  name: "Blue Door Roasters",
  timeZone: ZONE,
  role: "owner",
  today: TODAY,
} as Was;
const WhereBefore = whereBefore.WhereItStands;
same(
  "where it stands, website",
  orderOf,
  (o) => text(createElement(WhereBefore, { work: WORK, order: o })),
  (o) => text(createElement(where.WhereItStands, { work: WORK, order: o })),
);
same(
  "where it stands, app",
  orderOf,
  (o) => standsBefore.standsAt(o, ZONE),
  (o) => stands.standsAt(o, ZONE),
);
same(
  "its story, and what comes next",
  orderOf,
  (o) => wordsBefore.shopHistory(o, ZONE),
  (o) => words.shopHistory(o, ZONE),
  [
    [
      "Nobody had come for it when its roast was stopped. They choose all the same, and its story had ended",
      (o) => (o as Was).status === "expired" && place(o).is === "stays_in_shop",
    ],
  ],
);
same("what they get in its place", orderOf, wordsBefore.theyGet, words.theyGet);
