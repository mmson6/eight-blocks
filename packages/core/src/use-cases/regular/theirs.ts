import { closeInTaste } from "../../catalog/taste";
import { orWithout } from "../../ports/helper-silent";
import type { SavedCards } from "../../ports/saved-cards";
import type { ShippingLabels } from "../../ports/shipping-labels";
import type { UnitOfWork } from "../../ports/unit-of-work";
import {
  canComeOn,
  daysOfRhythm,
  type EveryWeeks,
  firstAfterBreak,
  isAfterLastDay,
  KNOWN_DAYS,
  knownUntil,
  likelyDay,
  rhythmsFor,
  roastFor,
} from "../../regular/rhythm";
import type { Clock } from "../../shared/clock";
import { localTime } from "../../shared/local-time";
import { type Cents, cents } from "../../shared/money";
import { addDays, type PlainDate } from "../../shared/plain-date";
import { ChangedMeanwhile, NotFound, Refused } from "../../shared/refused";
import { SYSTEM } from "../../shared/who";
import { addressOf, forLists, type MenuCoffee, nextRoastOf, parcelOf } from "../menu";
import { howToGetIt } from "../price-bag";
import type { RegularOffer, Tx } from "../tx";
import type { RegularOrder, Turn } from "./book";
import { askAnew, coffeeOf, letGo, planNext, skipTurn } from "./plan";
import { sizeOf, weightOf, whyNot } from "./terms";
import { costNow, endRegular, type RegularTurns, type Told } from "./turns";

// What somebody does with their regular orders (Web 12.6 and 12.7). Each of these works until orders for the roast close.

export interface TheirRegularsDeps {
  readonly unit: UnitOfWork<Tx>;
  readonly clock: Clock;
  readonly labels: Pick<ShippingLabels, "price">;
  readonly savedCards: Pick<SavedCards, "list">;
  readonly regularTurns: Pick<RegularTurns, "tellOne">;
  /** The sentence beside the button. We keep it with the yes. */
  readonly saysRegular: (offer: RegularOffer) => string;
}

export const PAUSE_WEEKS = [4, 8] as const;

/** A day further away cannot be skipped yet. */
const SKIP_AHEAD_DAYS = 26 * 7;

export interface RegularWish {
  readonly variantId: string;
  readonly grind: string;
  readonly quantity: number;
  readonly everyWeeks: EveryWeeks;
  readonly get: "pickup" | "shipping";
  readonly addressId: string | null;
}

export interface ComingTurn {
  readonly plannedOn: PlainDate;
  /** The day of the roast, as far as we know it. */
  readonly on: PlainDate;
  readonly state: "planned" | "set_aside" | "card_failed" | "skipped";
  readonly changeUntil: Date | null;
  /** With tax, once the bank was asked. */
  readonly total: Cents | null;
}

export function makeTheirRegulars({
  unit,
  clock,
  labels,
  savedCards,
  regularTurns,
  saysRegular,
}: TheirRegularsDeps) {
  const own = async (tx: Tx, userId: string, id: string): Promise<RegularOrder> => {
    const r = await tx.regulars.get(id, userId);
    if (!r) throw new NotFound("regular order");
    return r;
  };
  const going = async (tx: Tx, userId: string, id: string): Promise<RegularOrder> => {
    const r = await own(tx, userId, id);
    if (r.status !== "active") throw new ChangedMeanwhile("The regular order");
    return r;
  };
  /** The turn that waits, as long as something can still be done about it. */
  const openUntilNow = async (tx: Tx, r: RegularOrder, now: Date): Promise<Turn | null> => {
    const turn = await tx.regulars.openTurn(r.id);
    if (turn?.chargeAt && turn.chargeAt <= now) throw new Refused("too_late");
    return turn;
  };

  return {
    /** "First one roasts Fri, Apr 16. Then Fri, Apr 30 and Fri, May 14" (Web 12.6), before anybody is signed in. */
    look: (o: {
      readonly variantId: string;
      readonly quantity: number;
      readonly everyWeeks: EveryWeeks | null;
      readonly get: "pickup" | "shipping" | null;
    }) =>
      unit.look(SYSTEM, async (tx) => {
        const now = clock.now();
        const [coffee] = await tx.shopping.menu([o.variantId]);
        const size = coffee && sizeOf(coffee, o);
        if (!coffee || !size) throw new NotFound("coffee");
        const { shop } = coffee;
        const today = localTime(now, shop.timeZone).day;
        // Somebody who leaves promises nothing for later.
        const leaves = (await tx.notices.lastOrderOn(shop.id)) !== null;
        const fitting = leaves ? [] : rhythmsFor(coffee.roasts, addDays(today, KNOWN_DAYS));
        const first = nextRoastOf(coffee);
        const no = whyNot(coffee, size, null);
        if (no || !first || fitting.length === 0) throw new Refused("sold_out", { why: no ?? "no_roast" });
        const get = howToGetIt(shop, o.get ?? undefined);
        const everyWeeks =
          fitting.find((e) => e === o.everyWeeks) ?? fitting.find((e) => e === 2) ?? fitting[0] ?? 4;
        const each = costNow(coffee, { ...o, get }, null);
        return {
          coffee,
          size,
          rhythms: fitting,
          everyWeeks,
          get,
          first: { on: first.roastOn, orderBy: first.orderBy },
          after: comingDays(first.roastOn, everyWeeks, coffee, addDays(first.roastOn, 1), 2, today),
          coffeeCents: cents(each.unit * o.quantity),
          shippingCents: each.shipping,
        };
      }),

    /** Everything on 12.7. */
    page: (userId: string, id: string) =>
      unit.look(SYSTEM, async (tx) => {
        const r = await own(tx, userId, id);
        const now = clock.now();
        const coffee = await coffeeOf(tx, r);
        const address = r.addressId
          ? ((await tx.accounts.addresses(userId)).find((a) => a.id === r.addressId) ?? null)
          : null;
        const open = await tx.regulars.openTurn(id);
        return {
          regular: r,
          coffee,
          address,
          why: whyNot(coffee, sizeOf(coffee, r), r.get),
          /** On which day it would go on after a pause. */
          pauses: PAUSE_WEEKS.map((weeks) => ({ weeks, until: backOn(r, open, coffee, weeks, now) })),
          turns: r.status === "active" ? await comingTurns(tx, r, coffee, now) : [],
          lastDay: await tx.notices.lastOrderOn(r.shopId),
          onItsWay: await tx.regulars.onItsWay(id),
        };
      }),

    /** What it can be changed to: the coffee it is now, those close in taste, then the others. Another roaster is another regular order. */
    choices: (userId: string, id: string) =>
      unit.look(SYSTEM, async (tx) => {
        const r = await own(tx, userId, id);
        const now = await coffeeOf(tx, r);
        const menu = (await tx.shopping.menuOf(r.shopId)).filter((c) => c.status === "published");
        const close = closeInTaste(
          forLists(now, null),
          menu.filter((c) => c.id !== now.id).map((c) => forLists(c, null)),
        ).map((c) => c.id);
        const place = (c: MenuCoffee) =>
          c.id === now.id ? -1 : close.includes(c.id) ? close.indexOf(c.id) : close.length;
        const [shop] = await tx.shopping.shops([r.shopId]);
        if (!shop) throw new NotFound("shop");
        const until = addDays(localTime(clock.now(), shop.timeZone).day, KNOWN_DAYS);
        return {
          shop,
          coffees: menu
            .map((coffee) => ({
              coffee,
              sizes: coffee.sizes.filter((s) => s.available),
              rhythms: rhythmsFor(coffee.roasts, until),
              isClose: close.includes(coffee.id),
            }))
            .filter((c) => c.sizes.length > 0 && c.rhythms.length > 0 && c.coffee.saleState !== "season_over")
            .sort((a, b) => place(a.coffee) - place(b.coffee)),
        };
      }),

    /** All of a person that go on or wait. */
    list: (userId: string) =>
      unit.look(SYSTEM, async (tx) => {
        const now = clock.now();
        const all = [];
        for (const id of await tx.regulars.ofPerson(userId)) {
          const r = await tx.regulars.get(id);
          if (!r) continue;
          const coffee = await coffeeOf(tx, r);
          const why = whyNot(coffee, sizeOf(coffee, r), r.get);
          const stands = { why, backOn: coffee.shop.pausedUntil };
          const turns = r.status === "active" ? await comingTurns(tx, r, coffee, now) : [];
          const known = turns.find(
            (t) =>
              t.state !== "skipped" &&
              canComeOn(
                { day: t.on, closes: t.changeUntil },
                stands,
                coffee.shop.timeZone,
                t.state === "set_aside",
              ),
          );
          const later = turns.length > 0 ? firstAfterBreak(r, stands, coffee.roasts) : null;
          const next: Pick<ComingTurn, "on" | "state" | "changeUntil"> | null =
            known ?? (later && { on: later, state: "planned", changeUntil: null });
          all.push({ regular: r, coffee, next, why });
        }
        return all;
      }),

    /** "Skip". The day after it stays as it was. */
    skip: (userId: string, id: string, day: PlainDate): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const r = await going(tx, userId, id);
        const open = await tx.regulars.openTurn(id);
        if (open?.plannedOn === day) {
          await openUntilNow(tx, r, now);
          await skipTurn(tx, r, open, "customer", now);
          await planNext(tx, r, now);
          return;
        }
        const today = localTime(now, (await coffeeOf(tx, r)).shop.timeZone).day;
        const isOfRhythm = daysOfRhythm(r.anchor, r.everyWeeks, day, 1)[0] === day;
        const isAhead = open !== null && day > open.plannedOn && day <= addDays(today, SKIP_AHEAD_DAYS);
        if (!isOfRhythm || !isAhead) throw new Refused("too_late");
        const known = (await tx.regulars.turnsFrom(id, day)).some((t) => t.plannedOn === day);
        if (known) return;
        await tx.regulars.addTurn(id, {
          plannedOn: day,
          status: "skipped",
          because: "customer",
          roastId: null,
          roastOn: null,
          chargeAt: null,
          tellAt: null,
          toldAt: null,
          checkoutId: null,
        });
      }),

    /** "Undo", as long as orders for that roast are open. */
    keep: (userId: string, id: string, day: PlainDate): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const r = await going(tx, userId, id);
        const turn = (await tx.regulars.turnsFrom(id, day)).find((t) => t.plannedOn === day);
        if (turn?.status !== "skipped") return;
        if (turn.because !== "customer") throw new Refused("too_late");
        const coffee = await coffeeOf(tx, r);
        const today = localTime(now, coffee.shop.timeZone).day;
        const isNear = day <= addDays(today, KNOWN_DAYS - 7);
        const until = knownUntil(today);
        // Far away we do not know the roasts yet. Near, one has to be there that still takes orders.
        if (isNear && !roastFor(day, r.everyWeeks, coffee.roasts, { quantity: r.quantity, until }).roast)
          throw new Refused("too_late");
        await tx.regulars.dropTurn(turn.id);
        const open = await tx.regulars.openTurn(id);
        if (open && open.plannedOn > day) {
          await letGo(tx, open, now);
          await tx.regulars.dropTurn(open.id);
        }
        await planNext(tx, r, now);
      }),

    /** What it would cost each time, before "Save" (12.7, "Change coffee, grind, or how often"). */
    async lookAtChange(userId: string, id: string, w: RegularWish): Promise<{ readonly each: Cents }> {
      return { each: (await costOf(userId, id, w)).each };
    },
    /** `each`: what the page said. Another amount is asked about, never taken. */
    async change(userId: string, id: string, w: RegularWish, each: Cents): Promise<Told> {
      const cost = await costOf(userId, id, w);
      if (cost.each !== each) throw new Refused("total_changed", { eachCents: cost.each });
      await unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const r = await own(tx, userId, id);
        if (r.status === "stopped") throw new ChangedMeanwhile("The regular order");
        const twin = await tx.regulars.twin({ ...w, userId }, id);
        if (twin) throw new Refused("invalid_request", { why: "goes_on_already", regularId: twin });
        const open = await openUntilNow(tx, r, now);
        if (open) await askAnew(tx, open, now);
        const goesOn = r.paused?.because === "coffee_gone" || r.paused?.because === "way_gone";
        const offer: RegularOffer = {
          everyWeeks: w.everyWeeks,
          get: w.get,
          quantity: w.quantity,
          unitCents: cost.unit,
          shippingCents: cost.shipping,
        };
        await tx.regulars.change(id, {
          ...w,
          agreed: { unit: cost.unit, shipping: cost.shipping },
          terms: { ...offer, text: saysRegular(offer), at: now },
          // Another rhythm begins with the turn that comes next.
          ...(w.everyWeeks !== r.everyWeeks && open ? { anchor: open.plannedOn } : {}),
          ...(goesOn ? { status: "active" as const } : {}),
        });
        const now2 = await tx.regulars.get(id);
        if (now2) await planNext(tx, now2, now);
      });
      return regularTurns.tellOne(id);
    },

    /** Another card. If the bank was asked already it is asked again, and the answer stands on the page. */
    async payWith(userId: string, id: string, cardId: string): Promise<Told> {
      const holder = await unit.run(SYSTEM, (tx) => tx.accounts.cardHolder(userId));
      const card = holder ? (await savedCards.list(holder)).find((c) => c.id === cardId) : undefined;
      if (!card) throw new NotFound("card");
      await unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const r = await own(tx, userId, id);
        if (r.status === "stopped") throw new ChangedMeanwhile("The regular order");
        const open = await openUntilNow(tx, r, now);
        if (open && open.status !== "planned") await askAnew(tx, open, now);
        const goesOn = r.paused?.because === "card";
        await tx.regulars.change(id, {
          card: { id: card.id, brand: card.brand, last4: card.last4 },
          ...(goesOn ? { status: "active" as const } : {}),
        });
        const again = await tx.regulars.get(id);
        if (again) await planNext(tx, again, now);
      });
      return regularTurns.tellOne(id);
    },

    /** Nothing is charged while it waits. `weeks` null: until they turn it on again. */
    pause: (userId: string, id: string, weeks: 4 | 8 | null): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const now = clock.now();
        const r = await going(tx, userId, id);
        const open = await openUntilNow(tx, r, now);
        const until = weeks ? backOn(r, open, await coffeeOf(tx, r), weeks, now) : null;
        if (open) {
          await letGo(tx, open, now);
          await tx.regulars.dropTurn(open.id);
        }
        await tx.regulars.change(id, { paused: { because: "customer", until } });
      }),
    /** On again, from the next roast that fits. What it waited for can be there again: the coffee, or a shop that ships. */
    goOn: (userId: string, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const r = await own(tx, userId, id);
        if (r.status !== "paused") return;
        const because = r.paused?.because;
        const coffee = await coffeeOf(tx, r);
        const isThere =
          (because === "coffee_gone" || because === "way_gone") &&
          !["gone", "way_gone"].includes(whyNot(coffee, sizeOf(coffee, r), r.get) ?? "");
        if (because !== "customer" && !isThere) throw new Refused("changed_meanwhile", { why: because });
        await tx.regulars.change(id, { status: "active" });
        await planNext(tx, { ...r, status: "active", paused: null }, clock.now());
      }),

    /** One more tap, and it is over. A turn whose orders have closed is an order already. */
    stop: (userId: string, id: string): Promise<void> =>
      unit.run(SYSTEM, async (tx) => {
        const r = await own(tx, userId, id);
        if (r.status !== "stopped") await endRegular(tx, r, "customer", clock.now());
      }),
  };

  /**
   * What this wish costs each time at this shop, with the exact postage to their address. Refuses what cannot be: the page offers only what
   * the shop had a moment ago.
   */
  async function costOf(userId: string, id: string, w: RegularWish) {
    const { coffee, box } = await unit.run(SYSTEM, async (tx) => {
      const r = await own(tx, userId, id);
      const [found] = await tx.shopping.menu([w.variantId], { withoutRegular: id });
      const size = found && sizeOf(found, w);
      if (!found || !size || found.shop.id !== r.shopId) throw new NotFound("coffee");
      if (whyNot(found, size, null) === "gone") throw new Refused("sold_out");
      if (!size.grinds.includes(w.grind)) throw new Refused("changed_meanwhile", { field: "grind" });
      const { shop } = found;
      const fits = rhythmsFor(
        found.roasts,
        addDays(localTime(clock.now(), shop.timeZone).day, KNOWN_DAYS),
      ).includes(w.everyWeeks);
      if (!fits) throw new Refused("changed_meanwhile", { field: "everyWeeks" });
      if (howToGetIt(shop, w.get) !== w.get) throw new Refused("changed_meanwhile", { field: "get" });
      if (w.get === "pickup") return { coffee: found, box: null };
      if (!w.addressId) throw new Refused("invalid_request", { field: "address" });
      const to = (await tx.accounts.addresses(userId)).find((a) => a.id === w.addressId);
      if (!to) throw new Refused("changed_meanwhile", { field: "address" });
      if (!shop.market.shipsTo.includes(to.region))
        throw new Refused("does_not_ship_there", { region: to.region, shipsTo: shop.market.shipsTo });
      return {
        coffee: found,
        box: { from: addressOf(shop), to, parcel: parcelOf(shop, weightOf(found, w)) },
      };
    });
    const exact = box ? ((await orWithout(() => labels.price(box), null))?.price ?? null) : null;
    const { unit: one, shipping } = costNow(coffee, w, exact);
    return { unit: one, shipping, each: cents(one * w.quantity + shipping) };
  }
}

/** The first day of the rhythm after so many weeks of pause. */
function backOn(r: RegularOrder, open: Turn | null, coffee: MenuCoffee, weeks: number, now: Date): PlainDate {
  const from = open?.plannedOn ?? localTime(now, coffee.shop.timeZone).day;
  const [day] = daysOfRhythm(r.anchor, r.everyWeeks, addDays(from, weeks * 7), 1);
  return day ?? addDays(from, weeks * 7);
}

/** The next days as they stand on the page. Far away it is the day of the rhythm, near it is the roast. */
function comingDays(
  anchor: PlainDate,
  every: EveryWeeks,
  coffee: MenuCoffee,
  from: PlainDate,
  count: number,
  today: PlainDate,
): PlainDate[] {
  return daysOfRhythm(anchor, every, from, count).map(
    (day) =>
      roastFor(day, every, coffee.roasts, { quantity: 1, until: knownUntil(today) }).roast?.roastOn ??
      likelyDay(day, every, coffee.roasts),
  );
}

const SHOWN = 3;
/** The turn that waits and the two after it, also those that somebody skipped and could still bring back. */
async function comingTurns(tx: Tx, r: RegularOrder, coffee: MenuCoffee, now: Date): Promise<ComingTurn[]> {
  const open = await tx.regulars.openTurn(r.id);
  const today = localTime(now, coffee.shop.timeZone).day;
  const rows = await tx.regulars.turnsFrom(r.id, today);
  const lastDay = await tx.notices.lastOrderOn(r.shopId);
  const isCharged = (day: PlainDate) => rows.some((t) => t.plannedOn === day && t.status === "charged");
  const found: ComingTurn[] = [];
  for (const day of daysOfRhythm(r.anchor, r.everyWeeks, today, 2 * SHOWN + 8)) {
    if (found.length === SHOWN) break;
    if (isCharged(day)) continue;
    const row = rows.find((t) => t.plannedOn === day);
    const { roast } = roastFor(day, r.everyWeeks, coffee.roasts, { quantity: 1, until: knownUntil(today) });
    const likely = likelyDay(day, r.everyWeeks, coffee.roasts);
    const closes = (open?.plannedOn === day ? open.chargeAt : roast?.orderBy) ?? null;
    // The shop does not sell here anymore by then.
    if (isAfterLastDay(lastDay, { day, closes }, coffee.shop.timeZone)) break;
    if (open?.plannedOn === day) {
      const total = open.checkoutId ? (await tx.checkouts.get(open.checkoutId)).total : null;
      const state = open.status === "set_aside" || open.status === "card_failed" ? open.status : "planned";
      found.push({
        plannedOn: day,
        on: open.roastOn ?? likely,
        state,
        changeUntil: open.chargeAt,
        total: state === "planned" ? null : total,
      });
    } else if (row?.status === "skipped") {
      // Only their own word can be taken back, and only while orders are open.
      const canUndo =
        row.because === "customer" && (roast !== null || (open !== null && day > open.plannedOn));
      if (canUndo)
        found.push({
          plannedOn: day,
          on: roast?.roastOn ?? likely,
          state: "skipped",
          changeUntil: roast?.orderBy ?? null,
          total: null,
        });
    } else if (open && day > open.plannedOn) {
      found.push({
        plannedOn: day,
        on: roast?.roastOn ?? likely,
        state: "planned",
        changeUntil: null,
        total: null,
      });
    }
  }
  return found;
}

/** Somebody leaves, or we stop them: nothing of theirs goes on. */
export async function endAll(tx: Tx, userId: string, because: "customer" | "us", now: Date): Promise<void> {
  for (const id of await tx.regulars.ofPerson(userId)) {
    const r = await tx.regulars.get(id);
    if (r) await endRegular(tx, r, because, now);
  }
}
