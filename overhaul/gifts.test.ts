import { createElement } from "react";
import { GiftForThem } from "../apps/web/src/gifts/gift-page";
import type { GiftPage } from "../packages/contracts/src/index";
import { type GiftNow, giftNow } from "../packages/core/src/orders/gift-now";
import { type OrderFacts, orderNow } from "../packages/core/src/orders/order-now";
import { type Both, before, facts, same, TODAY, text } from "./compare";
import { madeUp } from "./made-up";

// The page of whoever gets a gift, before and after `orderNow`. Before, its reader decided by itself where the gift was: `stateBefore` is that code.

const was = await before("packages/contracts/src/friends.ts");
const pageBefore = await before("apps/web/src/gifts/gift-page.tsx");
// biome-ignore lint/suspicious/noExplicitAny: a thing of before has no type here.
type Was = any;
type Facts = OrderFacts<string>;

/** As `whereIs` in read/gift.ts was. */
function stateBefore(o: Facts): string {
  const box = o.box?.status ?? null;
  const hasLeft = box !== null && box !== "label";
  const isOver = ["cancelled", "refunded", "fulfilled"].includes(o.status);
  const waitsForAnswer = o.choice !== null && ["cannot_make", "returned"].includes(o.choice.kind);
  if (o.gotItAt) return o.instead ? "over" : "there";
  if (o.status === "shipped" || (isOver && hasLeft)) {
    if (box === "returning" || box === "returned") return isOver ? "over" : "back";
    return box === "delivered" ? "there" : "on_the_way";
  }
  if (isOver) return "over";
  if (o.waitsForAddress) return "asks";
  if (!o.isAllStopped && !waitsForAnswer) return "answered";
  return box === "returned" ? "back" : "held";
}
const one = <T>(of: readonly T[], n: number): T => of[n % of.length] as T;
/** An order that can be: a gift goes by mail, and only whoever gives it picks it up, once the mail has brought it back. */
function bag(seed: number, isFirst: boolean): Facts {
  const n = Math.imul(seed + 1, 2654435761) >>> 3;
  const status = one(
    ["placed", "scheduled", "roasted", "shipped", "fulfilled", "cancelled", "refunded"] as const,
    n,
  );
  const r = Math.floor(n / 7);
  const arrives = one(
    [
      { from: "2027-04-22", until: "2027-04-24" },
      { from: "2027-04-14", until: "2027-04-19" },
      { from: "2027-04-21", until: "2027-04-23" },
    ],
    Math.floor(r / 5),
  );
  const expectedOn = one([null, "2027-04-20", "2027-04-22", "2027-04-25"], Math.floor(r / 15));
  const isAllStopped = Math.floor(r / 60) % 6 === 0;
  const box =
    status === "shipped"
      ? one(["in_transit", "late", "returning"] as const, r)
      : status === "roasted"
        ? one([null, "label", "returned"] as const, r)
        : status === "fulfilled" || status === "refunded"
          ? one([null, "label", "in_transit", "delivered", "returning", "returned"] as const, r)
          : null;
  const isBack = status === "roasted" && box === "returned";
  const isFetched = isBack && Math.floor(r / 400) % 4 === 0;
  const gotItAt = status === "fulfilled" && box === "delivered" ? "2027-04-21T15:00:00.000Z" : null;
  const never = status === "fulfilled" && (!gotItAt || Math.floor(r / 700) % 3 === 0);
  const waitsForAddress = isFirst && status === "placed" && Math.floor(r / 900) % 2 === 0;
  const asks =
    waitsForAddress || (isAllStopped && status !== "shipped")
      ? null
      : isBack && !isFetched
        ? { kind: "returned" as const, withoutAnswer: "pick_up", isPart: false }
        : ["placed", "scheduled"].includes(status) && Math.floor(r / 1100) % 3 === 0
          ? { kind: "cannot_make" as const, withoutAnswer: "refund", isPart: false }
          : null;
  return facts({
    status,
    get: isFetched ? "pickup" : "shipping",
    waitsForAddress,
    roastOn: "2027-04-20",
    arrives,
    box: box && { status: box, expectedOn },
    wantsBack: isFetched ? "pick_up" : null,
    shippedAt: box && box !== "label" ? "2027-04-20T22:00:00.000Z" : null,
    gotItAt,
    instead: never ? "new_bag" : null,
    isAllStopped: isAllStopped && !waitsForAddress,
    isStopOpen: isAllStopped,
    isUnsafe: Math.floor(r / 1300) % 5 === 0,
    choice: asks,
  });
}
const SAFETY = "00000000-0000-4000-8000-000000000001";
const pageOf = (n: number): Both<GiftPage> => {
  const g: Was = madeUp(was.lookAtGift.answer, n);
  const first = bag(n, true);
  const again = n % 3 === 0 ? bag(n * 7 + 5, false) : null;
  const order = again ?? first;
  const state = stateBefore(order);
  const firstState = stateBefore(first);
  const why = one(["late", "never_came", "roast", "not_right"] as const, n);
  const shared = {
    ...g,
    note: g.note,
    arrives: order.arrives,
    today: TODAY,
    mayChange: g.mayChange && !again && first.status === "placed",
    tracking: order.box && order.box.status !== "label" ? "9400" : null,
    expected: order.box?.expectedOn ?? null,
    isBack: order.box?.status === "returned",
  };
  return {
    before: {
      ...shared,
      state,
      doNotDrink: isWarned(again && state !== "there" ? first : order) ? SAFETY : null,
      isNewBag: again !== null,
      first: again && { why, state: firstState },
      box: order.box,
      byHand: order.get === "pickup",
    },
    after: {
      ...shared,
      state: nowOf(first, again),
      stop: SAFETY,
      first: again && { why, state: giftNow({ state: orderNow(first), get: first.get }) },
    },
  } as Both<GiftPage>;
};
const nowOf = (first: Facts, again: Facts | null): GiftNow =>
  giftNow({ state: orderNow(first), get: first.get }, again && { state: orderNow(again), get: again.get });
const isWarned = (o: Facts) => o.isUnsafe && ["there", "on_the_way"].includes(stateBefore(o));

const Before = pageBefore.GiftForThem;
same(
  "the page of a gift",
  pageOf,
  (g) => text(createElement(Before, { gift: g, token: "t" })),
  (g) => text(createElement(GiftForThem, { gift: g, token: "t" })),
  [
    [
      "USPS had named an earlier day, and that one is over: our own days count again",
      (g) =>
        g.state.is === "on_its_way" &&
        g.state.due === null &&
        ((g as Was).expected === "2027-04-20" || (g as Was).expected === null),
    ],
    [
      "Nobody should drink the other bag that comes for it: the page did not warn of that one, or said that one more comes",
      (g) => g.state.is === "do_not_drink" && !g.state.another && g.first !== null,
    ],
    [
      "It is back, and whoever gave it picks it up: nobody has to follow the box anymore",
      (g) => g.state.is === "giver_picks_it_up",
    ],
    [
      "The mail brought it back, and its roast was stopped as well: now the stop goes first",
      (g) => g.state.is === "held" && (g as Was).isBack,
    ],
  ],
);
