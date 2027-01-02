import type { SaleNow as SaleInCore } from "@eightblocks/core/live";
import { z } from "zod";
import {
  Cents,
  CityPromises,
  CoffeeLook,
  Day,
  DayRange,
  Done,
  Moment,
  OpenWindow,
  OtherDayShown,
  Photo,
  Taste,
  YourTaste,
} from "./common";
import { endpoint } from "./endpoint";
import { OrderNow } from "./order-now";

// Finding coffee and roasteries, without an account (Web group 1).

/** A neighborhood by its short name. The device keeps the exact position to itself. */
export const Near = z.string().trim().max(60).optional();
export const Market = z.string().trim().min(1).max(40);
/** Words in an address: ?decaf=1 */
const Yes = z.literal("1").optional();

export const PlacePoint = z.object({ lat: z.number(), lng: z.number() });

export const ShopName = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  neighborhood: z.string().nullable(),
});

/** A coffee in a list. It is ready, or it has a next roast. Otherwise it stands in no list. */
export const CoffeeCard = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  shop: ShopName,
  taste: Taste.nullable(),
  decaf: z.boolean(),
  notes: z.array(z.string()),
  photo: Photo.nullable(),
  look: CoffeeLook,
  priceCents: Cents,
  miles: z.number().nullable(),
  /** The day the bags on the shelf were roasted. */
  ready: Day.nullable(),
  roast: z.object({ on: Day, orderBy: Moment }).nullable(),
});
export type CoffeeCard = z.infer<typeof CoffeeCard>;

/** "Next roasts": one line for each roastery. */
export const RoastLine = z.object({
  shop: ShopName,
  miles: z.number().nullable(),
  timeZone: z.string(),
  on: Day,
  orderBy: Moment,
  coffees: z.array(z.string()),
  photos: z.array(Photo),
  /** Of the first coffee in it. */
  look: CoffeeLook,
});
export type RoastLine = z.infer<typeof RoastLine>;

/** A roastery in a list, with or without an account here. */
export const RoasterLine = z.object({
  slug: z.string(),
  name: z.string(),
  area: z.string().nullable(),
  miles: z.number().nullable(),
  at: PlacePoint.nullable(),
  /** It takes orders here now. */
  open: z.boolean(),
  /** It is here, but takes a break. */
  away: z.object({ until: Day.nullable() }).nullable(),
  pickup: z.boolean(),
  nextRoast: Day.nullable(),
  ready: z.number(),
  coffees: z.number(),
  photo: Photo.nullable(),
  /** The coffee of the next roast, or one that is ready. null: nothing can be bought there. */
  look: CoffeeLook.nullable(),
  prices: z.object({ from: Cents, until: Cents }).nullable(),
  sellsOnline: z.boolean().nullable(),
  checkedOn: Day.nullable(),
});
export type RoasterLine = z.infer<typeof RoasterLine>;

export const MarketName = z.object({ slug: z.string(), name: z.string(), today: Day, city: z.string() });
export const PlaceName = z.object({ slug: z.string(), name: z.string() });

export const home = endpoint({
  id: "home",
  method: "GET",
  path: "/v1/shop/home",
  door: "everybody",
  what: "The first page: the next roasts, what is ready, what is roasted this week, who is near.",
  query: z.object({ market: Market.optional(), near: Near }),
  answer: z.object({
    market: MarketName,
    place: PlaceName.nullable(),
    /** Signed in: the order that is on its way. */
    live: z
      .object({
        number: z.string(),
        shop: z.string(),
        timeZone: z.string(),
        coffee: z.string(),
        more: z.number(),
        photo: Photo.nullable(),
        look: CoffeeLook,
        get: z.enum(["pickup", "shipping"]),
        state: OrderNow,
        orderedOn: Day,
        roastOn: Day.nullable(),
        pickupFrom: Moment.nullable(),
        holdUntil: Day.nullable(),
        arrives: DayRange.nullable(),
        today: Day,
      })
      .nullable(),
    roasts: z.array(RoastLine),
    /** The next roasts are from shops this person knows. */
    ownRoasts: z.boolean(),
    again: z.array(z.object({ coffee: CoffeeCard, boughtOn: Day })),
    /** What the shops this person knows put on their menu in the last weeks, and they have not had. Only the app shows it (App 2.6). */
    newFromTheirs: z.array(CoffeeCard),
    /** The last coffee at home is almost gone, and this one comes in time. Null: there is enough, or something is on its way. */
    runsOut: z
      .object({
        name: z.string(),
        on: Day,
        /** Null: not the same coffee, but one they know. */
        same: z.boolean(),
        coffee: CoffeeCard,
        timeZone: z.string(),
        get: z.enum(["pickup", "shipping"]),
        /** Somebody is behind the counter until then, today. */
        openUntil: Moment.nullable(),
      })
      .nullable(),
    /** Coffees of the taste they like best. Null: we do not know it yet. */
    taste: YourTaste.extend({ coffees: z.array(CoffeeCard) }).nullable(),
    ready: z.array(CoffeeCard),
    week: z.array(CoffeeCard),
    roasters: z.array(RoasterLine),
    roastersInAll: z.number(),
    /** What a first order at a roaster takes off, if we give anything these days. */
    firstOrderCents: Cents.nullable(),
  }),
});
export type Home = z.infer<typeof home.answer>;

export const CoffeeFilter = z.object({
  market: Market,
  near: Near,
  when: z.enum(["ready", "week"]).optional(),
  taste: Taste.optional(),
  miles: z.coerce.number().int().min(1).max(100).optional(),
  decaf: Yes,
  pickup: Yes,
});

export const listCoffees = endpoint({
  id: "listCoffees",
  method: "GET",
  path: "/v1/shop/coffees",
  door: "everybody",
  what: "Coffees that can be bought now. Ready ones first, then the next roast, then the closest.",
  query: CoffeeFilter.extend({
    from: z.coerce.number().int().min(0).max(5000).default(0),
    count: z.coerce.number().int().min(1).max(60).default(24),
  }),
  answer: z.object({
    market: MarketName,
    place: PlaceName.nullable(),
    total: z.number(),
    shops: z.number(),
    coffees: z.array(CoffeeCard),
  }),
});

export const CoffeeSize = z.object({
  variantId: z.string(),
  label: z.string(),
  grams: z.number().nullable(),
  priceCents: Cents,
  grinds: z.array(z.string()),
  /** Bags of this size are on the shelf, roasted on this day. */
  ready: Day.nullable(),
  /** It can be had from a roast. */
  fromRoast: z.boolean(),
});

export const Brew = z.object({
  method: z.enum(["v60", "chemex", "french_press", "aeropress", "espresso", "drip", "cold_brew"]),
  coffeeGrams: z.number(),
  waterGrams: z.number(),
  waterCelsius: z.number().nullable(),
  grind: z.string().nullable(),
  /** `at`: so many seconds after the first pour. `toGrams`: pour until the scale shows it. */
  steps: z.array(z.object({ at: z.number(), text: z.string(), toGrams: z.number().nullable() })),
});

/** Who sells it, as the law wants it on the page. */
export const Seller = z.object({
  legalName: z.string().nullable(),
  address: z.string().nullable(),
  phone: z.string().nullable(),
});

/** Nobody should drink a coffee of this roast day. It stands at the top of the page for thirty days, for bags from the counter, too. */
export const Warning = z.object({ id: z.string(), coffee: z.string(), roastedOn: Day });

const SaleNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("for_sale") }),
  z.object({ is: z.literal("sold_out") }),
  z.object({ is: z.literal("season_over") }),
  z.object({ is: z.literal("shop_away"), backOn: Day.nullable() }),
  z.object({ is: z.literal("gone") }),
]) satisfies z.ZodType<SaleInCore>;

export const getCoffee = endpoint({
  id: "getCoffee",
  method: "GET",
  path: "/v1/shop/roasters/:shop/coffees/:coffee",
  door: "everybody",
  what: "One coffee: what it costs, when it can be had, how it tastes.",
  params: z.object({ shop: z.string(), coffee: z.string() }),
  query: z.object({ near: Near }),
  answer: z.object({
    id: z.string(),
    slug: z.string(),
    name: z.string(),
    market: MarketName,
    shop: ShopName.extend({
      timeZone: z.string(),
      miles: z.number().nullable(),
      hours: z.array(OpenWindow),
      pickup: z.boolean(),
      ships: z.boolean(),
      shipsTo: z.array(z.string()),
    }),
    taste: Taste.nullable(),
    roastLevel: z.enum(["light", "medium", "dark"]).nullable(),
    notes: z.array(z.string()),
    description: z.string().nullable(),
    origin: z.string().nullable(),
    producer: z.string().nullable(),
    process: z.string().nullable(),
    variety: z.string().nullable(),
    grownAt: z.string().nullable(),
    decaf: z.boolean(),
    organic: z.boolean(),
    ingredients: z.string().nullable(),
    allergens: z.string().nullable(),
    photos: z.array(Photo),
    look: CoffeeLook,
    warnings: z.array(Warning),
    /** What is in a set. Empty for a coffee. */
    set: z.array(z.object({ slug: z.string(), name: z.string(), grams: z.number() })),
    sizes: z.array(CoffeeSize),
    /** Whether it can be bought (`packages/core/src/catalog/coffee-now.ts`). */
    state: SaleNow,
    ready: z
      .object({
        roastedOn: Day,
        /** Today until this moment, or from the next opening. */
        pickupFrom: Moment.nullable(),
        pickupUntil: Moment.nullable(),
        best: DayRange.nullable(),
        ships: z.object({ leavesOn: Day, arrives: DayRange }).nullable(),
      })
      .nullable(),
    roast: z
      .object({
        on: Day,
        orderBy: Moment,
        pickupFrom: Moment,
        best: DayRange.nullable(),
        /** An earlier roast is full. This one is the next. */
        insteadOf: Day.nullable(),
      })
      .nullable(),
    /** It is roasted often enough to come again and again (12.6). */
    regularly: z.boolean(),
    shippingCents: Cents.nullable(),
    freeShippingFromCents: Cents.nullable(),
    /** This person gets the first-order discount here. */
    firstOrderCents: Cents.nullable(),
    /** Every way to brew it that the shop wrote down, the most usual one first. */
    brews: z.array(Brew),
    more: z.array(CoffeeCard),
    coffeesHere: z.number(),
    similar: z.array(CoffeeCard),
    seller: Seller,
  }),
});
export type CoffeePage = z.infer<typeof getCoffee.answer>;

export const RoasterFilter = z.object({
  market: Market,
  near: Near,
  q: z.string().trim().max(60).optional(),
  /** Only who takes orders here. */
  open: Yes,
  pickup: Yes,
  /** Only this neighborhood. */
  area: z.string().trim().max(60).optional(),
});

export const listRoasters = endpoint({
  id: "listRoasters",
  method: "GET",
  path: "/v1/shop/roasters",
  door: "everybody",
  what: "All roasteries, also those that have not joined. The closest first, or who roasts next.",
  query: RoasterFilter.extend({
    from: z.coerce.number().int().min(0).max(5000).default(0),
    count: z.coerce.number().int().min(1).max(60).default(9),
  }),
  answer: z.object({
    market: MarketName.extend({ center: PlacePoint }),
    place: PlaceName.extend({ at: PlacePoint.nullable() }).nullable(),
    total: z.number(),
    open: z.number(),
    /** Every roastery on our list, whatever the filter says. */
    inAll: z.number(),
    roasters: z.array(RoasterLine),
    /** All that fit the filter, for the map. */
    pins: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        at: PlacePoint,
        open: z.boolean(),
        nextRoast: Day.nullable(),
      }),
    ),
  }),
});

const PlanLine = z.object({
  on: Day,
  orderBy: Moment,
  pickupFrom: Moment,
  coffees: z.array(
    z.object({ slug: z.string(), name: z.string(), photo: Photo.nullable(), look: CoffeeLook }),
  ),
});

export const getRoaster = endpoint({
  id: "getRoaster",
  method: "GET",
  path: "/v1/shop/roasters/:shop",
  door: "everybody",
  what: "The page of one roastery: its menu and roast plan, or what is publicly known about it.",
  params: z.object({ shop: z.string() }),
  query: z.object({ near: Near }),
  answer: z.object({
    kind: z.enum(["shop", "listing"]),
    id: z.string().nullable(),
    slug: z.string(),
    name: z.string(),
    market: MarketName,
    timeZone: z.string(),
    area: PlaceName.nullable(),
    miles: z.number().nullable(),
    at: PlacePoint.nullable(),
    street: z.string().nullable(),
    town: z.string().nullable(),
    region: z.string().nullable(),
    postalCode: z.string().nullable(),
    phone: z.string().nullable(),
    website: z.string().nullable(),
    story: z.string().nullable(),
    instagram: z.string().nullable(),
    /** A page without orders that its owner keeps up to date. Null: nobody has said that it is theirs. */
    confirmedOn: Day.nullable(),
    photos: z.array(Photo),
    warnings: z.array(Warning),
    /** Those of the next seven days, those of every week, and single days that are different (`ShopBrief`). */
    hours: z.array(OpenWindow),
    week: z.array(OpenWindow),
    closedDays: z.array(DayRange),
    otherDays: z.array(OtherDayShown),
    roastDays: z.array(z.number()),
    pickup: z.boolean(),
    pickupNote: z.string().nullable(),
    ships: z.boolean(),
    shipsTo: z.array(z.string()),
    shippingCents: Cents.nullable(),
    freeShippingFromCents: Cents.nullable(),
    open: z.boolean(),
    away: z.object({ until: Day.nullable(), why: z.string().nullable() }).nullable(),
    firstOrderCents: Cents.nullable(),
    since: Day.nullable(),
    /** Signed in: this person follows them. */
    following: z.boolean().nullable(),
    ready: z.array(CoffeeCard),
    fromRoasts: z.array(CoffeeCard),
    plan: z.array(PlanLine),
    /** Mugs and the like: shown, sold only at the counter. */
    counterItems: z.array(
      z.object({ name: z.string(), priceCents: Cents, isFrom: z.boolean(), photo: Photo.nullable() }),
    ),
    prices: z.object({ from: Cents, until: Cents }).nullable(),
    sellsOnline: z.boolean().nullable(),
    roastNote: z.string().nullable(),
    checkedOn: Day.nullable(),
    /** Others who take orders today. */
    nearby: z.array(RoasterLine),
    seller: Seller,
  }),
});
export type RoasterPage = z.infer<typeof getRoaster.answer>;

export const getArea = endpoint({
  id: "getArea",
  method: "GET",
  path: "/v1/shop/areas/:area",
  door: "everybody",
  what: "One neighborhood: who roasts there, what can be picked up there.",
  params: z.object({ area: z.string() }),
  query: z.object({ market: Market }),
  answer: z.object({
    market: MarketName,
    area: PlaceName.extend({ at: PlacePoint.nullable(), kind: z.enum(["city_area", "suburb"]) }),
    roasters: z.array(RoasterLine),
    open: z.number(),
    /** Weekdays on which somebody hands over coffee there. */
    pickupDays: z.array(z.number()),
    coffees: z.array(CoffeeCard),
    around: z.array(PlaceName.extend({ roasters: z.number() })),
  }),
});

export const listAreas = endpoint({
  id: "listAreas",
  method: "GET",
  path: "/v1/shop/areas",
  door: "everybody",
  what: "Neighborhoods and ZIP codes by name. Without a question all of them, so a device finds its own.",
  query: z.object({ market: Market, q: z.string().trim().max(60).optional() }),
  answer: z.object({
    market: MarketName.extend({ center: PlacePoint, nearbyMiles: z.number() }),
    areas: z.array(
      PlaceName.extend({ at: PlacePoint.nullable(), town: z.string(), zips: z.array(z.string()) }),
    ),
    /** A ZIP or town that we know is too far away. */
    far: z.object({ name: z.string(), at: PlacePoint, miles: z.number() }).nullable(),
    /** Another city is open, or opens soon (12.11). */
    moreCities: z.boolean(),
  }),
});

export const search = endpoint({
  id: "search",
  method: "GET",
  path: "/v1/shop/search",
  door: "everybody",
  what: "Coffees and roasteries by their words. If nothing fits, what is close in taste.",
  query: z.object({ market: Market, near: Near, q: z.string().trim().max(80) }),
  answer: z.object({
    market: MarketName,
    place: PlaceName.nullable(),
    coffees: z.array(CoffeeCard),
    roasters: z.array(RoasterLine),
    /** Who sells the coffees that were found. */
    sellers: z.array(RoasterLine),
    close: z.array(CoffeeCard),
    taste: Taste.nullable(),
    coffeesInAll: z.number(),
  }),
});

/** eightblocks.market/bluedoor, on a card, a bag or a sign (Web 8.9). */
export const findShopLink = endpoint({
  id: "findShopLink",
  method: "GET",
  path: "/v1/shop/links/:name",
  door: "everybody",
  what: "Which roastery a short address belongs to.",
  params: z.object({ name: z.string().max(60) }),
  answer: z.object({ slug: z.string(), market: z.string() }),
});
export const openShopLink = endpoint({
  id: "openShopLink",
  method: "POST",
  path: "/v1/shop/links/:name",
  door: "everybody",
  what: "Somebody came through the shop's own code or link. This browser remembers it: their orders are free of fees.",
  params: z.object({ name: z.string().max(60) }),
  body: z.object({ how: z.enum(["qr", "link"]) }),
  answer: Done,
});

export const joinWaitlist = endpoint({
  id: "joinWaitlist",
  method: "POST",
  path: "/v1/shop/waitlist",
  door: "everybody",
  limit: { most: 20, per: "day" },
  what: "One email on the day it happens: a coffee is back, a shop is back, a roastery opens here.",
  body: z
    .object({
      about: z.enum([
        "product_back",
        "roastery_back",
        "listing_opens",
        "area_opens",
        "region_ships",
        "search_match",
        "home_roaster",
      ]),
      /** Who is signed in does not type it. */
      email: z.email().max(200).nullish(),
      productId: z.uuid().nullish(),
      roasteryId: z.uuid().nullish(),
      listing: z.string().max(100).nullish(),
      /** The words, the area or the state, and the city whose page they were on. */
      words: z.string().trim().max(80).nullish(),
      market: z.string().max(60).nullish(),
    })
    .refine(
      (b) => b.about === "home_roaster" || b.productId || b.roasteryId || b.listing || (b.words && b.market),
      { error: "about what?" },
    ),
  answer: Done,
});

export const followByEmail = endpoint({
  id: "followByEmail",
  method: "POST",
  path: "/v1/shop/roasters/:shop/follow",
  door: "everybody",
  limit: { most: 20, per: "day" },
  what: "Hear before each roast, with only an email and no account.",
  params: z.object({ shop: z.string() }),
  body: z.object({ email: z.email().max(200) }),
  answer: Done,
});

export const listingSeen = endpoint({
  id: "listingSeen",
  method: "POST",
  path: "/v1/shop/listings/:listing/events",
  door: "everybody",
  what: "Counts a view or a click on the page of a roastery that has not joined.",
  params: z.object({ listing: z.string() }),
  body: z.object({
    kind: z.enum(["view", "outbound_click", "directions_click", "nearby_roastery_click"]),
  }),
  answer: Done,
});

export const reportListing = endpoint({
  id: "reportListing",
  method: "POST",
  path: "/v1/shop/listings/:listing/reports",
  door: "everybody",
  limit: { most: 5, per: "day" },
  what: "Something on the page of a roastery is wrong, or the owner wants it gone.",
  params: z.object({ listing: z.string() }),
  body: z.object({
    kind: z.enum(["facts", "closed_for_good", "does_not_roast", "old_price", "remove_my_page"]),
    body: z.string().trim().max(2000).nullish(),
    email: z.email().max(200).nullish(),
  }),
  answer: Done,
});

export const reportConcern = endpoint({
  id: "reportConcern",
  method: "POST",
  path: "/v1/shop/concerns",
  door: "everybody",
  limit: { most: 5, per: "day" },
  what: "A concern about a roastery: food safety, a false date, somebody pretends to be them.",
  body: z.object({
    roasteryId: z.uuid(),
    kind: z.enum(["food_safety", "false_date", "identity", "other"]),
    body: z.string().trim().min(3).max(4000),
    email: z.email().max(200).nullish(),
  }),
  answer: Done,
});

export const howItWorks = endpoint({
  id: "howItWorks",
  method: "GET",
  path: "/v1/shop/how",
  door: "everybody",
  what: "What holds in this city, and one bag that can be ordered now, with its dates.",
  query: z.object({ market: Market.optional() }),
  answer: z.object({
    market: MarketName,
    shipsTo: z.array(z.string()),
    /** Off the first order at each roaster. null: not now. */
    firstOrderCents: Cents.nullable(),
    example: z
      .object({
        name: z.string(),
        slug: z.string(),
        shop: ShopName,
        timeZone: z.string(),
        orderBy: Moment,
        roastOn: Day,
        pickupFrom: Moment,
        pickup: z.boolean(),
        ships: z.boolean(),
        best: DayRange.nullable(),
      })
      .nullable(),
  }),
});

export const listCities = endpoint({
  id: "listCities",
  method: "GET",
  path: "/v1/shop/cities",
  door: "everybody",
  what: "Every city that is open, and those that open soon. `q`: a town or a ZIP code, and which of them is the closest.",
  query: z.object({ q: z.string().trim().max(60).optional() }),
  answer: z.object({
    cities: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        isOpen: z.boolean(),
        /** The town in its middle, "Milwaukee, WI". Whoever waits for it is found by that. */
        middle: z.string(),
        center: PlacePoint,
        nearbyMiles: z.number(),
        roasters: z.number(),
        takeOrders: z.number(),
      }),
    ),
    /** What `q` stands for. `city`: the one whose roasters are near. null: none of them. */
    found: z
      .object({
        name: z.string(),
        at: PlacePoint,
        city: z.string().nullable(),
        /** A neighborhood of ours, so the closest roasters stand first. */
        area: PlaceName.nullable(),
        /** To the middle of the closest open city. */
        miles: z.number(),
      })
      .nullable(),
  }),
});
export type Cities = z.infer<typeof listCities.answer>;

export const publicAddresses = endpoint({
  id: "publicAddresses",
  method: "GET",
  path: "/v1/shop/addresses",
  door: "everybody",
  what: "Every page that a search engine may show: coffees while they are on sale, roasteries, neighborhoods with one.",
  answer: z.object({
    markets: z.array(
      z.object({
        slug: z.string(),
        areas: z.array(z.string()),
        roasters: z.array(z.object({ slug: z.string(), changedAt: Moment })),
        coffees: z.array(z.object({ shop: z.string(), slug: z.string(), changedAt: Moment })),
      }),
    ),
  }),
});

const CityInShort = z.object({
  slug: z.string(),
  name: z.string(),
  city: z.string(),
  /** "IL" */
  region: z.string(),
  promises: CityPromises,
});

export const shopStatus = endpoint({
  id: "shopStatus",
  method: "GET",
  path: "/v1/shop/status",
  door: "everybody",
  what: "What every page needs: which cities there are, and whether something is switched off.",
  answer: z.object({
    markets: z.array(CityInShort),
    /**
     * While no city is open yet: the one that opens first. Our policies and signing in need its promises, and nothing of it can be
     * opened. Otherwise null.
     */
    first: CityInShort.nullable(),
    /** There is something to choose: a second city is open, or opens soon. */
    moreCities: z.boolean(),
    /** Besides a code by email. */
    signInWith: z.array(z.enum(["apple", "google"])),
    checkoutClosed: z.boolean(),
    /** Who we are: on every policy, and next to "Report a concern". */
    company: z.object({ address: z.string(), phone: z.string(), email: z.string() }),
    /** The terms count since this day. null: since the first one. And what comes, if we have written to everybody. */
    terms: z.object({
      since: Day.nullable(),
      coming: z.object({ on: Day, changes: z.array(z.string()) }).nullable(),
    }),
    banner: z.string().nullable(),
    oldestApp: z.string().nullable(),
    oldestRoasterApp: z.string().nullable(),
  }),
});

export type ShopStatus = z.infer<typeof shopStatus.answer>;

export const StopTopic = z.enum([
  "roast_days",
  "new_coffee",
  "openings",
  "one_question",
  "tell_me_when",
  "offers",
  "listing_report",
  "from_roaster",
  "points",
  "everything",
]);
const StopAnswer = z.object({
  topic: StopTopic,
  shop: z.string().nullable(),
  /** "d…a@example.com" */
  email: z.string(),
  stopped: z.boolean(),
  /** The other kinds that can be stopped here too. */
  others: z.array(z.object({ topic: StopTopic, on: z.boolean() })),
});
export const stopEmails = endpoint({
  id: "stopEmails",
  method: "POST",
  path: "/v1/shop/stop/:token",
  door: "everybody",
  limit: "none",
  what: "Stops these emails. The button of the mail program calls it too.",
  params: z.object({ token: z.string().max(400) }),
  query: z.object({ all: Yes, topic: StopTopic.optional() }),
  answer: StopAnswer,
});
export const startEmailsAgain = endpoint({
  id: "startEmailsAgain",
  method: "DELETE",
  path: "/v1/shop/stop/:token",
  door: "everybody",
  what: "Takes it back.",
  params: z.object({ token: z.string().max(400) }),
  query: z.object({ topic: StopTopic.optional() }),
  answer: StopAnswer,
});
