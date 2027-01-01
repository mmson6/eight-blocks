import type { CoffeeNow as CoffeeInCore } from "@eightblocks/core/live";
import { z } from "zod";
import { Cents, CoffeeColor, CoffeeLook, Day, Done, Grind, Moment, Photo, Taste } from "./common";
import { endpoint } from "./endpoint";

// The coffees of a shop (Web 8.1 to 8.5, 8.11 to 8.17, 8.20 to 8.24). What a bag leaves is for whoever may see the
// numbers: `keeps` is null for staff, and wherever a number is missing.

const shop = z.object({ shop: z.string().max(80) });
const byId = shop.extend({ id: z.uuid() });
const text = (max: number) => z.string().trim().max(max);

export const RoastLevel = z.enum(["light", "medium", "dark"]);
/** How it stands, for its team. Each situation is explained in `packages/core/src/catalog/coffee-now.ts`. */
export const CoffeeNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("draft") }),
  z.object({ is: z.literal("archived") }),
  z.object({ is: z.literal("on_sale"), next: Day.nullable() }),
  z.object({ is: z.literal("out_once"), on: Day, back: Day.nullable(), part: z.string().nullable() }),
  z.object({ is: z.literal("sold_out"), part: z.string().nullable() }),
  z.object({ is: z.literal("season_over") }),
]) satisfies z.ZodType<CoffeeInCore>;
/** Without these it cannot go on sale. */
export const CoffeeMissing = z.enum([
  "name",
  "taste",
  "price",
  "roast_day",
  "ingredients",
  "organic_certificate",
]);
export type CoffeeMissing = z.infer<typeof CoffeeMissing>;
/** Pointed out, and nothing stops. */
export const CoffeeWarning = z.enum(["no_photo", "unusual_price", "leads_elsewhere"]);
export type CoffeeWarning = z.infer<typeof CoffeeWarning>;
export const BrewMethod = z.enum([
  "v60",
  "chemex",
  "french_press",
  "aeropress",
  "espresso",
  "drip",
  "cold_brew",
]);
export type BrewMethod = z.infer<typeof BrewMethod>;

/** What one bag leaves after beans, bag, card fee and commission. */
export const Keeps = z.object({ counter: Cents, again: Cents, first: Cents });
export type Keeps = z.infer<typeof Keeps>;

export const ReadyBags = z.object({ bags: z.number(), roastedOn: Day });

export const SizeOfCoffee = z.object({
  id: z.string(),
  label: z.string(),
  grams: z.number(),
  cents: Cents,
  grinds: z.array(Grind),
  available: z.boolean(),
  ready: ReadyBags.nullable(),
  keeps: Keeps.nullable(),
});
export type SizeOfCoffee = z.infer<typeof SizeOfCoffee>;

/** What somebody behind the counter asks about a coffee. */
export const AroundCoffee = z.object({
  /** The color of its field, and its bag without what stood around it. */
  look: CoffeeLook,
  /** Its next roast, with the bags that are ordered from it. */
  next: z.object({ on: Day, bags: z.number() }).nullable(),
  /** The one after that. */
  after: Day.nullable(),
  /** So many people want to hear when it is back. */
  asked: z.number(),
  /** "Would buy it again", from people who drank it. */
  again: z.object({ yes: z.number(), of: z.number() }).nullable(),
});

export const CoffeeLine = AroundCoffee.extend({
  id: z.string(),
  name: z.string(),
  kind: z.enum(["coffee", "set"]),
  state: CoffeeNow,
  photo: Photo.nullable(),
  taste: Taste.nullable(),
  notes: z.array(z.string()),
  /** Weekdays of its roasts, 0 is Sunday. */
  days: z.array(z.number()),
  sizes: z.array(SizeOfCoffee),
  missing: z.array(CoffeeMissing),
  warnings: z.array(CoffeeWarning),
  /** Bags in roasts that are not done. */
  ordered: z.number(),
  /** The importer has no more of its green, and this is the last day it lasts. Only for whoever may see the numbers. */
  greenEndsOn: Day.nullable(),
});
export type CoffeeLine = z.infer<typeof CoffeeLine>;

export const RoastDayBrief = z.object({ id: z.string(), weekday: z.number(), everyWeeks: z.number() });

export const listShopCoffees = endpoint({
  id: "listShopCoffees",
  method: "GET",
  path: "/v1/roaster/:shop/coffees",
  door: "staff",
  weType: true,
  what: "Everything on the shelf of a shop, also drafts and what is archived, in the shop's own order.",
  params: shop,
  answer: z.object({
    coffees: z.array(CoffeeLine),
    days: z.array(RoastDayBrief),
    /** Differences in their own store that wait for a yes. */
    storeChanges: z.number(),
    /** The numbers are there, so "You keep" can be shown. */
    seesNumbers: z.boolean(),
    /** We can read a label from a photo. */
    readsLabels: z.boolean(),
  }),
});

export const BrewStep = z.object({
  /** Seconds after the first pour. */
  at: z.number().int().min(0).max(172_800),
  /** What the scale shows afterwards. */
  toGrams: z.number().int().min(0).max(20_000).nullable(),
  text: text(140).min(1),
});
export const Recipe = z.object({
  method: BrewMethod,
  coffeeGrams: z.number().min(1).max(2000),
  waterGrams: z.number().int().min(10).max(20_000),
  /** Degrees Fahrenheit. */
  waterF: z.number().int().min(32).max(212).nullable(),
  grind: z.enum(["fine", "medium_fine", "medium", "coarse"]).nullable(),
  steps: z.array(BrewStep).max(20),
});
export type Recipe = z.infer<typeof Recipe>;

export const CoffeePhoto = z.object({
  id: z.string(),
  url: z.string(),
  alt: z.string(),
  /** We turned it away, and why. */
  turnedAway: z.enum(["text_in_picture", "not_yours", "too_small", "not_coffee"]).nullable(),
  /** In the app the bag stands alone on its color. false: we could not cut it out of this photo. null: that takes a minute. */
  bagFound: z.boolean().nullable(),
});

export const CoffeeSheet = AroundCoffee.extend({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  kind: z.enum(["coffee", "set"]),
  state: CoffeeNow,
  taste: Taste.nullable(),
  roastLevel: RoastLevel.nullable(),
  notes: z.array(z.string()),
  decaf: z.boolean(),
  organic: z.boolean(),
  /** Their certificate is here and accepted. */
  organicPaper: z.boolean(),
  flavored: z.boolean(),
  ingredients: z.string().nullable(),
  allergens: z.string().nullable(),
  origin: z.string().nullable(),
  producer: z.string().nullable(),
  process: z.string().nullable(),
  variety: z.string().nullable(),
  grownAt: z.string().nullable(),
  harvest: z.string().nullable(),
  description: z.string().nullable(),
  bestFrom: z.number().nullable(),
  bestUntil: z.number().nullable(),
  maxBags: z.number().nullable(),
  onSaleFrom: Day.nullable(),
  onSaleUntil: Day.nullable(),
  /** The field it stands on in the app, and what follows from its taste when the shop has not chosen. */
  color: CoffeeColor.nullable(),
  colorByTaste: CoffeeColor,
  /** Ids of roast days. */
  days: z.array(z.string()),
  sizes: z.array(SizeOfCoffee),
  photos: z.array(CoffeePhoto),
  recipes: z.array(Recipe),
  /** What it is made of, for whoever sees the numbers. */
  madeOf: z
    .array(
      z.object({
        lotId: z.string(),
        name: z.string(),
        lot: z.string().nullable(),
        shareBps: z.number(),
        centsPerLb: Cents.nullable(),
        lbInShop: z.number().nullable(),
      }),
    )
    .nullable(),
  lossBps: z.number().nullable(),
  /** The parts of a set. */
  set: z.array(z.object({ coffee: z.string(), name: z.string(), grams: z.number() })),
  missing: z.array(CoffeeMissing),
  warnings: z.array(CoffeeWarning),
  ordered: z.number(),
  /** Ever bought here. Then it can only be archived. */
  sold: z.object({ bags: z.number(), people: z.number() }),
  changedAt: Moment,
  changedBy: z.string().nullable(),
  allDays: z.array(RoastDayBrief),
});
export type CoffeeSheet = z.infer<typeof CoffeeSheet>;

export const getShopCoffee = endpoint({
  id: "getShopCoffee",
  method: "GET",
  path: "/v1/roaster/:shop/coffees/:id",
  door: "staff",
  weType: true,
  what: "One coffee with everything its owner can change.",
  params: byId,
  answer: CoffeeSheet,
});

/** What the page says after a change. */
export const CoffeeState = z.object({
  id: z.string(),
  /** Customers see it. A coffee that lost something it needs is a draft again. */
  isOnPage: z.boolean(),
  missing: z.array(CoffeeMissing),
  warnings: z.array(CoffeeWarning),
});

const CoffeeFields = z.object({
  name: text(80),
  taste: Taste.nullable(),
  roastLevel: RoastLevel.nullable(),
  notes: z.array(text(40)).max(6),
  decaf: z.boolean(),
  organic: z.boolean(),
  flavored: z.boolean(),
  ingredients: text(500).nullable(),
  allergens: text(200).nullable(),
  origin: text(120).nullable(),
  producer: text(120).nullable(),
  process: text(80).nullable(),
  variety: text(120).nullable(),
  grownAt: text(60).nullable(),
  harvest: text(60).nullable(),
  description: text(2000).nullable(),
  bestFrom: z.number().int().min(0).max(60).nullable(),
  bestUntil: z.number().int().min(1).max(180).nullable(),
  maxBags: z.number().int().min(1).max(9999).nullable(),
  onSaleFrom: Day.nullable(),
  onSaleUntil: Day.nullable(),
  /** The field it stands on in the app. null: what follows from its taste. */
  color: CoffeeColor.nullable(),
  days: z.array(z.uuid()).max(14),
});

export const addCoffee = endpoint({
  id: "addCoffee",
  method: "POST",
  path: "/v1/roaster/:shop/coffees",
  door: "manager",
  weType: true,
  what: "Name, taste, a price, a roast day: enough to sell it. Or a copy of another one.",
  params: shop,
  body: z.object({
    name: text(80),
    taste: Taste.nullish(),
    notes: z.array(text(40)).max(6).default([]),
    /** For a bag of `grams`. */
    cents: Cents.min(0).max(1_000_000).nullish(),
    grams: z.number().int().min(20).max(20_000).default(340),
    days: z.array(z.uuid()).max(14).default([]),
    publish: z.boolean().default(false),
    /** What a photo of the label said. */
    origin: text(120).nullish(),
    producer: text(120).nullish(),
    process: text(80).nullish(),
    variety: text(120).nullish(),
    roastLevel: RoastLevel.nullish(),
    /** The photo of the bag, sent before. */
    upload: z.uuid().nullish(),
    /** Everything but photos, ready bags and the lot comes from this one. */
    copyOf: z.uuid().nullish(),
  }),
  answer: CoffeeState,
});

export const changeCoffee = endpoint({
  id: "changeCoffee",
  method: "PATCH",
  path: "/v1/roaster/:shop/coffees/:id",
  door: "manager",
  weType: true,
  what: "Any of its fields. What is not named stays.",
  params: byId,
  body: CoffeeFields.partial(),
  answer: CoffeeState,
});

export const setCoffeeState = endpoint({
  id: "setCoffeeState",
  method: "PUT",
  path: "/v1/roaster/:shop/coffees/:id/state",
  door: "staff",
  weType: true,
  what: "On sale, sold out, season over, a draft again, archived. Staff may only say sold out and on sale.",
  params: byId,
  body: z.object({ state: z.enum(["on_sale", "sold_out", "season_over", "draft", "archived"]) }),
  answer: CoffeeState,
});

export const deleteCoffee = endpoint({
  id: "deleteCoffee",
  method: "DELETE",
  path: "/v1/roaster/:shop/coffees/:id",
  door: "manager",
  weType: true,
  what: "Only a coffee that nobody ever bought.",
  params: byId,
  answer: Done,
});

export const sortCoffees = endpoint({
  id: "sortCoffees",
  method: "PUT",
  path: "/v1/roaster/:shop/coffee-order",
  door: "manager",
  weType: true,
  what: "The order of the coffees on the page of the shop.",
  params: shop,
  body: z.object({ ids: z.array(z.uuid()).max(300) }),
  answer: Done,
});

export const saveSize = endpoint({
  id: "saveSize",
  method: "POST",
  path: "/v1/roaster/:shop/coffees/:id/sizes",
  door: "manager",
  weType: true,
  what: "A size and its price. New orders pay it, old ones keep theirs.",
  params: byId,
  body: z.object({
    size: z.uuid().nullish(),
    label: text(30).nullish(),
    grams: z.number().int().min(20).max(20_000),
    cents: Cents.min(100).max(1_000_000),
    grinds: z.array(Grind).min(1).max(4),
    available: z.boolean().default(true),
  }),
  answer: CoffeeState,
});

export const deleteSize = endpoint({
  id: "deleteSize",
  method: "DELETE",
  path: "/v1/roaster/:shop/coffees/:id/sizes/:size",
  door: "manager",
  weType: true,
  what: "Takes a size away. One that was sold is only switched off.",
  params: byId.extend({ size: z.uuid() }),
  answer: CoffeeState,
});

export const whatItKeeps = endpoint({
  id: "whatItKeeps",
  method: "GET",
  path: "/v1/roaster/:shop/coffees/:id/keeps",
  door: "numbers",
  what: "What a bag of this weight at this price leaves, while the owner types.",
  params: byId,
  query: z.object({
    grams: z.coerce.number().int().min(20).max(20_000),
    cents: z.coerce.number().int().min(1).max(1_000_000),
  }),
  answer: z.object({ keeps: Keeps.nullable() }),
});

export const saveRecipe = endpoint({
  id: "saveRecipe",
  method: "PUT",
  path: "/v1/roaster/:shop/coffees/:id/recipes/:method",
  door: "manager",
  weType: true,
  what: "How the shop brews it. The app turns the steps into a timer.",
  params: byId.extend({ method: BrewMethod }),
  body: Recipe.omit({ method: true }).extend({
    /** The same for their other coffees with this roast. */
    sameRoastToo: z.boolean().default(false),
  }),
  answer: z.object({ coffees: z.number() }),
});

export const deleteRecipe = endpoint({
  id: "deleteRecipe",
  method: "DELETE",
  path: "/v1/roaster/:shop/coffees/:id/recipes/:method",
  door: "manager",
  weType: true,
  what: "Takes one way to brew it away.",
  params: byId.extend({ method: BrewMethod }),
  answer: Done,
});

export const sendShopPicture = endpoint({
  id: "sendShopPicture",
  method: "POST",
  path: "/v1/roaster/:shop/pictures/:what",
  door: "manager",
  weType: true,
  what: "A picture for a coffee, the page, or a mug. The file itself is the body.",
  params: shop.extend({ what: z.enum(["coffee", "shop"]) }),
  answer: z.object({ id: z.string(), url: z.string() }),
});

export const readLabel = endpoint({
  id: "readLabel",
  method: "POST",
  path: "/v1/roaster/:shop/label",
  door: "manager",
  weType: true,
  what: "Name, origin, notes and size from a photo of the bag. The owner checks it. The picture is the body.",
  params: shop,
  answer: z.object({
    /** null: no label in the picture. */
    label: z
      .object({
        name: z.string().nullable(),
        origin: z.string().nullable(),
        producer: z.string().nullable(),
        variety: z.string().nullable(),
        process: z.string().nullable(),
        roastLevel: RoastLevel.nullable(),
        notes: z.array(z.string()),
        grams: z.number().nullable(),
      })
      .nullable(),
  }),
});

/** A picture that is there, or one that was just sent. */
const PictureInOrder = z.object({ id: z.uuid().nullish(), upload: z.uuid().nullish() });

export const setCoffeePhotos = endpoint({
  id: "setCoffeePhotos",
  method: "PUT",
  path: "/v1/roaster/:shop/coffees/:id/photos",
  door: "manager",
  weType: true,
  what: "All pictures of a coffee in their order. What is not named goes away.",
  params: byId,
  body: z.object({ photos: z.array(PictureInOrder).max(8) }),
  answer: CoffeeState,
});

export const setReadyBags = endpoint({
  id: "setReadyBags",
  method: "PUT",
  path: "/v1/roaster/:shop/ready-bags",
  door: "staff",
  weType: true,
  what: "Bags that are roasted already. They leave the page seven days after the roast.",
  params: shop,
  body: z.object({
    size: z.uuid(),
    bags: z.number().int().min(0).max(5000),
    /** What the page had shown. Somebody may have bought one in between, and it stays sold. */
    saw: z.number().int().min(0).max(5000).optional(),
    roastedOn: Day,
  }),
  /** So many are there now. */
  answer: z.object({ until: Day, bags: z.number() }),
});

export const ManyChange = z.discriminatedUnion("what", [
  z.object({
    what: z.literal("price"),
    how: z.enum(["add", "take_off", "set"]),
    cents: Cents.min(0).max(1_000_000),
    grams: z.number().int().min(20).max(20_000),
  }),
  z.object({ what: z.literal("days"), days: z.array(z.uuid()).max(14) }),
  z.object({ what: z.literal("on_sale"), on: z.boolean() }),
  z.object({ what: z.literal("grinds"), grinds: z.array(Grind).min(1).max(4) }),
]);
export type ManyChange = z.infer<typeof ManyChange>;

export const changeMany = endpoint({
  id: "changeMany",
  method: "POST",
  path: "/v1/roaster/:shop/coffees/change-many",
  door: "manager",
  weType: true,
  what: "One change to several coffees. With `look` it only says what would happen.",
  params: shop,
  body: z.object({ ids: z.array(z.uuid()).min(1).max(300), change: ManyChange, look: z.boolean() }),
  answer: z.object({
    lines: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        now: z.string(),
        after: z.string(),
        /** What stays with the shop at the counter, before and after. */
        keepsNow: Cents.nullable(),
        keepsThen: Cents.nullable(),
        /** Of 100 bags, so many could stay away before it was a mistake. */
        canLose: z.number().nullable(),
        missing: z.array(CoffeeMissing),
      }),
    ),
    /** Bags that keep the old price. */
    ordered: z.number(),
  }),
});

export const lookAtSet = endpoint({
  id: "lookAtSet",
  method: "POST",
  path: "/v1/roaster/:shop/sets/look",
  door: "manager",
  weType: true,
  what: "What a set would cost one by one, what it leaves, and whether its coffees share a roast day.",
  params: shop,
  body: z.object({
    items: z.array(z.object({ coffee: z.uuid(), grams: z.number().int().min(20).max(5000) })).max(6),
    cents: Cents.min(0).max(1_000_000).nullish(),
  }),
  answer: z.object({
    oneByOneCents: Cents.nullable(),
    leavesCents: Cents.nullable(),
    /** Weekdays on which all of them are roasted. */
    days: z.array(z.number()),
  }),
});

export const saveSet = endpoint({
  id: "saveSet",
  method: "POST",
  path: "/v1/roaster/:shop/sets",
  door: "manager",
  weType: true,
  what: "Two or three coffees for one price, all from one roast.",
  params: shop,
  body: z.object({
    id: z.uuid().nullish(),
    name: text(80).min(1),
    items: z
      .array(z.object({ coffee: z.uuid(), grams: z.number().int().min(20).max(5000) }))
      .min(2)
      .max(6),
    cents: Cents.min(100).max(1_000_000),
    maxPerRoast: z.number().int().min(1).max(9999).nullish(),
    publish: z.boolean(),
  }),
  answer: CoffeeState,
});

export const Good = z.object({
  id: z.string(),
  name: z.string(),
  cents: Cents,
  /** "From $10" */
  from: z.boolean(),
  shown: z.boolean(),
  photo: z.string().nullable(),
});
export type Good = z.infer<typeof Good>;

export const listGoods = endpoint({
  id: "listGoods",
  method: "GET",
  path: "/v1/roaster/:shop/goods",
  door: "manager",
  weType: true,
  what: "Mugs and other things: shown here, paid at their counter.",
  params: shop,
  answer: z.object({ goods: z.array(Good), wouldSell: z.boolean() }),
});

export const saveGood = endpoint({
  id: "saveGood",
  method: "POST",
  path: "/v1/roaster/:shop/goods",
  door: "manager",
  weType: true,
  what: "Adds or changes one of them.",
  params: shop,
  body: z.object({
    id: z.uuid().nullish(),
    name: text(80).min(1),
    cents: Cents.min(0).max(1_000_000),
    from: z.boolean().default(false),
    shown: z.boolean().default(true),
    upload: z.uuid().nullish(),
  }),
  answer: z.object({ id: z.string() }),
});

export const deleteGood = endpoint({
  id: "deleteGood",
  method: "DELETE",
  path: "/v1/roaster/:shop/goods/:id",
  door: "manager",
  weType: true,
  what: "Takes one of them away.",
  params: byId,
  answer: Done,
});

export const wouldLike = endpoint({
  id: "wouldLike",
  method: "POST",
  path: "/v1/roaster/:shop/interest",
  door: "manager",
  what: "“I would”: how many shops ask for a thing we do not have yet.",
  params: shop,
  body: z.object({
    feature: z.enum(["square", "bank", "sell_goods"]),
    note: text(500).nullish(),
  }),
  answer: Done,
});

// ---- Bringing coffees in ---------------------------------------------------------------------------

export const ImportSource = z.enum([
  "shopify_feed",
  "shopify",
  "square",
  "squarespace",
  "wix",
  "woocommerce",
  "csv",
  "label_photo",
]);
export type ImportSource = z.infer<typeof ImportSource>;
export const ImportColumn = z.enum(["name", "size", "price", "description", "taste", "leave_out"]);
export type ImportColumn = z.infer<typeof ImportColumn>;

export const FoundCoffee = z.object({
  /** Stands for it until it is brought in. */
  ref: z.string(),
  name: z.string(),
  taste: Taste.nullable(),
  notes: z.array(z.string()),
  photo: z.string().nullable(),
  sizes: z.array(z.object({ label: z.string(), grams: z.number().nullable(), cents: Cents.nullable() })),
  missing: z.array(CoffeeMissing),
  /** It is on their page here already. */
  known: z.boolean(),
});
export type FoundCoffee = z.infer<typeof FoundCoffee>;

export const Import = z.object({
  id: z.string(),
  source: ImportSource,
  /** "square_catalog.xlsx", or the address of the store. */
  from: z.string(),
  at: Moment,
  /** Only for a file: what each column became, with its first line. */
  columns: z.array(z.object({ name: z.string(), means: ImportColumn, first: z.string() })).nullable(),
  lines: z.number(),
  coffeeLines: z.number(),
  coffees: z.array(FoundCoffee),
  /** Left out: mugs, gift cards, things without a price. */
  skipped: z.array(z.string()),
  /** Sizes that say no weight: "bag", "lg". */
  unclear: z.array(z.string()),
});
export type Import = z.infer<typeof Import>;

export const importFromStore = endpoint({
  id: "importFromStore",
  method: "POST",
  path: "/v1/roaster/:shop/imports/store",
  door: "manager",
  what: "Reads the public product list of their Shopify store.",
  params: shop,
  body: z.object({ url: text(200).min(4) }),
  answer: z.object({ id: z.string() }),
});

export const importFromFile = endpoint({
  id: "importFromFile",
  method: "POST",
  path: "/v1/roaster/:shop/imports/file/:source",
  door: "manager",
  what: "A CSV or Excel file of their shop system. The file itself is the body.",
  params: shop.extend({ source: ImportSource }),
  query: z.object({ name: z.string().max(200).optional() }),
  answer: z.object({ id: z.string() }),
});

export const getImport = endpoint({
  id: "getImport",
  method: "GET",
  path: "/v1/roaster/:shop/imports/:id",
  door: "manager",
  what: "What was found, before anything is brought in.",
  params: byId,
  answer: Import,
});

export const setImportColumns = endpoint({
  id: "setImportColumns",
  method: "PUT",
  path: "/v1/roaster/:shop/imports/:id/columns",
  door: "manager",
  what: "What each column means, and what an unclear size weighs. Remembered for the next file.",
  params: byId,
  body: z.object({
    columns: z.record(z.string().max(200), ImportColumn).optional(),
    sizes: z.record(z.string().max(60), z.number().int().min(20).max(20_000)).optional(),
  }),
  answer: Done,
});

export const finishImport = endpoint({
  id: "finishImport",
  method: "POST",
  path: "/v1/roaster/:shop/imports/:id/finish",
  door: "manager",
  what: "Brings the coffees in as drafts, and publishes those that were ticked and need nothing.",
  params: byId,
  body: z.object({
    coffees: z
      .array(
        z.object({
          ref: z.string().max(200),
          taste: Taste.nullish(),
          cents: Cents.min(100).max(1_000_000).nullish(),
          publish: z.boolean(),
        }),
      )
      .max(500),
  }),
  answer: z.object({ published: z.number(), drafts: z.number() }),
});

export const StoreChange = z.object({
  id: z.string(),
  kind: z.enum(["price", "sold_out", "back", "new_coffee", "gone"]),
  name: z.string(),
  coffeeId: z.string().nullable(),
  /** "12 oz" for a price. */
  size: z.string().nullable(),
  here: z.string(),
  there: z.string(),
});

export const getStore = endpoint({
  id: "getStore",
  method: "GET",
  path: "/v1/roaster/:shop/store",
  door: "manager",
  what: "Their own store, whether we look at it every night, and what changed there.",
  params: shop,
  answer: z.object({
    link: z
      .object({
        url: z.string(),
        looksEveryNight: z.boolean(),
        takePriceUpToCents: Cents.nullable(),
        lastLookedAt: Moment.nullable(),
        /** It did not answer the last time. After three nights we stop asking. */
        silent: z.boolean(),
      })
      .nullable(),
    changes: z.array(StoreChange),
  }),
});

export const setStore = endpoint({
  id: "setStore",
  method: "PATCH",
  path: "/v1/roaster/:shop/store",
  door: "manager",
  what: "Look every night or not, and take small price changes without asking.",
  params: shop,
  body: z.object({
    looksEveryNight: z.boolean().optional(),
    takePriceUpToCents: Cents.min(1).max(10_000).nullable().optional(),
  }),
  answer: Done,
});

export const answerStoreChange = endpoint({
  id: "answerStoreChange",
  method: "POST",
  path: "/v1/roaster/:shop/store/changes",
  door: "manager",
  what: "Takes what changed over, or not now.",
  params: shop,
  body: z.object({ ids: z.array(z.uuid()).min(1).max(200), take: z.boolean() }),
  answer: z.object({ taken: z.number() }),
});
