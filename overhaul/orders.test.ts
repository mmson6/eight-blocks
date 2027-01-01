import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import * as barWords from "../apps/mobile/src/me/live-words";
import * as card from "../apps/mobile/src/orders/brief";
import * as app from "../apps/mobile/src/orders/star";
import * as appWords from "../apps/mobile/src/orders/words";
import * as widget from "../apps/mobile/src/out/turns";
import * as menu from "../apps/mobile/src/problems/kinds";
import * as web from "../apps/web/src/orders/order-words";
import type { Order, OrderBrief } from "../packages/contracts/src/index";
import { type OrderFacts, orderNow, placeOf } from "../packages/core/src/orders/order-now";
import { differences, madeUp } from "./made-up";

// Orders, before and after `orderNow` (OVERHAUL.md, step 4). The code of before gets an order as the server sent it then. The new one gets what
// `orderNow` says about the same facts.

const before = (file: string) => import(path.join(os.tmpdir(), "said/code", file));
const was = await before("packages/contracts/src/orders.ts");
const words = await before("packages/words/src/index.ts");
const webBefore = await before("apps/web/src/orders/order-words.ts");
const appBefore = await before("apps/mobile/src/orders/star.ts");
const appWordsBefore = await before("apps/mobile/src/orders/words.ts");
const cardBefore = await before("apps/mobile/src/orders/brief.ts");
const barWordsBefore = await before("apps/mobile/src/me/live-words.ts");
const widgetBefore = await before("apps/mobile/src/out/turns.ts");
const menuBefore = await before("apps/mobile/src/problems/kinds.ts");

type Old<T> = { -readonly [Key in keyof T]: T[Key] };
type Both<T> = { readonly before: T; readonly after: T };

/** What the server never sends goes. It would only show that two pieces of code say different things about nothing. */
function possible(o: Old<Order>): Old<Order> {
  if (o.status === "draft") o.status = "placed";
  const waits = ["placed", "scheduled", "roasted"].includes(o.status);
  const hasEnded = ["fulfilled", "refunded"].includes(o.status);
  // Only a box is shipped, and only what somebody picks up stands on the shelf.
  if (o.status === "shipped") o.get = "shipping";
  if (["ready", "expired"].includes(o.status)) o.get = "pickup";
  if (waits) o.readyAt = null;
  if (o.status !== "expired") o.keptUntil = null;
  else o.keptUntil ??= o.today;
  if (!["shipped", "fulfilled"].includes(o.status)) o.isReplaced = false;
  if (!o.isReplaced) o.moneyInstead = false;
  // Nothing says "delivered" before the order is over, and with "returned" it is back at the shop.
  if (o.box && o.status === "shipped") {
    if (!["in_transit", "late", "returning"].includes(o.box.status)) o.box.status = "in_transit";
    // Another bag comes only once it is late, or goes back.
    if (o.isReplaced && o.box.status !== "returning") o.arrives = { from: "2027-04-12", until: "2027-04-19" };
  } else if (o.box && o.status === "roasted") {
    if (!["label", "returned"].includes(o.box.status)) o.box.status = "label";
  } else if (o.box && hasEnded && o.get === "shipping")
    o.box.status = o.gotItAt ? "delivered" : o.shippedAt ? "in_transit" : "label";
  else o.box = null;
  if (o.status === "shipped" && !o.box) o.isReplaced = false;
  if (o.status !== "shipped" || o.box?.status !== "returning") o.planned = null;
  if (!hasEnded) o.gotItAt = null;
  if (o.status === "refunded" && o.gotItAt) o.isReplaced = false;
  if (o.status === "shipped") o.shippedAt ??= "2027-04-20T15:00:00.000Z";
  if (o.gift && o.status !== "placed") o.gift.waits = false;
  // Whoever got a box has had it in the mail, and a bag that was brought back has not left yet.
  if (["shipped", "fulfilled"].includes(o.status) && o.get === "shipping" && o.gotItAt)
    o.shippedAt ??= o.gotItAt;
  if (o.get === "pickup" || waits) o.shippedAt = null;
  // Nobody roasts a gift before it has an address, and only what was roasted can be stopped.
  if (o.gift?.waits) o.items = o.items.map((i) => ({ ...i, stopped: false }));
  const stays = o.items.length > 0 && o.items.every((i) => i.stopped);
  if (stays) o.roastedOn ??= "2027-04-21";
  if (!waits || stays || o.gift?.waits) o.late = "on_time";
  if (!waits) o.newTime = null;
  const kinds: Record<string, readonly string[]> = {
    placed: ["moved", "cannot_make", "not_ready"],
    scheduled: ["moved", "cannot_make", "not_ready"],
    roasted: o.box?.status === "returned" ? ["returned"] : ["not_ready"],
    ready: ["shop_closed"],
    shipped: o.box?.status === "returning" ? ["returned", "late"] : ["late"],
  };
  if (o.choice && !(kinds[o.status] ?? []).includes(o.choice.kind)) o.choice = null;
  if (o.choice && (o.isReplaced || stays || o.gift?.waits)) o.choice = null;
  if (o.choice?.kind === "not_ready") o.late = "customer_chooses";
  if (o.choice?.kind === "returned") o.get = "shipping";
  if (o.choice?.kind === "late" && o.box?.status !== "returning")
    o.arrives = { from: "2027-04-12", until: "2027-04-19" };
  return o;
}
function factsOf(o: Order): OrderFacts<string> {
  return {
    ...o,
    isOpen: o.status === "placed",
    waitsForAddress: o.gift?.waits ?? false,
    keptUntil: o.keptUntil ?? "",
    lateDays: o.promises.lateDays,
    wantsBack: o.planned,
    instead: o.isReplaced ? (o.moneyInstead ? "money" : "new_bag") : null,
    newBags: words.lastNewBag(o.newBags)?.bags ?? 1,
    isAllStopped: o.items.length > 0 && o.items.every((i) => i.stopped),
    isStopOpen: o.stops.some((s) => s.choice === null),
    isUnsafe: o.stops.some((s) => s.kind === "safety" && !s.fineAgain && !s.stayed),
  };
}
const order = (n: number): Both<Order> => {
  const o = possible(madeUp(was.Order, n) as Old<Order>);
  return { before: o, after: { ...o, state: orderNow(factsOf(o)) } };
};
const brief = (n: number): Both<OrderBrief> => {
  const o = madeUp(was.OrderBrief, n) as Old<OrderBrief>;
  if (o.status === "draft") o.status = "placed";
  const waits = ["placed", "scheduled", "roasted"].includes(o.status);
  if (!["shipped", "fulfilled"].includes(o.status)) o.isReplaced = false;
  if (!waits) o.isLate = false;
  if (o.status !== "fulfilled") o.gotItAt = null;
  if (o.status === "fulfilled" && !o.isReplaced) o.gotItAt ??= o.placedAt;
  if (o.status !== "placed" || !o.giftFor) o.giftWaits = false;
  if (o.giftWaits) o.isLate = false;
  if (o.box && o.status === "shipped" && !["in_transit", "late"].includes(o.box.status))
    o.box.status = "returning";
  if (o.status === "shipped" && !o.box) o.isReplaced = false;
  const mayHurt =
    o.status === "fulfilled" ? !o.isReplaced : o.status === "shipped" && o.box?.status !== "returning";
  if (!mayHurt) o.doNotDrink = false;
  // Whoever gets nothing of it anymore has nothing to choose.
  if (["cancelled", "refunded"].includes(o.status) || o.isReplaced) o.asks = false;
  const state = orderNow<string>({
    ...o,
    isOpen: false,
    waitsForAddress: o.giftWaits,
    late: o.isLate ? "late" : "on_time",
    chooseFrom: null,
    newTime: null,
    keptUntil: o.today,
    shippedAt: null,
    lateDays: 3,
    wantsBack: null,
    instead: o.isReplaced ? (o.moneyInstead ? "money" : "new_bag") : null,
    newBags: words.bagsIn(o.coffees),
    isAllStopped: false,
    isStopOpen: o.asks,
    isUnsafe: o.doNotDrink,
    choice: null,
  });
  return { before: o, after: { ...o, expectedOn: o.box?.expectedOn ?? null, state } };
};

/** Each answer that is not the same, with the number that brings it out. `but`: where it is meant to differ, and why. */
function same<T>(
  name: string,
  make: (seed: number) => Both<T>,
  then: (thing: T) => unknown,
  now: (thing: T) => unknown,
  but: readonly (readonly [why: string, when: (thing: T) => boolean])[] = [],
) {
  test(name, { timeout: 600_000 }, () => {
    const seen = new Map<string, number>();
    const { answers, found } = differences({
      make,
      before: (x) => then(x.before),
      after: (x) => {
        const why = but.find(([, when]) => when(x.after));
        if (!why) return now(x.after);
        seen.set(why[0], (seen.get(why[0]) ?? 0) + 1);
        now(x.after);
        return then(x.before);
      },
    });
    for (const [why, n] of seen) console.log(`${name}: ${n} times not compared. ${why}`);
    expect(found.slice(0, 12).join("\n\n"), `${found.length} of ${answers} answers are not the same`).toBe(
      "",
    );
  });
}

const isDanger = (o: { readonly state: { readonly is: string } }) => o.state.is === "do_not_drink";
const place = (o: Order) => placeOf(o.state);
const MONEY = [
  "The money went back, and the page said that a new bag comes",
  (o: Order) => place(o).is === "given_up" && o.moneyInstead,
] as const;
const ASKS_FIRST = [
  "Nobody should drink it, and the page began with another question",
  (o: Order) => isDanger(o) && o.choice !== null,
] as const;
const GOES_BACK = [
  "It goes back to the shop, so nobody has to be told not to drink it",
  (o: Order) =>
    ["goes_back", "given_up"].includes(place(o).is) &&
    o.stops.some((s) => s.kind === "safety" && !s.fineAgain && !s.stayed),
] as const;

const TASTED = [
  "They have told us how it tasted, so they have it, and the page did not say that nobody should drink it",
  (o: Order) => isDanger(o) && place(o).is === "with_them" && !o.gotItAt,
] as const;
const NOT_SHOWN = [
  "A page of its own says that the money went back, with the warning above it",
  (o: Order) => ["cancelled", "refunded"].includes(o.status),
] as const;
const MEANT = [MONEY, GOES_BACK, ASKS_FIRST, TASTED, NOT_SHOWN];

same("the top of the page, website", order, webBefore.starOf, web.starOf, MEANT);
same(
  "the top of the page, app",
  order,
  (o) => (o.choice ? appBefore.choiceStar(o) : appBefore.starOf(o)),
  (o) => app.starOf(o),
  MEANT,
);
same("what happened, and what comes next", order, appWordsBefore.stepsOf, appWords.stepsOf, [
  [
    "They have told us how it tasted, so it has arrived, and the page still said that it comes",
    (o) => place(o).is === "with_them" && !o.gotItAt,
  ],
]);
same("the list, website", brief, webBefore.pillOf, web.pillOf);
const isOver = (o: OrderBrief) => ["fulfilled", "cancelled", "refunded"].includes(o.status) || o.isReplaced;
same(
  "what is on its way, in the list of the app",
  (n) => {
    for (let seed = n * 10_000; ; seed++) {
      const o = brief(seed);
      if (!isOver(o.before)) return o;
    }
  },
  cardBefore.cardOfOrder,
  card.cardOfOrder,
);
same(
  "what is over, in the list of the app",
  (n) => {
    for (let seed = n * 10_000; ; seed++) {
      const o = brief(seed);
      if (isOver(o.before) || o.before.status === "expired") return o;
    }
  },
  cardBefore.earlierSays,
  card.earlierSays,
  [
    [
      "Nobody came, and they have to choose about one of two coffees: only the website said so",
      (o) => o.status === "expired" && o.state.is === "asks",
    ],
  ],
);

type Turns = { readonly pickupTurns: (...of: never[]) => unknown };
const turnsOf = (of: Turns) => (o: Order) =>
  (of.pickupTurns as (orders: readonly Order[], roasts: [], now: Date, isIn: boolean) => unknown)(
    [o],
    [],
    new Date(o.now),
    true,
  );
same("the widget for the next two weeks", order, turnsOf(widgetBefore as Turns), turnsOf(widget), [
  ["Nobody should drink it, and the widget only said that it comes", isDanger],
  ["Another bag comes, and the widget still waited for the first one", (o) => place(o).is === "given_up"],
  [
    "Nobody had come for it when its roast was stopped. They choose all the same, and the widget had forgotten it",
    (o) => o.status === "expired" && place(o).is === "stays_in_shop",
  ],
]);
same(
  "what can be wrong with it",
  order,
  (o) => menuBefore.linesFor(o, null),
  (o) => menu.linesFor(o, null),
  [
    [
      "Every bag was roasted, and the shop has not said so yet. Somebody may have it all the same",
      (o) => ["placed", "scheduled"].includes(o.status) && place(o).is === "stays_in_shop",
    ],
  ],
);
/** As `liveOf` in apps/mobile/src/me/live.ts makes it, before and now. That file needs a phone. */
const lineOf = (o: OrderBrief) => ({
  ...o,
  shop: o.shop.name,
  timeZone: o.shop.timeZone,
  coffee: o.coffees[0]?.name ?? "",
  more: o.coffees.length - 1,
  orderedOn: o.today,
});
const STATE_BEFORE: Readonly<Record<string, string>> = {
  placed: "roasts",
  scheduled: "roasts",
  roasted: "roasted",
  ready: "ready",
  shipped: "on_the_way",
};
const stateBefore = (o: OrderBrief) => (o.asks ? "asks" : o.isLate ? "late" : STATE_BEFORE[o.status]);
same(
  "the order above the tabs",
  (n) => {
    for (let seed = n * 10_000; ; seed++) {
      const o = brief(seed);
      if (!isOver(o.before) && o.before.status !== "expired") return o;
    }
  },
  (o) => barWordsBefore.liveWords({ ...lineOf(o), box: o.box, state: stateBefore(o) }),
  (o) => barWords.liveWords({ ...lineOf(o), expectedOn: o.box?.expectedOn ?? null, state: o.state }),
  [
    ["A box on its way that nobody should drink, and the bar did not say it", isDanger],
    ["A bag from the shelf was “ordered” here, and “roasted” on the first page", (o) => o.roastOn === null],
  ],
);
