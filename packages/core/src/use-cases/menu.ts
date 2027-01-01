import type { SaleNow } from "../catalog/coffee-now";
import type { CoffeeColor } from "../catalog/color";
import type { InAList } from "../catalog/in-order";
import type { FlavorFamily } from "../catalog/publish";
import type { Findable } from "../catalog/search";
import type { RoastLevel, Tasted } from "../catalog/taste";
import { milesBetween, type Place } from "../directory/near";
import type { OnSale, OpenRoast } from "../orders/bag";
import { type Door, type DoorWindow, type OpenDays, type OtherDay, windowsOn } from "../orders/hold";
import type { Address } from "../ports/shipping-labels";
import type { TaxFiler } from "../pricing/order-tax";
import { type OwnBox, type Parcel, sizeFor } from "../pricing/parcel";
import type { Stands } from "../quality/scorecard";
import { canComeOn } from "../regular/rhythm";
import type { Cents } from "../shared/money";
import { addDays, type PlainDate } from "../shared/plain-date";

// What the shops sell right now. The lists, a coffee's page, the bag and the checkout all read this, so a price
// or a date cannot differ between two pages.

/** A shop as customers see it. */
export interface MenuShop {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly status: "page_only" | "onboarding" | "active" | "paused" | "offboarded";
  readonly phone: string | null;
  readonly takesOrders: boolean;
  readonly pausedUntil: PlainDate | null;
  readonly timeZone: string;
  readonly market: MenuMarket;
  readonly neighborhood: { readonly slug: string; readonly name: string } | null;
  readonly street: string | null;
  readonly town: string | null;
  readonly region: string;
  readonly postalCode: string | null;
  readonly at: Place | null;
  readonly pickup: boolean;
  readonly pickupNote: string | null;
  readonly ships: boolean;
  readonly freeShippingFrom: Cents | null;
  readonly hours: readonly OpenHours[];
  readonly daysOff: readonly PlainDate[];
  /** Single days with other hours, or with a sentence of their own. */
  readonly otherDays: readonly OtherDay[];
  /** What a box costs to the middle of the market, by weight, the lightest first. */
  readonly postage: readonly BoxPrice[];
  /** The boxes it has measured. For the others there is a usual size. */
  readonly boxes: readonly OwnBox[];
  /** They roast after closing, so we ask later whether it is done. */
  readonly roastsLate: boolean;
  /** "I am here" rings there (App C.2). */
  readonly ringsHere: boolean;
  /** When the mail usually comes, in minutes after midnight. null: nobody has said. */
  readonly mailComesAt: number | null;
  /** Behind the others after two bad months, and only for its own customers after three (Web 13.3). */
  readonly stands: Stands;
}

/** Minutes after midnight. */
export interface OpenHours {
  readonly weekday: number;
  readonly opens: number;
  readonly closes: number;
}

export interface BoxPrice {
  readonly upToGrams: number;
  readonly price: Cents;
  readonly daysMin: number;
  readonly daysMax: number;
}

export interface MenuMarket {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  /** The city in its middle. An address there needs no town. */
  readonly city: string | null;
  readonly currency: string;
  readonly shipsTo: readonly string[];
  readonly holdDays: number;
  /** The shop was closed, or the bag was not ready: so many more days on which it is open. */
  readonly closedExtraDays: number;
  readonly readySaleDays: number;
  readonly taxFiledBy: TaxFiler;
  /** So long a shop has to answer before the customer decides. */
  readonly shopAnswerHours: number;
  readonly parcelLateDays: number;
  /** So long after getting it a customer can report a problem. */
  readonly reportDays: number;
  /** Up to this amount a rule may decide about a problem. */
  readonly autoApproveCents: number;
  readonly personFromReports: number;
  readonly batchFromReports: number;
  /** In so many working hours one of us answers. */
  readonly answerHours: number;
}

/**
 * What a customer was promised on the day of the order. It is frozen with the order (`orders.city_rules`), so another number
 * of the city counts for the next one.
 */
export type PromisedRules = Pick<
  MenuMarket,
  "holdDays" | "closedExtraDays" | "parcelLateDays" | "reportDays" | "shopAnswerHours"
>;
export const promisedOn = (m: MenuMarket): PromisedRules => ({
  holdDays: m.holdDays,
  closedExtraDays: m.closedExtraDays,
  parcelLateDays: m.parcelLateDays,
  reportDays: m.reportDays,
  shopAnswerHours: m.shopAnswerHours,
});
/** The shop of an order, with the rules that counted when it was placed. */
export const withPromised = <S extends { readonly market: MenuMarket }>(
  shop: S,
  rules: Partial<PromisedRules> | null,
): S => ({ ...shop, market: { ...shop.market, ...rules } });

/** Those that customers and shops read on their pages and in our emails. */
export const promisesOf = (m: MenuMarket) => ({
  holdDays: m.holdDays,
  closedDays: m.closedExtraDays,
  readyDays: m.readySaleDays,
  lateDays: m.parcelLateDays,
  reportDays: m.reportDays,
  shopHours: m.shopAnswerHours,
  answerHours: m.answerHours,
});

export interface MenuSize {
  readonly variantId: string;
  readonly label: string;
  readonly grams: number | null;
  readonly price: Cents;
  readonly available: boolean;
  readonly grinds: readonly string[];
  /** Roasted already and fresh enough to sell. */
  readonly shelf: { readonly bags: number; readonly roastedOn: PlainDate } | null;
}

export interface MenuCoffee {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly kind: "coffee" | "set";
  /** The coffees of a set. */
  readonly parts: readonly {
    readonly coffeeId: string;
    readonly slug: string;
    readonly name: string;
    readonly grams: number;
  }[];
  readonly shop: MenuShop;
  readonly status: "draft" | "published" | "archived";
  readonly saleState: "on_sale" | "sold_out" | "season_over";
  readonly taste: FlavorFamily | null;
  readonly roastLevel: RoastLevel | null;
  readonly notes: readonly string[];
  readonly origin: string | null;
  readonly producer: string | null;
  readonly process: string | null;
  readonly variety: string | null;
  readonly grownAt: string | null;
  readonly description: string | null;
  readonly decaf: boolean;
  readonly organic: boolean;
  readonly flavored: boolean;
  readonly ingredients: string | null;
  readonly allergens: string | null;
  /** Best from this many days after the roast, until this many. */
  readonly best: { readonly from: number; readonly until: number } | null;
  readonly place: number;
  /** `cut`: the bag alone, on nothing, for the app. Null: it could not be cut out. */
  readonly photos: readonly { readonly key: string; readonly alt: string; readonly cut: string | null }[];
  /** The field it stands on in the app. */
  readonly color: CoffeeColor;
  readonly sizes: readonly MenuSize[];
  /** Roasts with this coffee that still take orders, the next one first. */
  readonly roasts: readonly OpenRoast[];
  /** No roast after this day: the owner said until when, or the green coffee runs out (Web 8.2, 16.4). */
  readonly lastDay: PlainDate | null;
}

/** Customers can order this far ahead, so all roasts of the next weeks are known. */
export const WEEKS_AHEAD = 4;

/** Nobody can order this coffee after that roast. */
export const isLastRoastOf = (coffee: MenuCoffee, roastId: string, today: PlainDate): boolean =>
  coffee.lastDay !== null &&
  coffee.lastDay <= addDays(today, WEEKS_AHEAD * 7) &&
  coffee.roasts.at(-1)?.id === roastId;

/** They take orders, or they are back from their break before orders for this roast close. */
export const isThereFor = (
  shop: Pick<MenuShop, "takesOrders" | "pausedUntil" | "timeZone">,
  roast: { readonly roastOn: PlainDate; readonly orderBy: Date },
): boolean =>
  shop.takesOrders ||
  canComeOn(
    { day: roast.roastOn, closes: roast.orderBy },
    { why: "shop_away", backOn: shop.pausedUntil },
    shop.timeZone,
  );

/** The size that stands in a list: the first one that can be bought. */
export const mainSize = (coffee: MenuCoffee): MenuSize | null =>
  coffee.sizes.find((s) => s.available) ?? coffee.sizes[0] ?? null;

/** Bags on the shelf in any size, the freshest roast first. */
export const readyOf = (coffee: MenuCoffee): PlainDate | null =>
  coffee.shop.takesOrders
    ? (coffee.sizes
        .flatMap((s) => (s.shelf ? [s.shelf.roastedOn] : []))
        .sort((a, b) => (a < b ? 1 : -1))[0] ?? null)
    : null;

/** The roasts for which somebody can order it today, the next one first. */
export const roastsFor = (coffee: MenuCoffee): readonly OpenRoast[] =>
  coffee.shop.takesOrders && coffee.saleState === "on_sale"
    ? coffee.roasts.filter((r) => r.room === null || r.room > 0)
    : [];
export const nextRoastOf = (coffee: MenuCoffee): OpenRoast | null => roastsFor(coffee)[0] ?? null;

/** Whether somebody can buy it today, and if not, why. */
export function saleNow(coffee: MenuCoffee): SaleNow {
  const { shop } = coffee;
  if (coffee.status !== "published" || shop.status === "offboarded") return { is: "gone" };
  if (!shop.takesOrders) return { is: "shop_away", backOn: shop.pausedUntil };
  if (readyOf(coffee) !== null || nextRoastOf(coffee) !== null) return { is: "for_sale" };
  return { is: coffee.saleState === "season_over" ? "season_over" : "sold_out" };
}
/** Otherwise it stands in no list, and its own page says why. */
export const canBeBought = (coffee: MenuCoffee): boolean => saleNow(coffee).is === "for_sale";

/** What `lineNow` asks about one size. */
export function onSaleNow(coffee: MenuCoffee, size: MenuSize): OnSale {
  return {
    price: size.price,
    grinds: size.grinds,
    state:
      saleNow(coffee).is === "gone"
        ? "gone"
        : !size.available && size.shelf === null
          ? "size_gone"
          : coffee.saleState,
    shopTakesOrders: coffee.shop.takesOrders,
    shelf: size.shelf,
    roasts: size.available ? coffee.roasts : [],
  };
}

export type InList = MenuCoffee & InAList & Findable & Tasted;

/** The same coffee with what the lists, the search and "close in taste" want to know. */
export function forLists(coffee: MenuCoffee, from: Place | null): InList {
  const size = mainSize(coffee);
  return {
    ...coffee,
    roasteryId: coffee.shop.id,
    readyRoastedOn: readyOf(coffee),
    nextRoastOn: nextRoastOf(coffee)?.roastOn ?? null,
    miles: from && coffee.shop.at ? milesBetween(from, coffee.shop.at) : null,
    behind: coffee.shop.stands !== "with_others",
    roaster: coffee.shop.name,
    neighborhood: coffee.shop.neighborhood?.name ?? "",
    facts: [
      coffee.origin,
      coffee.producer,
      coffee.variety,
      coffee.process,
      coffee.taste?.replace("_", " "),
      coffee.decaf ? "decaf" : null,
      ...coffee.notes,
    ]
      .filter(Boolean)
      .join(" "),
    flavorFamily: coffee.taste ?? "chocolate_nutty",
    country: countryOf(coffee.origin),
    priceCents: size?.price ?? null,
  };
}

/** "Hambela, Guji, Ethiopia" is from Ethiopia. */
const countryOf = (origin: string | null): string | null => origin?.split(",").at(-1)?.trim() || null;

/** When this shop is open, for holds and pickup days. */
export const openDaysOf = (shop: MenuShop): OpenDays => ({
  weekdays: [...new Set(shop.hours.map((h) => h.weekday))],
  daysOff: shop.daysOff,
  otherDays: shop.otherDays,
});

/** The days on which the door stays closed, as they stand on a page: from a day until a day. */
export function closedDaysOf(shop: Pick<MenuShop, "daysOff" | "otherDays">): DaysInARow[] {
  const rows: { from: PlainDate; until: PlainDate }[] = [];
  const closed = new Set(shop.daysOff);
  for (const o of shop.otherDays) {
    if (o.isClosed) closed.add(o.day);
    else if (o.opens !== null || o.closes !== null) closed.delete(o.day);
  }
  for (const day of [...closed].sort()) {
    const last = rows.at(-1);
    if (last && addDays(last.until, 1) === day) last.until = day;
    else rows.push({ from: day, until: day });
  }
  return rows;
}
export interface DaysInARow {
  readonly from: PlainDate;
  readonly until: PlainDate;
}

/** The single days of a shop as they stand on a page, with all hours of the day. */
export const singleDaysOf = (
  shop: Door,
): {
  readonly day: PlainDate;
  readonly windows: DoorWindow[];
  readonly isDifferent: boolean;
  readonly note: string | null;
}[] =>
  shop.otherDays.map((o) => ({
    day: o.day,
    windows: windowsOn(shop, o.day),
    isDifferent: o.isClosed || o.opens !== null || o.closes !== null,
    note: o.note,
  }));

/** "Best from Apr 27 to May 18", counted from the roast. */
export const bestDays = (
  coffee: MenuCoffee,
  roastedOn: PlainDate,
): { readonly from: PlainDate; readonly until: PlainDate } | null =>
  coffee.best && {
    from: addDays(roastedOn, coffee.best.from),
    until: addDays(roastedOn, coffee.best.until),
  };

/** What a box of this weight costs. A heavier one than the last row costs what the last row says. */
export const boxPrice = (shop: MenuShop, grams: number): BoxPrice | null =>
  shop.postage.find((p) => grams <= p.upToGrams) ?? shop.postage.at(-1) ?? null;

/** What the label service has to know about a box of this shop with so much in it. */
export const parcelOf = (shop: Pick<MenuShop, "boxes">, grams: number): Parcel => ({
  grams,
  size: sizeFor(shop.boxes, grams),
});

/** Where a box of this shop starts. */
export const addressOf = (shop: MenuShop): Address => ({
  recipient: shop.name,
  street: shop.street ?? "",
  unit: null,
  city: shop.town ?? "",
  region: shop.region,
  postalCode: shop.postalCode ?? "",
});
