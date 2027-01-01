import type { App } from "@eightblocks/backend";
import {
  askLater,
  askToCollect,
  atCounter,
  boxDamaged,
  cancelLabel,
  cannotMake,
  done,
  fromShelf,
  getShopOrder,
  handOver,
  handOverMany,
  hideName,
  listBoxes,
  listShopOrders,
  lookAtCode,
  markReady,
  printLabels,
  type ShopOrder,
  sayNewTime,
  takeOffShelf,
  undoHandOver,
  writeToCustomer,
} from "@eightblocks/contracts";
import { codeNow, isDevice, isOwnTest, plainDate, Refused, roastedOnOf } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Open } from "../open";
import { iso, isoOrNull, leftOutView, photoOf, sent } from "../views";
import { atWork } from "./work";
import { coffeesIn, itemsOf, lineOf, nameOn, townOf, typedName } from "./work-lines";

// The orders of a shop: its list, one of them, the counter, and the boxes (Web 7.6 to 7.12).

export function workOrderRoutes(open: Open, app: App) {
  const { work } = app.pages;

  const lineView = lineOf(app);

  open(listShopOrders, async (call) => {
    const { at } = atWork(call);
    const { show, q, before } = call.query;
    const page = await work.orders(at, { show, q: q || null, before: before ?? null });
    return {
      counts: page.counts,
      orders: page.lines.map(lineView),
      cafes: sent(page.cafes),
      next: page.next,
    };
  });

  open(lookAtCode, async (call) => {
    const { at } = atWork(call);
    const { code, number } = call.body;
    const found = await work.codeFound(at, { code, number: number ?? null });
    return {
      found: found.map((l) => {
        const { order: o, handed } = l;
        const isOurs = o.shop.id === at.shopId;
        return {
          state: isOurs ? codeNow(l.state, o.fulfillment) : "elsewhere",
          number: isOurs ? o.number : null,
          name: w.shortName(o.counterName),
          coffees: coffeesIn(o),
          shop: isOurs ? null : { name: o.shop.name, town: o.shop.town },
          at: isoOrNull(isOurs ? (handed?.at ?? null) : null),
          by: isOurs ? (handed?.by ?? null) : null,
          roastOn: o.roastOn,
          pickupFrom: isoOrNull(o.pickupFrom),
        } as const;
      }),
    };
  });

  open(getShopOrder, async (call): Promise<ShopOrder> => {
    const { at } = atWork(call);
    const o = await work.order(at, call.params.number);
    const { order } = o;
    const own = order.acquisition === "roastery";
    // Whoever paid. An insult is not repeated here either.
    const payer = order.pickupName ? order.counterName : o.name;
    return {
      number: order.number,
      state: sent(o.state),
      get: order.fulfillment,
      today: o.today,
      now: iso(o.now),
      name: o.name,
      can: o.can as ShopOrder["can"],
      needsCode: o.needsCode,
      undoUntil: isoOrNull(o.undoUntil),
      placedAt: iso(order.placedAt ?? o.now),
      roastOn: order.roastOn,
      roastedOn: roastedOnOf(order.items),
      pickupFrom: isoOrNull(order.pickupFrom),
      readyAt: isoOrNull(o.readyAt),
      holdUntil: order.holdUntil,
      leavesOn: order.leavesOn,
      arrives: o.arrives,
      town: townOf(order.shipTo),
      items: o.items.map(({ item, coffee, stopped }) => ({
        id: item.id,
        name: item.name,
        size: item.size,
        grind: item.grind,
        quantity: item.quantity,
        cents: item.price * item.quantity,
        photo: photoOf(app, coffee),
        roastedOn: item.roastedOn,
        stopped,
      })),
      without: leftOutView(order),
      history: o.history.map((h) => ({ ...h, at: iso(h.at) })),
      money: o.money && {
        coffeeCents: o.money.coffee,
        commissionCents: o.money.commission,
        commissionBps: o.money.commissionBps,
        because: o.money.because,
        cardFeeCents: o.money.cardFee,
        labelCents: o.money.label,
        backCents: o.money.back,
        receiveCents: o.money.receive,
        oursCents: o.money.ours,
        paidOn: o.money.paidOn,
      },
      customer: {
        // Whoever paid is the customer, also when somebody else drinks it.
        name: own ? payer : w.shortName(payer),
        isNew: order.orderSeq === "first",
        broughtBy: order.acquisition,
        // Never on the tablet that everybody touches, and not for staff.
        email: own && at.can.manager && !isDevice(call.me?.userId ?? "") ? order.person.email : null,
      },
      box: o.box,
      emailFails: o.emailFails,
      asks: o.choice && { ...o.choice, answerBy: iso(o.choice.answerBy) },
      next: o.next && { on: o.next.on, pickupFrom: iso(o.next.pickupFrom) },
      totalCents: order.total,
      problems: o.problems.map((p) => ({ ...p, state: sent(p.state) })),
      talk: o.talk.map((t) => ({ ...t, at: iso(t.at) })),
      isTest: isOwnTest(order),
      replaces: o.replaces,
      regular: o.regular,
      gift: order.gift && {
        from: order.gift.from,
        to: order.gift.to,
        note: order.gift.note,
      },
      newBags: o.newBags,
      newBagState: o.newBagState,
      stop: o.stop,
      sameName: o.sameName.map(w.shortName),
      called: o.name,
      typedName: typedName(order),
      friend: o.friend,
      newTime: order.newTime,
      atBankSince: isoOrNull(o.atBankSince),
      neighbor: o.neighbor && { name: w.shortName(o.neighbor.name), at: iso(o.neighbor.at) },
      lineItems: itemsOf(app, o),
    };
  });

  open(markReady, async (call) => {
    const { member } = atWork(call);
    const ready: string[] = [];
    const not: string[] = [];
    for (const number of call.body.numbers) {
      try {
        await app.markReady(member, number, call.body.ago ? { ago: call.body.ago } : {});
        ready.push(number);
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
        not.push(number);
      }
    }
    return { ready, not };
  });

  open(handOver, async (call) => {
    const { proof, code, idSeen, at, ago } = call.body;
    await app.handOver(atWork(call).member, call.params.number, {
      proof,
      code: code || null,
      idSeen,
      at: at ? new Date(at) : null,
      ...(ago ? { ago } : {}),
    });
    return done;
  });

  open(handOverMany, async (call) => {
    const { numbers, proof, code, idSeen, ago } = call.body;
    const how = { proof, code: code || null, idSeen, at: null, ...(ago ? { ago } : {}) };
    await app.handOverMany(atWork(call).member, numbers, how);
    return done;
  });

  open(atCounter, async (call) => {
    const { ago, ...o } = call.body;
    const when = ago ? { ago } : {};
    const { member } = atWork(call);
    await app.atCounter(
      member,
      call.params.number,
      o.what === "still_here" ? o : { ...o, itemId: o.item },
      when,
    );
    return done;
  });

  open(hideName, async (call) => {
    await app.hideName(atWork(call).member, call.params.number);
    return done;
  });

  open(sayNewTime, async (call) => {
    const { roastOn, numbers, at } = call.body;
    return app.sayNewTime(atWork(call).member, {
      roastOn: roastOn ? plainDate(roastOn) : null,
      numbers,
      at: new Date(at),
    });
  });

  open(askLater, async (call) => {
    const { askAt } = await app.askLater(atWork(call).member, plainDate(call.body.roastOn));
    return { askAt: iso(askAt) };
  });

  open(undoHandOver, async (call) => {
    await app.undoHandOver(atWork(call).member, call.params.number);
    return done;
  });

  open(cannotMake, async (call) => {
    await app.cannotMake(atWork(call).member, call.params.number, {
      itemIds: call.body.items ?? null,
      reason: call.body.reason,
      note: call.body.note ?? null,
    });
    return done;
  });

  open(writeToCustomer, async (call) => {
    await app.shopWrites(atWork(call).member, call.params.number, call.body.body);
    return done;
  });

  open(takeOffShelf, (call) =>
    app.takeOffShelf(atWork(call).member, call.params.number, call.body.sellAgain),
  );

  open(boxDamaged, (call) => app.boxDamaged(atWork(call).member, call.params.number));

  open(fromShelf, async (call) => {
    await app.fromShelf(atWork(call).member, call.params.number);
    return done;
  });

  // ---- Boxes ------------------------------------------------------------------------------------------

  open(listBoxes, async (call) => {
    const { at } = atWork(call);
    const { boxes, sizes, collect, mail, weighThem, labelsWaitSince } = await work.boxes(at);
    return {
      mail,
      weighThem,
      labelsWaitSince: isoOrNull(labelsWaitSince),
      collect,
      sizes,
      boxes: boxes.map((b) => ({
        number: b.order.number,
        name: nameOn(b.order),
        town: b.order.shipTo
          ? `${b.order.shipTo.city}, ${b.order.shipTo.region} ${b.order.shipTo.postalCode}`
          : "",
        coffees: coffeesIn(b.order),
        stays: b.stays,
        grams: b.grams,
        ounces: b.ounces,
        cents: b.cents,
        arrives: b.arrives,
        paidBy: b.paidBy,
        state: sent(b.state),
        roastedOn: roastedOnOf(b.order.items),
        cameBack: b.order.cameBack ?? false,
        isGift: b.order.gift !== null,
        isTest: b.order.isTest,
      })),
    };
  });

  open(printLabels, async (call) => {
    await app.printLabels(
      atWork(call).member,
      call.body.boxes.map((b) => ({ number: b.number, grams: b.grams ?? null })),
      call.body.sizes,
    );
    return done;
  });

  open(cancelLabel, async (call) => {
    await app.cancelLabel(atWork(call).member, call.params.number);
    return done;
  });

  open(askToCollect, async (call) => app.askToCollect(atWork(call).member));
}
