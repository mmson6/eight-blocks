import type { At, RoastOnPage } from "@eightblocks/adapters";
import type { App } from "@eightblocks/backend";
import {
  cancelRoast,
  done,
  getGiftCards,
  getRoast,
  getShopMenu,
  getStickers,
  getToday,
  getWork,
  listOtherDays,
  lookAtOtherDay,
  markRoasted,
  moveRoast,
  myShops,
  pauseShop,
  placeTestOrder,
  type RoastBrief,
  removeOtherDay,
  removeTestOrder,
  resumeShop,
  roastEarly,
  roastTestOrder,
  type Sticker,
  setExtra,
  setOtherDay,
  undoRoasted,
} from "@eightblocks/contracts";
import { canAs, isAsked, type Member, menuNumbers, plainDate, promisesOf, Refused } from "@eightblocks/core";
import * as w from "@eightblocks/words";
import type { Entered } from "../door";
import type { Open } from "../open";
import { iso, isoOrNull, lookOf, sent } from "../views";
import { lineOf, nameOn, personAt, typedName } from "./work-lines";

const briefView = (r: RoastOnPage): RoastBrief => ({
  id: r.id,
  on: r.on,
  state: sent(r.state),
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
      can: canAs(shop.role),
      ...(us ? { isUs: true as const } : {}),
    },
    // Whoever has said "It is me" on a tablet of the shop is the one who did it.
    member: { userId: who.kind === "user" ? who.userId : me.userId, shopId: shop.id, session: me.sessionId },
  };
}

export function workRoutes(open: Open, app: App) {
  const { work } = app.pages;

  const lineView = lineOf(app);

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
      state: f.state.is === "paused" ? { ...f.state, since: isoOrNull(f.state.since) } : f.state,
      leavesOn: f.leavesOn,
      isPublic: f.isPublic,
      today: f.today,
      now: iso(f.now),
      role: at.role,
      can: { ...at.can, review: f.mayReview, write: f.mayWrite },
      waiting: at.can.staff ? f.waiting : 0,
      me: { name: call.me?.name ?? "", email: call.me?.email ?? "" },
      others: f.others,
      lookingUntil: isoOrNull(call.lookingUntil ?? null),
      weType: call.weType === true,
      // An accountant answers nobody.
      wholesale: at.can.staff ? f.wholesale : { ...f.wholesale, asks: 0 },
    };
  });

  open(getShopMenu, async (call) => {
    const { at } = atWork(call);
    // One of us who types a shop in reads what stands in our list: no day, no money and no customers.
    const typing = call.weType === true;
    const money = at.can.numbers && !typing;
    const leads = at.can.manager && !typing;
    const [t, tools, payouts, numbers, crowd, news] = await Promise.all([
      !at.can.staff || typing ? null : work.today(at),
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
    const leads = at.can.manager && !at.isUs;
    const [t, soon] = await Promise.all([work.today(at), leads ? app.whatIsSoon(member) : []]);
    return {
      now: iso(app.clock.now()),
      soon: soon.map(({ weLook, ...x }) => ({ ...x, weLook: weLook === true })),
      fresh: t.fresh,
      newest: t.newest,
      sound: t.sound,
      needsCode: t.needsCode,
      testOrder: t.testOrder,
      offShelf: t.offShelf.map((l) => ({
        ...lineView(l),
        because: l.because,
        cameBack: l.order.cameBack ?? false,
        sellable: l.sellable,
      })),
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
      forBusinesses: sent(t.forBusinesses),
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
      businesses: sent(r.businesses),
      regular: r.regular,
      gifts: r.gifts,
      toSetAside: r.toSetAside,
      toShip: r.toShip,
      machine: r.machine,
      days: r.days.map(({ on: day, state, bags }) => ({ on: day, state: sent(state), bags })),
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
}
