import type { At, LineOnPage, RoastOnPage } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  addOwnProblem,
  agreeWithProblem,
  answerShopQuestion,
  askLater,
  askToCollect,
  atCounter,
  boxDamaged,
  cancelLabel,
  cancelRoast,
  cannotMake,
  disagreeWithProblem,
  done,
  fromShelf,
  getGiftCards,
  getQuality,
  getRoast,
  getShopMenu,
  getShopOrder,
  getShopProblem,
  getShopStop,
  getStickers,
  getToday,
  getWork,
  handOver,
  handOverMany,
  hideName,
  type LineItem,
  listBoxes,
  listOtherDays,
  listShopOrders,
  listShopProblems,
  lookAtBatch,
  lookAtCode,
  lookAtOtherDay,
  markReady,
  markRoasted,
  moveRoast,
  myShops,
  pauseShop,
  placeTestOrder,
  printLabels,
  type RoastBrief,
  removeOtherDay,
  removeTestOrder,
  reopenBatch,
  resumeShop,
  roastEarly,
  roastTestOrder,
  type ShopOrder,
  type Sticker,
  sayNewTime,
  sendShopPhoto,
  setExtra,
  setOtherDay,
  stopBatch,
  takeOffShelf,
  tickStopStep,
  undoHandOver,
  undoRoasted,
  type WorkLine,
  writeToCustomer,
} from "@eightblocks/contracts";
import {
  type Address,
  cents,
  isAsked,
  isDevice,
  isOwnTest,
  type Member,
  menuNumbers,
  nameForShop,
  personOf,
  plainDate,
  promisesOf,
  Refused,
  roastedOnOf,
} from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Entered } from "../door";
import type { Open } from "../open";
import { iso, isoOrNull, isReplaced, leftOutView, lookOf, photoOf } from "../views";

// The day of a roastery (Web group 7 and 14). The door has checked that this person works there, the use case asks the
// database once more, and staff never gets an amount.

const townOf = (to: Address | null): string | null => (to ? `${to.city}, ${to.region}` : null);

const coffeesIn = (o: LineOnPage["order"]): string =>
  o.items.map((i) => `${i.name}, ${i.size}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`).join("; ");

const nameOn = (o: LineOnPage["order"]): string => w.shortName(nameForShop(o));
/** They wrote it in other letters. null: the counter reads what they have typed. An insult is not repeated. */
const typedName = (o: LineOnPage["order"]): string | null =>
  !o.gift && o.pickupName && o.counterName !== o.pickupName && o.counterName !== o.number
    ? o.pickupName
    : null;

/** Two people with the same name are two people at the counter. Without our key nobody finds out from it who they are. */
const personAt = (app: App, o: LineOnPage["order"]): string =>
  (
    app.secrets
      .sign(`person at ${o.shop.id}: ${personOf(o)}`)
      .split(".")
      .at(-1) ?? ""
  ).slice(0, 16);

const itemsOf = (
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

const lineOf =
  (app: App) =>
  (l: LineOnPage): WorkLine => ({
    number: l.order.number,
    name: nameOn(l.order),
    coffees: coffeesIn(l.order),
    bags: l.order.items.reduce((n, i) => n + i.quantity, 0),
    get: l.order.fulfillment,
    status: l.order.status,
    roastOn: l.order.roastOn,
    roastedOn: roastedOnOf(l.order.items),
    readyAt: l.order.status === "ready" || l.order.status === "expired" ? isoOrNull(l.readyAt) : null,
    town: l.order.fulfillment === "shipping" ? townOf(l.order.shipTo) : null,
    label: l.label,
    box: l.box,
    cameBack: l.order.cameBack ?? false,
    asks: l.asks,
    isTest: isOwnTest(l.order),
    isNewBag: l.order.isNewBag ?? false,
    stopped: l.held.size > 0,
    stays: l.stays,
    gift: l.order.gift ? (l.order.waitsForAddress ? "waits" : "ready") : null,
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
    neverLeft: l.order.neverLeft ?? false,
    moneyInstead: l.order.newBagIsOff ?? false,
    handed: l.handed && { ...l.handed, at: iso(l.handed.at) },
  });

const briefView = (r: RoastOnPage): RoastBrief => ({
  id: r.id,
  on: r.on,
  status: r.status,
  orderBy: iso(r.orderBy),
  orders: r.orders,
  bags: r.bags,
  hereGrams: r.hereGrams,
  businessGrams: r.businessGrams,
  grams: r.grams,
  batches: r.batches,
});

/** Only behind the doors of a shop. */
export function atWork({ me, shop, who, us }: Pick<Entered, "me" | "shop" | "who" | "us">): {
  at: At;
  member: Member;
} {
  if (!me || !shop) throw new Refused("sign_in");
  return {
    at: {
      who: who.kind === "support" || who.kind === "user" ? who : { kind: "user", userId: me.userId },
      shopId: shop.id,
      role: shop.role,
      ...(us ? { isUs: true as const } : {}),
    },
    // Whoever has said "It is me" on a tablet of the shop is the one who did it.
    member: { userId: who.kind === "user" ? who.userId : me.userId, shopId: shop.id, session: me.sessionId },
  };
}

export function workRoutes(open: Open, app: App) {
  const { work, problems } = app.pages;
  const lineView = lineOf(app);
  const mayMoney = (at: At) => at.role !== "staff";

  open(myShops, async ({ me }) => {
    if (!me) throw new Refused("sign_in");
    return { shops: await work.mine({ kind: "user", userId: me.userId }) };
  });

  open(getWork, async (call) => {
    const { at } = atWork(call);
    const f = await work.frame(at);
    return {
      id: f.shop.id,
      slug: f.shop.slug,
      name: f.shop.name,
      market: { slug: f.shop.market.slug, name: f.shop.market.name },
      region: f.shop.region,
      promises: promisesOf(f.shop.market),
      timeZone: f.shop.timeZone,
      status: f.shop.status,
      isPublic: f.isPublic,
      takesOrders: f.shop.takesOrders,
      heldBecause: f.heldBecause,
      heldNote: f.heldNote,
      licenseEnded: f.licenseEnded,
      pausedUntil: f.shop.pausedUntil,
      pausedAt: isoOrNull(f.pausedAt),
      pauseNote: f.pauseNote,
      leaving: f.leaving,
      today: f.today,
      now: iso(f.now),
      role: f.role,
      seesReview: f.seesReview,
      mayWrite: f.mayWrite,
      waiting: f.role === "accountant" ? 0 : f.waiting,
      me: { name: call.me?.name ?? "", email: call.me?.email ?? "" },
      others: f.others,
      lookingUntil: isoOrNull(call.lookingUntil ?? null),
      weType: call.weType === true,
      // An accountant answers nobody.
      wholesale: f.role === "accountant" ? { ...f.wholesale, asks: 0 } : f.wholesale,
    };
  });

  open(getShopMenu, async (call) => {
    const { at } = atWork(call);
    // One of us who types a shop in reads what stands in our list: no day, no money and no customers.
    const typing = call.weType === true;
    const money = mayMoney(at) && !typing;
    const leads = (at.role === "owner" || at.role === "manager") && !typing;
    const [t, tools, payouts, numbers, crowd, news] = await Promise.all([
      at.role === "accountant" || typing ? null : work.today(at),
      app.pages.shopTools.menu(at),
      money ? app.pages.money.list(at, null) : null,
      money ? app.lookAtNumbers({ who: at.who, shopId: at.shopId }, menuNumbers) : null,
      leads && !at.isUs ? app.pages.customers.inShort(at) : null,
      leads && !at.isUs ? app.shopWords.page(at.shopId) : null,
    ]);
    const roast = t?.roast ?? t?.next ?? null;
    return {
      ...tools,
      day: t && {
        pickups: t.pickups.length,
        toShip: t.toShip.length,
        toDo: new Set([...t.late, ...t.toSetAside, ...t.toShip, ...t.pickups].map((l) => l.order.number))
          .size,
        roast: roast && { on: roast.on, grams: roast.grams, batches: roast.batches },
      },
      payout: payouts && payouts.next.amount > 0 ? { on: payouts.next.on, cents: payouts.next.amount } : null,
      people: crowd && news && { ...crowd, readers: news.readers },
      numbers,
    };
  });
  open(getToday, async (call) => {
    const { at, member } = atWork(call);
    const leads = (at.role === "owner" || at.role === "manager") && !at.isUs;
    const [t, soon] = await Promise.all([work.today(at), leads ? app.whatIsSoon(member) : []]);
    return {
      now: iso(app.clock.now()),
      soon: soon.map(({ weLook, ...x }) => ({ ...x, weLook: weLook === true })),
      fresh: t.fresh,
      newest: t.newest,
      sound: t.sound,
      needsCode: t.needsCode,
      testOrder: t.testOrder,
      offShelf: t.offShelf.map((l) => ({ ...lineView(l), because: l.because, sellable: l.sellable })),
      newTimes: t.newTimes.map(iso),
      closing: t.closing && {
        at: iso(t.closing.at),
        counted: t.closing.counted && { at: iso(t.closing.counted.at), by: t.closing.counted.by },
      },
      mailAt: isoOrNull(t.mailAt),
      late: t.late.map((l) => ({ ...lineView(l), roastOn: l.roastOn, what: l.what, since: iso(l.since) })),
      stops: t.stops,
      questions: t.questions.map((q) => ({
        ...q,
        name: w.shortName(q.name),
        answerBy: iso(q.answerBy),
      })),
      roast: t.roast && {
        ...briefView(t.roast),
        coffees: t.roast.plan.map((c) => ({
          name: c.name,
          grams: c.grams,
          batches: c.batches?.count ?? null,
          eachGrams: c.batches?.eachGrams ?? null,
        })),
      },
      toSetAside: t.toSetAside.map(lineView),
      toKeep: t.toKeep.map((l) => ({ ...lineView(l), keep: l.keep })),
      pickups: t.pickups.map(lineView),
      toShip: t.toShip.map(lineView),
      forBusinesses: t.forBusinesses,
      cameBack: t.cameBack.map(lineView),
      keepBack: t.keepBack.map((l) => ({ ...lineView(l), why: l.why })),
      fresher: t.fresher.map(lineView),
      next: t.next && briefView(t.next),
    };
  });

  // ---- The roast plan ---------------------------------------------------------------------------------

  open(getRoast, async (call) => {
    const { at } = atWork(call);
    const { on } = call.params;
    const r = await work.roast(at, on === "next" ? "next" : plainDate(on));
    return {
      ...briefView(r),
      pickupFrom: iso(r.pickupFrom),
      roastedAt: isoOrNull(r.roastedAt),
      undoUntil: isoOrNull(r.undoUntil),
      movedFrom: r.movedFrom,
      coffees: r.plan.map(({ coffee, done, range, ...c }) => ({
        ...c,
        madeOf: [...c.madeOf],
        look: lookOf(app, coffee),
        decaf: coffee?.decaf ?? false,
        range: range && { ...range },
        done: done.map(({ gotAway: _, isCorrected, ...b }) => ({
          ...b,
          at: iso(b.at),
          by: r.nameOf(b.by),
          corrected: isCorrected,
        })),
      })),
      bagsToPack: r.bagsToPack.map((b) => ({
        item: b.itemId,
        bag: b.bag,
        number: b.line.order.number,
        name: nameOn(b.line.order),
        called: b.name,
        person: personAt(app, b.line.order),
        product: b.productId,
        coffee: b.coffeeName,
        size: w.weight(b.grams),
        grind: b.grind,
        n: b.n,
        of: b.of,
        get: b.line.order.fulfillment,
        gift: b.line.order.gift !== null,
        friend: b.line.friend,
        roasted: b.roastedOn !== null,
        waitsFor: b.waitsFor,
        alsoFrom: b.alsoFrom,
        asked: b.line.order.items.some(isAsked),
        packed: b.packed && { at: iso(b.packed.at), by: r.nameOf(b.packed.by) },
      })),
      stopped: [...r.stopped],
      minutes: r.minutes,
      usualMore: r.usualMore,
      askAgainAt: isoOrNull(r.askAgainAt),
      isClosing: r.isClosing,
      pack: r.pack.map((p) => ({
        number: p.order.number,
        name: nameOn(p.order),
        coffee: p.item.name,
        size: p.item.size,
        grind: p.item.grind,
        quantity: p.item.quantity,
        get: p.order.fulfillment,
        roasted: p.roasted,
      })),
      addable: r.addable,
      businesses: r.businesses,
      regular: r.regular,
      gifts: r.gifts,
      toSetAside: r.toSetAside,
      toShip: r.toShip,
      machine: r.machine,
      days: r.days.map(({ on: day, status, bags }) => ({ on: day, status, bags })),
      next: r.next,
      movedBefore: r.movedBefore,
    };
  });
  open(markRoasted, async (call) => {
    const { member, at } = atWork(call);
    const { products, others, on, ago } = call.body;
    const result = await app.roasted(member, call.params.id, products, {
      ...(on ? { on: plainDate(on) } : {}),
      ...(ago ? { ago } : {}),
    });
    if (products !== null && others?.to === "next_roast") {
      const plan = await work.roast(at, "next");
      const target = plan.id === call.params.id ? plan.next : plan.on;
      if (!target) throw new Refused("roast_closed");
      await app.moveRoast(member, call.params.id, {
        on: target,
        reason: others.reason,
        note: others.note ?? null,
      });
    }
    return result;
  });
  open(undoRoasted, async (call) => {
    await app.undoRoasted(atWork(call).member, call.params.id);
    return done;
  });
  open(moveRoast, async (call) =>
    app.moveRoast(atWork(call).member, call.params.id, {
      on: plainDate(call.body.on),
      reason: call.body.reason,
      note: call.body.note ?? null,
    }),
  );
  open(cancelRoast, async (call) =>
    app.cancelRoast(atWork(call).member, call.params.id, {
      productIds: call.body.products ?? null,
      reason: call.body.reason,
      note: call.body.note ?? null,
    }),
  );
  open(setExtra, async (call) => {
    const { product, ...places } = call.body;
    const grams = Object.fromEntries(Object.entries(places).filter(([, g]) => g !== undefined));
    await app.setExtra(atWork(call).member, call.params.id, product, grams);
    return done;
  });
  open(getStickers, async (call) => {
    const { at } = atWork(call);
    const s = await work.stickers(at, {
      roast: call.query.roast ? plainDate(call.query.roast) : undefined,
      order: call.query.order,
    });
    return {
      shop: s.shop.name,
      town: [s.shop.town, s.shop.region].filter(Boolean).join(", "),
      on: s.on,
      withAddress: s.withAddress,
      address: s.address,
      stickers: s.bags.map(
        (b): Sticker => ({
          number: b.order.number,
          name: nameOn(b.order),
          item: b.bag.itemId,
          bag: b.bag.bag,
          called: w.nameOnBag(b.bag.name, s.names),
          typedName: typedName(b.order),
          decaf: b.coffee?.decaf ?? false,
          n: b.bag.n,
          of: b.bag.of,
          sameName: b.sameName,
          gift: b.order.gift !== null,
          coffee: b.bag.coffee,
          notes: [...(b.coffee?.notes ?? [])],
          size: b.size,
          grind: b.bag.grind,
          get: b.order.fulfillment,
          roastedOn: b.roastedOn,
          best: b.best,
          ingredients: b.coffee?.flavored ? b.coffee.ingredients : null,
          allergens: b.coffee?.flavored ? b.coffee.allergens : null,
        }),
      ),
    };
  });

  open(getGiftCards, async (call) => {
    const { shop, today, cards } = await work.giftCards(atWork(call).at, call.query.order ?? null);
    return {
      shop: shop.name,
      today,
      cards: cards.map((c) => ({
        number: c.order.number,
        from: c.gift.from,
        to: c.gift.to,
        note: c.gift.note,
        coffee: c.item.name,
        roastedOn: c.roastedOn,
        best: c.best,
      })),
    };
  });

  // ---- Orders -----------------------------------------------------------------------------------------

  open(listShopOrders, async (call) => {
    const { at } = atWork(call);
    const { show, q, before } = call.query;
    const page = await work.orders(at, { show, q: q || null, before: before ?? null });
    return {
      counts: page.counts,
      orders: page.lines.map(lineView),
      cafes: page.cafes,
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
        const waits = (o.status === "placed" || o.status === "scheduled") && o.roastId !== null;
        const state = !isOurs
          ? "elsewhere"
          : o.status === "fulfilled"
            ? o.neverLeft
              ? "replaced"
              : "picked_up"
            : o.status === "cancelled" || o.status === "refunded"
              ? "cancelled"
              : o.fulfillment === "shipping"
                ? "by_mail"
                : l.stays
                  ? "stopped"
                  : waits
                    ? "waits"
                    : "here";
        return {
          state,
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
      status: order.status,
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
      keptUntil: o.keptUntil,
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
        email: own && at.role !== "staff" && !isDevice(call.me?.userId ?? "") ? order.person.email : null,
      },
      box: o.box && { ...o.box, printedAt: isoOrNull(o.box.printedAt) },
      emailFails: o.emailFails,
      asks: o.choice && { ...o.choice, answerBy: iso(o.choice.answerBy) },
      next: o.next && { on: o.next.on, pickupFrom: iso(o.next.pickupFrom) },
      totalCents: order.total,
      problems: o.problems,
      talk: o.talk.map((t) => ({ ...t, at: iso(t.at) })),
      isTest: isOwnTest(order),
      replaces: o.replaces,
      regular: o.regular,
      gift: order.gift && {
        from: order.gift.from,
        to: order.gift.to,
        note: order.gift.note,
        waits: order.waitsForAddress ?? false,
      },
      newBags: o.newBags,
      newBagState: o.newBagState,
      isReplaced: isReplaced(order, app.clock.now()),
      stop: o.stop,
      moneyInstead: order.newBagIsOff ?? false,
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
  open(roastEarly, async (call) => {
    await app.roastEarly(atWork(call).member, call.params.id);
    return done;
  });
  open(lookAtOtherDay, async (call) => {
    const { at, member } = atWork(call);
    const day = plainDate(call.params.day);
    const { of, usual, mailComesAt } = await app.pages.floor.otherDays(at, day);
    return { now: of, usual, mailComesAt, ...(await app.otherDays.look(member, day)) };
  });
  open(setOtherDay, async (call) =>
    app.otherDays.set(atWork(call).member, plainDate(call.params.day), call.body),
  );
  open(removeOtherDay, async (call) => {
    await app.otherDays.remove(atWork(call).member, plainDate(call.params.day));
    return done;
  });
  open(listOtherDays, async (call) => [...(await app.pages.floor.otherDays(atWork(call).at, null)).days]);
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
        status: b.status,
        labelUrl: b.labelUrl,
        printedAt: b.status === "label" ? isoOrNull(b.printedAt) : null,
        roastedOn: roastedOnOf(b.order.items),
        cameBack: b.order.cameBack ?? false,
        isGift: b.order.gift !== null,
        hint: b.hint,
        leavesOn: b.order.leavesOn,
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

  // ---- A break, and a test ----------------------------------------------------------------------------

  open(pauseShop, async (call) => {
    const { until, note } = call.body;
    await app.pauseShop(atWork(call).member, {
      until: until === null || until === "tomorrow" ? until : plainDate(until),
      note: note ?? null,
    });
    return done;
  });
  open(resumeShop, async (call) => {
    await app.resumeShop(atWork(call).member);
    return done;
  });
  open(placeTestOrder, async (call) => app.placeTestOrder(atWork(call).member));
  open(roastTestOrder, async (call) => {
    await app.roastTestOrder(atWork(call).member, call.params.number);
    return done;
  });
  open(removeTestOrder, async (call) => {
    await app.removeTestOrder(atWork(call).member, call.params.number);
    return done;
  });

  // ---- When something is wrong ------------------------------------------------------------------------

  open(listShopProblems, async (call) => {
    const { at } = atWork(call);
    const p = await problems.list(at);
    return {
      since: p.since,
      orders: p.orders,
      shopPaidCents: mayMoney(at) ? p.shopPaid : null,
      wePaidCents: p.wePaid,
      stops: p.stops,
      questions: p.questions.map((q) => ({
        id: q.id,
        name: w.shortName(q.name),
        kind: q.kind,
        handedOverAt: isoOrNull(q.handedOverAt),
        answerBy: iso(q.answerBy),
      })),
      problems: p.problems.map(({ cost, name, ...x }) => ({
        ...x,
        name: name && w.shortName(name),
        costCents: mayMoney(at) ? cost : null,
      })),
    };
  });
  open(getShopProblem, async (call) => {
    const { at } = atWork(call);
    const p = await problems.one(at, call.params.id);
    const money = mayMoney(at);
    return {
      id: p.id,
      kind: p.kind,
      status: p.status,
      number: p.order.number,
      name: w.shortName(p.name),
      at: iso(p.at),
      note: p.note,
      photos: await Promise.all(p.photos.map((key) => app.files.link(key))),
      items: itemsOf(app, { order: { items: p.items }, coffees: p.coffees, held: new Set() }),
      coffee: p.item?.name ?? p.order.items[0]?.name ?? null,
      photo: photoOf(app, p.coffee),
      bags: p.bags,
      solvedWith: p.solvedWith,
      newBag: p.newBag,
      refundCents: money ? p.refund : null,
      pays: p.pays,
      costCents: money ? p.cost : null,
      labelCents: money ? p.label : null,
      commissionBackCents: money ? p.commissionBack : null,
      paidOn: p.paidOn,
      disagreeBy: p.disagreeBy && p.disagreeBy >= p.today ? p.disagreeBy : null,
      agreedAt: isoOrNull(p.agreedAt),
      disagreedAt: isoOrNull(p.disagreedAt),
      disagreedNote: p.disagreedNote,
      settled: p.settled && { ...p.settled, at: iso(p.settled.at) },
      question: p.question && {
        answerBy: iso(p.question.answerBy),
        answer: p.question.answer,
        handedOver: p.question.handedOver && {
          ...p.question.handedOver,
          at: iso(p.question.handedOver.at),
        },
        sameName: p.question.sameName.map((x) => ({ ...x, name: w.shortName(x.name), at: iso(x.at) })),
        nextRoast: p.question.nextRoast,
      },
    };
  });
  open(agreeWithProblem, async (call) => {
    await app.agree(atWork(call).member, call.params.id);
    return done;
  });
  open(disagreeWithProblem, async (call) => {
    await app.disagree(atWork(call).member, call.params.id, {
      note: call.body.note,
      uploads: call.body.photos,
    });
    return done;
  });
  open(answerShopQuestion, async (call) => {
    await app.answerQuestion(atWork(call).member, call.params.id, {
      answer: call.body.answer,
      note: call.body.note || null,
    });
    return done;
  });
  open(sendShopPhoto, async (call) => {
    const { at } = atWork(call);
    if (!Buffer.isBuffer(call.request.body)) throw new Refused("invalid_request", { field: "photo" });
    const { id, url } = await app.sendPicture(
      call.who,
      "evidence",
      new Uint8Array(call.request.body),
      at.shopId,
    );
    return { id, url };
  });
  open(addOwnProblem, async (call) => {
    const b = call.body;
    return app.addOwnProblem(atWork(call).member, {
      place: b.place,
      on: plainDate(b.on),
      kind: b.kind,
      productId: b.product ?? null,
      roastedOn: b.roastedOn ? plainDate(b.roastedOn) : null,
      solvedWith: b.solvedWith,
      cost: cents(b.costCents),
      note: b.note || null,
    });
  });
  open(getQuality, async (call) => problems.quality(atWork(call).at));

  open(lookAtBatch, async (call) => {
    const { at } = atWork(call);
    const { product, roasted } = call.query;
    const b = await problems.batch(at, {
      product: product ?? null,
      roasted: roasted ? plainDate(roasted) : null,
    });
    return {
      roasts: b.roasts,
      chosen: b.chosen && {
        product: b.chosen.product,
        coffee: b.chosen.coffee,
        roastedOn: b.chosen.roastedOn,
        shelf: b.chosen.shelf,
        bags: b.chosen.bags,
        people: b.chosen.people,
        cents: mayMoney(at) ? b.chosen.paid : null,
        website: b.chosen.website,
        wholesale: b.chosen.wholesale,
        businesses: b.chosen.businesses,
        cafesHave: b.chosen.cafesHave,
        cafesCents: mayMoney(at) ? b.chosen.cafesCents : null,
        counter: b.chosen.counter,
      },
    };
  });
  open(stopBatch, async (call) => {
    const b = call.body;
    return app.stopBatch(atWork(call).member, {
      productId: b.product,
      roastedOn: plainDate(b.roastedOn),
      batchNumbers: [],
      kind: b.kind,
      message: b.message,
    });
  });
  open(getShopStop, async (call) => {
    const { at } = atWork(call);
    const { timeZone: _, refunded, ...s } = await problems.stop(at, call.params.id);
    return {
      ...s,
      boxes: s.boxes.map((b) => ({ ...b, name: w.shortName(b.name) })),
      stoppedAt: iso(s.stoppedAt),
      toldAt: isoOrNull(s.toldAt),
      reopenedAt: isoOrNull(s.reopenedAt),
      refundCents: mayMoney(at) ? refunded : null,
      steps: s.steps.map((x) => ({ ...x, at: isoOrNull(x.at) })),
    };
  });
  open(reopenBatch, async (call) => {
    const { at } = atWork(call);
    await app.reopenBatch(at.who, at.shopId, call.params.id);
    return done;
  });
  open(tickStopStep, async (call) => {
    await app.tickStopStep(atWork(call).member, call.params.id, call.params.step, {
      done: call.body.done,
      note: call.body.note ?? null,
    });
    return done;
  });
}
