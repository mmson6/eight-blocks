import type { OrderOnPage } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  addressWasRight,
  answerChoice,
  buyItAgain,
  type CustomerStep,
  cancelOrder,
  changeOrder,
  chooseAfterStop,
  done,
  findOrder,
  getMyStop,
  getOrder,
  getPayments,
  getReport,
  getStop,
  getTalk,
  listOrders,
  listShopTalks,
  listTalks,
  lookAgain,
  lookAtProblem,
  type Order,
  type OrderBrief,
  payPostage,
  type Refund,
  reportProblem,
  sendPhoto,
  sendToFriend,
  turnedUp,
  wasItAllRight,
  writeAboutOrder,
  writeToUs,
} from "@eightblocks/contracts";
import {
  cents,
  giftOpenUntil,
  isGivenUp,
  isOwnTest,
  type MenuShop,
  promisesOf,
  Refused,
  roastedOnOf,
  walletShows,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { z } from "zod";
import type { Open } from "../open";
import { iso, isoOrNull, leftOutView, lookOf, photoOf, shopBrief } from "../views";
import { atWork } from "./work";

type Step = z.infer<typeof CustomerStep>;
const STEPS: readonly string[] = [
  "change",
  "cancel",
  "extend_hold",
  "ship_instead",
  "send_again",
  "pickup_instead",
  "say_got_it",
  "undo_got_it",
];

/** "Visa ending 6411" */
export const cardName = (card: { readonly brand: string; readonly last4: string } | null): string | null =>
  card && `${w.sentence(card.brand)} ending ${card.last4}`;

const refundView = (r: OrderOnPage["refunds"][number]): Refund => ({
  amountCents: r.amountCents,
  status: r.status,
  reason: r.reason,
  at: iso(r.at),
  statementBy: r.statementBy,
  otherWay: r.otherWay && { at: iso(r.otherWay.at), how: r.otherWay.how },
});

const shopOnOrder = (shop: MenuShop, now: Date) => ({
  ...shopBrief(shop, now),
  phone: shop.phone,
  at: shop.at,
  pickupNote: shop.pickupNote,
});

export function orderView(app: App, page: OrderOnPage): Order {
  const { order, payment, choice, box } = page;
  const { shop } = order;
  return {
    number: order.number,
    status: order.status,
    get: order.fulfillment,
    shop: shopOnOrder(shop, app.clock.now()),
    promises: promisesOf(shop.market),
    today: page.today,
    now: iso(app.clock.now()),
    allowed: page.allowed.filter((a): a is Step => STEPS.includes(a)),
    placedAt: iso(order.placedAt ?? app.clock.now()),
    roastOn: order.roastOn,
    roastedOn: roastedOnOf(order.items),
    roastedAt: isoOrNull(page.roastedAt),
    pickupFrom: isoOrNull(order.pickupFrom),
    readyAt: isoOrNull(page.readyAt),
    holdUntil: order.holdUntil,
    keptUntil: page.keptUntil,
    arrives: order.arrives,
    shippedAt: isoOrNull(page.shippedAt),
    gotItAt: isoOrNull(page.gotItAt),
    isReplaced: isReplaced(app, order),
    moneyInstead: isReplaced(app, order) && order.newBagIsOff === true,
    changeUntil: isoOrNull(order.changeUntil),
    late: page.late,
    chooseFrom: isoOrNull(page.chooseFrom),
    pickup: order.fulfillment === "pickup" ? { name: order.pickupName ?? "", code: page.code } : null,
    shipTo: order.shipTo,
    gift: order.gift && {
      to: order.gift.to,
      note: order.gift.note,
      waits: order.waitsForAddress ?? false,
      answeredBy: order.gift.answeredBy,
      asked: order.gift.asked && {
        email: order.gift.asked.email,
        answerBy: iso(giftOpenUntil(order, order.gift.asked.giveUpAt)),
        giveUpAt: iso(order.gift.asked.giveUpAt),
        bounced: order.gift.asked.bounced,
      },
    },
    items: order.items.map((i) => {
      const more = page.items.find((x) => x.id === i.id);
      const sold = more?.coffee?.status === "published" ? more.coffee : null;
      return {
        id: i.id,
        name: i.name,
        slug: sold?.slug ?? null,
        size: i.size,
        grams: i.grams,
        grind: i.grind,
        grinds: [...(more?.grinds ?? [i.grind])],
        quantity: i.quantity,
        cents: i.price * i.quantity,
        photo: photoOf(app, more?.coffee ?? null),
        look: lookOf(app, more?.coffee ?? null),
        roastedOn: i.roastedOn,
        best: more?.best ?? null,
        stopped: more?.stopped ?? false,
        isSetAside: more?.isSetAside ?? false,
      };
    }),
    without: leftOutView(order),
    money: {
      coffeeCents: order.coffee,
      discountCents: order.ours - order.points.cents,
      points: order.points.used,
      pointsCents: order.points.cents,
      shippingCents: order.shipping,
      taxCents: order.tax,
      totalCents: order.total,
    },
    payment: {
      checkoutId: payment.checkoutId,
      number: payment.number,
      totalCents: payment.totalCents,
      card: cardName(payment.card),
      withShops: [...payment.withShops],
    },
    box: box && { ...box, newsAt: isoOrNull(box.newsAt) },
    choice: choice && {
      kind: choice.kind,
      options: [...choice.options],
      withoutAnswer: choice.withoutAnswer,
      answerBy: iso(choice.answerBy),
      shopSays: choice.shopSays,
      coffees: [...choice.coffees],
      isPart: choice.isPart,
      isGone: choice.isGone,
      roastOn: choice.roastOn,
      pickupFrom: isoOrNull(choice.pickupFrom),
      wasOn: (choice.offers.from as Order["roastOn"]) ?? null,
      arrives: choice.arrives,
      swap: choice.offers.swapVariantId
        ? {
            name: choice.offers.swapName ?? "",
            differenceCents: Number(choice.offers.swapDifference ?? 0),
          }
        : null,
      fault:
        choice.offers.fault === "carrier" || choice.offers.fault === "address" ? choice.offers.fault : null,
      note: choice.offers.note || null,
      refundCents: choice.refundCents,
      holdUntil: choice.holdUntil,
    },
    refunds: page.refunds.map(refundView),
    problems: page.problems.map((p) => ({ ...p, at: iso(p.at) })),
    newBags: [...page.newBags],
    replaces: page.replaces,
    regular: page.regular,
    shipInstead: page.shipInstead,
    planned: page.planned,
    stops: [...page.stops],
    talkId: page.talkId,
    wallet: walletOf(app, page),
    newTime: page.newTime && { was: isoOrNull(page.newTime.was) },
    friend: page.friend && { since: iso(page.friend.since), email: page.friend.email },
    counterName: page.counterName,
    again: againView(page.again),
    askAbout: page.askAbout,
    isGuest: payment.isGuest,
    isTest: isOwnTest(order),
  };
}

/** With the money back it is refunded, and not only over. */
const isReplaced = (app: App, o: OrderOnPage["order"]): boolean =>
  o.neverLeft === true || (o.neverCame === true && o.status === "fulfilled") || isGivenUp(o, app.clock.now());

/** Which wallets can take it (App 5.10). */
function walletOf(app: App, { order, items }: OrderOnPage): Order["wallet"] {
  const { apple, google } = app.walletRoom.ready;
  // With one of two coffees they still come for the other one.
  const isStopped = items.every((i) => i.stopped);
  const { face } = walletShows(order, order.shop, isStopped, app.clock.now());
  return isOwnTest(order) || face.is === "over" || !(apple || google) ? null : { apple, google };
}

type Listed = Awaited<ReturnType<App["pages"]["orders"]["list"]>>["now"][number];
const againView = (wishes: OrderOnPage["again"]): Order["again"] =>
  wishes.map((a) => ({ ...a, grind: a.grind as "whole_bean", saw: a.saw && { ...a.saw } }));

const briefView = (
  app: App,
  { order, today, coffee, asks, isLate, again, box, doNotDrink }: Listed,
): OrderBrief => ({
  number: order.number,
  status: order.status,
  get: order.fulfillment,
  shop: {
    slug: order.shop.slug,
    name: order.shop.name,
    market: order.shop.market.slug,
    timeZone: order.shop.timeZone,
  },
  today,
  placedAt: iso(order.placedAt ?? app.clock.now()),
  gotItAt: order.status === "fulfilled" && !order.neverLeft ? iso(order.statusSince) : null,
  isReplaced: isReplaced(app, order),
  moneyInstead: isReplaced(app, order) && order.newBagIsOff === true,
  roastOn: order.roastOn,
  pickupFrom: isoOrNull(order.fulfillment === "pickup" ? order.pickupFrom : null),
  holdUntil: order.holdUntil,
  arrives: order.arrives,
  box,
  doNotDrink,
  coffees: order.items.map((i) => ({ name: i.name, quantity: i.quantity })),
  photo: photoOf(app, coffee),
  look: lookOf(app, coffee),
  totalCents: order.total,
  asks,
  isLate,
  again: againView(again),
  isNewBag: order.isNewBag ?? false,
  giftFor: order.gift?.to ?? null,
  // Nobody waits for an address anymore when the money went back.
  giftWaits: order.status === "placed" && (order.waitsForAddress ?? false),
  isTest: isOwnTest(order),
});

type StopOnPage = Awaited<ReturnType<App["pages"]["orders"]["stop"]>>;
const stopView = (app: App, s: StopOnPage) => ({
  id: s.id,
  kind: s.kind,
  shop: { ...shopBrief(s.shop, app.clock.now()), phone: s.shop.phone },
  coffee: s.coffee.name,
  photo: photoOf(app, s.coffee),
  look: lookOf(app, s.coffee),
  sizes: s.coffee.sizes.map((x) => x.label),
  roastedOn: s.roastedOn,
  message: s.message,
  toldAt: iso(s.toldAt),
  chooseBy: s.chooseBy,
  people: s.people,
  postedUntil: s.postedUntil,
  fineAgain: s.fineAgain,
});

type TalkOnPage = Awaited<ReturnType<App["pages"]["orders"]["talkAbout"]>>;
const talkView = (t: TalkOnPage) => ({
  ...t,
  lines: t.lines.map((l) => ({ ...l, at: iso(l.at) })),
  startedAt: iso(t.startedAt),
  solvedAt: isoOrNull(t.solvedAt),
  answerBy: isoOrNull(t.answerBy),
});

export function orderRoutes(open: Open, app: App) {
  const { orders } = app.pages;

  open(listOrders, async ({ me, query }) => {
    if (!me) throw new Refused("sign_in");
    const page = await orders.list({ kind: "user", userId: me.userId }, query.before ?? null);
    return {
      now: page.now.map((o) => briefView(app, o)),
      earlier: page.earlier.map((o) => briefView(app, o)),
      next: page.next,
    };
  });
  open(getOrder, async ({ who, params }) => orderView(app, await orders.one(who, params.number)));

  open(changeOrder, async ({ who, params, body }) => {
    await app.changeOrder(who, params.number, body);
    return done;
  });
  open(cancelOrder, async ({ who, params }) => {
    const { amount } = await app.cancelOrder(who, params.number);
    return { refundCents: amount };
  });
  open(answerChoice, async ({ who, params, body }) => {
    await app.answerChoice(who, params.number, body);
    return done;
  });
  open(addressWasRight, async ({ who, params }) => ({
    right: await app.addressWasRight(who, params.number),
  }));
  open(payPostage, async ({ who, me, params, body }) => {
    const answer = await app.payPostage(who, {
      number: params.number,
      address: body.address,
      payer: me?.userId ?? null,
      cardToken: body.cardToken,
      total: cents(body.totalCents),
      returnUrl: `${app.config.webUrl}/orders/${params.number}`,
    });
    if (answer.status === "declined") return { ...answer, because: answer.because as "ask_the_bank" };
    return answer;
  });
  open(sendToFriend, async ({ who, params, body }) => {
    await app.sendToFriend(who, params.number, body.email);
    return done;
  });
  open(buyItAgain, async ({ who, params, body }) => {
    await app.buyItAgain(who, params.number, {
      itemId: body.item,
      again: body.again,
      because: body.because ?? null,
      note: body.note ?? null,
    });
    return done;
  });
  open(findOrder, async ({ body }) => {
    await app.findOrders(body.email);
    return done;
  });

  // ---- When something is wrong ----------------------------------------------------------------------

  open(lookAtProblem, async ({ who, params, query }) => {
    const p = await app.lookAtProblem(who, params.number, query.kind, query.item ?? null);
    return {
      kind: p.kind,
      possible: p.possible,
      until: p.until,
      photo: p.photo,
      refunds: [...p.refunds],
      newBag: p.newBag && { ...p.newBag, pickupFrom: iso(p.newBag.pickupFrom) },
      best: p.best,
      tasteRefundOn: p.tasteRefundOn,
      personAnswersBy: isoOrNull(p.personAnswersBy),
    };
  });
  open(sendPhoto, async ({ who, params, request }) => {
    // Only somebody who may see the order may send a picture for it.
    await orders.one(who, params.number);
    if (!Buffer.isBuffer(request.body)) throw new Refused("invalid_request", { field: "photo" });
    const { id, url } = await app.sendPicture(who, "problem", new Uint8Array(request.body));
    return { id, url };
  });
  open(reportProblem, async ({ who, params, body }) =>
    app.reportProblem(who, params.number, {
      kind: body.kind,
      itemId: body.item ?? null,
      bags: body.bags,
      wants: body.wants ?? null,
      note: body.note ?? null,
      uploads: body.photos,
      answers: body.answers,
      phone: body.phone ?? null,
    }),
  );
  open(getReport, async ({ who, params }) => {
    const { order: _, today: __, ...r } = await orders.report(who, params.number, params.id);
    return {
      ...r,
      at: iso(r.at),
      decidedAt: isoOrNull(r.decidedAt),
      answerBy: isoOrNull(r.answerBy),
      shopAnswersBy: isoOrNull(r.shopAnswersBy),
      newBag: r.newBag && { ...r.newBag, pickupFrom: isoOrNull(r.newBag.pickupFrom) },
      refund: r.refund && refundView(r.refund),
    };
  });
  open(lookAgain, async ({ who, params, body }) => {
    await orders.report(who, params.number, params.id);
    await app.lookAgain(who, params.id, { note: body.note, uploads: body.photos });
    return done;
  });
  open(turnedUp, async ({ who, params }) => {
    await orders.report(who, params.number, params.id);
    await app.turnedUp(who, params.id);
    return done;
  });
  open(getPayments, async ({ who, params }) => {
    const p = await orders.payments(who, params.number);
    // Looked up at the payment company while they wait. If it is silent, we show what we know.
    const tries = p.paymentId ? await app.payments.tries(p.paymentId).catch(() => null) : [];
    return {
      card: cardName(p.card),
      totalCents: p.totalCents,
      timeZone: p.timeZone,
      today: p.today,
      tries: (tries ?? (p.paidAt ? [{ at: p.paidAt, amount: cents(p.totalCents), paid: true }] : [])).map(
        (t) => ({
          at: iso(t.at),
          amountCents: t.amount,
          paid: t.paid,
        }),
      ),
      refunds: p.refunds.map(refundView),
      discounts: p.discounts,
    };
  });

  // ---- A roast that was stopped ---------------------------------------------------------------------

  open(getStop, async ({ who, params }) => stopView(app, await orders.stop(who, params.id)));
  open(getMyStop, async ({ who, params }) => {
    const mine = await orders.myStop(who, params.number, params.id);
    return {
      ...stopView(app, mine.stop),
      refundCents: mine.refundCents,
      card: cardName(mine.card),
      newBag: mine.newBag && { ...mine.newBag, pickupFrom: iso(mine.newBag.pickupFrom) },
      choice: mine.choice,
    };
  });
  open(chooseAfterStop, async ({ who, params, body }) => ({
    got: await app.chooseAfterStop(who, params.number, params.id, body.option),
  }));

  // ---- Talking with us ------------------------------------------------------------------------------

  open(getTalk, async ({ who, params }) => talkView(await orders.talkAbout(who, params.number)));
  open(listTalks, async ({ me }) => {
    if (!me) throw new Refused("sign_in");
    const talks = await orders.talks({ kind: "user", userId: me.userId });
    return { talks: talks.map(talkView) };
  });
  open(listShopTalks, async (call) => {
    const { at, member } = atWork(call);
    const talks = await orders.shopTalks({ kind: "user", userId: member.userId }, at.shopId);
    return { talks: talks.map(talkView) };
  });
  open(writeAboutOrder, async ({ who, params, body }) => {
    await app.writeToUs(who, {
      body: body.body,
      orderNumber: params.number,
      talkId: null,
      email: null,
      about: null,
    });
    return done;
  });
  open(writeToUs, async ({ who, body }) => {
    await app.writeToUs(who, {
      body: body.body,
      email: body.email ?? null,
      about: body.about ?? null,
      talkId: body.talkId ?? null,
      orderNumber: null,
      shop: body.shop ?? null,
    });
    return done;
  });
  open(wasItAllRight, async ({ who, params, body }) => {
    const about = body.report
      ? { number: params.number, reportId: body.report }
      : { talkId: (await orders.talkAbout(who, params.number)).id };
    await app.wasItAllRight(who, about, body.yes, body.note ?? null);
    return done;
  });
}
