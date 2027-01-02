import type { App } from "@eightblocks/backend";
import {
  changeRegular,
  done,
  getRegularChoices,
  getRegularOrder,
  keepCard,
  keepTurn,
  listRegularOrders,
  lookAtRegular,
  lookAtRegularChange,
  pauseRegular,
  payRegularWith,
  resumeRegular,
  skipTurn,
  stopRegular,
} from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import {
  agreedFor,
  cents,
  comesNext,
  localTime,
  type MenuCoffee,
  OUR_TIME_ZONE,
  plainDate,
  type RegularWish,
} from "@eightblocks/core";
import type { Open } from "../open";
import { iso, lookOf, photoOf, sent } from "../views";
import { signedIn } from "./account";

/** Regular orders (Web 12.6 and 12.7). */
export function regularRoutes(open: Open, app: App) {
  const { regulars, me } = app;
  const coffeeIn = (c: MenuCoffee) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    market: c.shop.market.slug,
    shop: {
      id: c.shop.id,
      slug: c.shop.slug,
      name: c.shop.name,
      neighborhood: c.shop.neighborhood?.name ?? null,
    },
    photo: photoOf(app, c),
    look: lookOf(app, c),
  });
  const waysOf = (shop: MenuCoffee["shop"]) => [
    ...(shop.pickup ? (["pickup"] as const) : []),
    ...(shop.ships ? (["shipping"] as const) : []),
  ];
  const todayAt = (zone: string) => localTime(app.clock.now(), zone).day;

  open(lookAtRegular, async ({ query }) => {
    const { coffee, size, first, after, coffeeCents, shippingCents, rhythms, everyWeeks, get } =
      await regulars.look({
        variantId: query.variantId,
        quantity: query.quantity,
        everyWeeks: query.everyWeeks ?? null,
        get: query.get ?? null,
      });
    const { timeZone } = coffee.shop;
    return {
      coffee: coffeeIn(coffee),
      size: size.label,
      today: todayAt(timeZone),
      timeZone,
      ways: waysOf(coffee.shop),
      rhythms,
      everyWeeks,
      get,
      first: { on: first.on, orderBy: iso(first.orderBy) },
      after,
      unitCents: size.price,
      shippingCents,
      eachCents: coffeeCents + shippingCents,
    };
  });

  open(listRegularOrders, async (call) => {
    const all = await regulars.list(signedIn(call).userId);
    return {
      today: todayAt(all[0]?.coffee.shop.timeZone ?? OUR_TIME_ZONE),
      regular: all.map(({ regular: r, coffee, now }) => ({
        id: r.id,
        coffee: coffeeIn(coffee),
        quantity: r.quantity,
        everyWeeks: r.everyWeeks,
        get: r.get,
        timeZone: coffee.shop.timeZone,
        state: now.state,
        next: sent(now.next),
      })),
    };
  });
  open(getRegularOrder, async (call) => {
    const {
      regular: r,
      coffee,
      address,
      now,
      pauses,
      onItsWay,
    } = await regulars.page(signedIn(call).userId, call.params.id);
    const price = agreedFor(r, comesNext(now.turns)?.plannedOn ?? null);
    return {
      id: r.id,
      today: todayAt(coffee.shop.timeZone),
      timeZone: coffee.shop.timeZone,
      coffee: coffeeIn(coffee),
      variantId: r.variantId,
      size: coffee.sizes.find((s) => s.variantId === r.variantId)?.label ?? "",
      grind: r.grind,
      quantity: r.quantity,
      everyWeeks: r.everyWeeks,
      get: r.get,
      address: address && { ...address, overruled: address.checked === "overruled" },
      unitCents: price.unit,
      shippingCents: price.shipping,
      eachCents: price.unit * r.quantity + price.shipping,
      card: r.card,
      state: now.state,
      turns: now.turns.map((t) => ({ day: t.plannedOn, on: t.on, state: sent(t.state) })),
      pauses,
      onItsWay,
    };
  });
  open(getRegularChoices, async (call) => {
    const { shop, coffees } = await regulars.choices(signedIn(call).userId, call.params.id);
    return {
      ways: waysOf(shop),
      coffees: coffees.map(({ coffee, sizes, rhythms, isClose }) => ({
        id: coffee.id,
        name: coffee.name,
        look: lookOf(app, coffee),
        taste: coffee.taste,
        isClose,
        rhythms: [...rhythms],
        sizes: sizes.map((s) => ({
          variantId: s.variantId,
          label: s.label,
          priceCents: s.price,
          grinds: [...s.grinds],
        })),
      })),
    };
  });

  const wishOf = (body: RegularWish): RegularWish => ({
    variantId: body.variantId,
    grind: body.grind,
    quantity: body.quantity,
    everyWeeks: body.everyWeeks,
    get: body.get,
    addressId: body.get === "shipping" ? body.addressId : null,
  });
  open(lookAtRegularChange, async (call) => ({
    eachCents: (await regulars.lookAtChange(signedIn(call).userId, call.params.id, wishOf(call.body))).each,
  }));
  open(changeRegular, async (call) => ({
    bank: await regulars.change(
      signedIn(call).userId,
      call.params.id,
      wishOf(call.body),
      cents(call.body.eachCents),
    ),
  }));
  open(payRegularWith, async (call) => ({
    bank: await regulars.payWith(signedIn(call).userId, call.params.id, call.body.cardId),
  }));
  open(skipTurn, async (call) => {
    await regulars.skip(signedIn(call).userId, call.params.id, plainDate(call.params.day));
    return done;
  });
  open(keepTurn, async (call) => {
    await regulars.keep(signedIn(call).userId, call.params.id, plainDate(call.params.day));
    return done;
  });
  open(pauseRegular, async (call) => {
    await regulars.pause(signedIn(call).userId, call.params.id, call.body.weeks);
    return done;
  });
  open(resumeRegular, async (call) => {
    await regulars.goOn(signedIn(call).userId, call.params.id);
    return done;
  });
  open(stopRegular, async (call) => {
    await regulars.stop(signedIn(call).userId, call.params.id);
    return done;
  });

  open(keepCard, async (call) => {
    const { userId } = signedIn(call);
    const answer = await me.addCard(userId, {
      key: `card:${userId}:${call.body.cardToken}`,
      cardToken: call.body.cardToken,
      returnUrl: `${app.config.webUrl}${paths.addresses}`,
    });
    return answer.status === "kept"
      ? { status: "kept" as const, cardId: answer.card, browserSecret: answer.browserSecret }
      : answer;
  });
}
