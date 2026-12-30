import { z } from "zod";
import { Cents, CoffeeLook, Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import { Brew, CoffeeCard } from "./shop";

// What the app asks for the shelf, the timer and the notices (App 2, 6, 8.17). The website has none of it.

// ---- The shelf (6.1 to 6.15) ---------------------------------------------------------------------

/** An answer to "How do you make coffee?", or a recipe of a roastery, which has names of its own for a pour-over. */
export const BrewedAs = z.enum([
  "pour_over",
  "espresso",
  "french_press",
  "cold_brew",
  "v60",
  "chemex",
  "aeropress",
  "drip",
]);
export type BrewedAs = z.infer<typeof BrewedAs>;
export const BrewVerdict = z.enum(["sour", "right", "bitter"]);
export type BrewVerdict = z.infer<typeof BrewVerdict>;

export const ShelfBag = z.object({
  /** One line of an order is one bag here, however many it was. The coffees of a set are one bag each. */
  id: z.string(),
  name: z.string(),
  roaster: z.string(),
  look: CoffeeLook,
  page: z.object({ market: z.string(), shop: z.string(), coffee: z.string() }).nullable(),
  /** Null: nobody can buy it now. */
  coffee: CoffeeCard.nullable(),
  /** `item`: an opinion goes there (`buyItAgain`). Null: it was in a set. */
  order: z.object({ number: z.string(), item: z.string().nullable() }).nullable(),
  /** "Last time: drip, shipped" */
  last: z
    .object({
      variantId: z.string(),
      size: z.string(),
      grind: z.string(),
      quantity: z.number(),
      get: z.enum(["pickup", "shipping"]),
      /** What one bag cost. */
      cents: Cents,
    })
    .nullable(),
  grams: z.number(),
  state: z.enum(["open", "frozen"]),
  roastedOn: Day,
  /** Without its days in the freezer. */
  daysOld: z.number(),
  best: z.object({ from: Day, until: Day }),
  /** What is left, and what was in it. */
  cups: z.number(),
  full: z.number(),
  /** Null: frozen, empty, or past its best. */
  runsOutOn: Day.nullable(),
  again: z.boolean().nullable(),
  note: z.string().nullable(),
  /** The last cup from it. */
  brew: z.object({ method: BrewedAs, verdict: BrewVerdict.nullable() }).nullable(),
  recipes: z.array(Brew),
});
export type ShelfBag = z.infer<typeof ShelfBag>;

export const getShelf = endpoint({
  id: "getShelf",
  method: "GET",
  path: "/v1/shop/me/shelf",
  door: "signed_in",
  what: "The coffee somebody has at home: what they bought is there by itself. How fresh it is, how much is left, and until when to order more.",
  answer: z.object({
    today: Day,
    timeZone: z.string(),
    /** The freshest first. */
    bags: z.array(ShelfBag),
    /** Bags from somewhere else, also those that are finished. */
    byHand: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        roaster: z.string(),
        look: CoffeeLook,
        again: z.boolean().nullable(),
        note: z.string().nullable(),
        since: Day,
      }),
    ),
    /** So many coffees in all. */
    tried: z.number(),
    usualBrew: BrewedAs.nullable(),
    /** The day there is no coffee in the house, and what to order before. Null: something is on its way, or nothing fits. */
    next: z
      .object({
        /** The bag that is empty last. */
        bag: z.string(),
        name: z.string(),
        on: Day,
        /** About three days are left. */
        hurry: z.boolean(),
        /** False: another coffee they know. */
        same: z.boolean(),
        coffee: CoffeeCard,
        timeZone: z.string(),
        get: z.enum(["pickup", "shipping"]),
        /** Null: a bag of it is ready. */
        roast: z.object({ on: Day, orderBy: Moment }).nullable(),
        comesOn: Day,
        /** Somebody is behind the counter until then, today. */
        openUntil: Moment.nullable(),
      })
      .nullable(),
  }),
});

const Name = z.string().trim().min(1).max(80);
const Grams = z.number().int().min(20).max(10_000);
const Cups = z.number().min(0).max(600);

export const addToShelf = endpoint({
  id: "addToShelf",
  method: "POST",
  path: "/v1/shop/me/shelf",
  door: "signed_in",
  what: "A bag from somewhere else. The app has read its label, or somebody typed it in. The picture never leaves the phone.",
  body: z.object({
    /** Of a roastery here. Then its names count. */
    coffeeId: z.uuid().optional(),
    name: Name,
    roaster: Name,
    roastedOn: Day,
    grams: Grams,
    /** Without it the bag is full. */
    cups: Cups.optional(),
  }),
  once: true,
  answer: Done,
});

export const changeOnShelf = endpoint({
  id: "changeOnShelf",
  method: "PATCH",
  path: "/v1/shop/me/shelf/:id",
  door: "signed_in",
  what: "How many cups are left, that a bag is finished, frozen, given away or taken off, and a note.",
  params: z.object({ id: z.string().max(80) }),
  body: z.object({
    cups: Cups.optional(),
    /** `open` takes everything else back. */
    state: z.enum(["open", "frozen", "finished", "given_away", "taken_off"]).optional(),
    note: z.string().max(500).optional(),
    /** Only for a bag that was not bought here. For the others: `buyItAgain`. */
    again: z.boolean().optional(),
  }),
  answer: Done,
});

export const saveBrew = endpoint({
  id: "saveBrew",
  method: "POST",
  path: "/v1/shop/me/brews",
  door: "signed_in",
  what: "The timer is done. The cups come off this bag, and how it was says how to grind next time.",
  body: z.object({
    bag: z.string().max(80),
    method: BrewedAs,
    coffeeGrams: z.number().min(1).max(2_000),
    verdict: BrewVerdict.optional(),
  }),
  once: true,
  answer: Done,
});

// ---- Notices (1.12, 2.7, 8.17) -------------------------------------------------------------------

/** `orders` and `lock_screen` are on until somebody switches them off, everything else is off until somebody asks for it. */
export const PhoneTopic = z.enum([
  "orders",
  "lock_screen",
  "runs_out",
  "at_its_best",
  "roast_days",
  "new_coffee",
  "offers",
]);
export type PhoneTopic = z.infer<typeof PhoneTopic>;

export const keepPhone = endpoint({
  id: "keepPhone",
  method: "PUT",
  path: "/v1/shop/me/device",
  door: "signed_in",
  what: "This phone shows our notices. The app says so each time it opens. It ends with the sign-in, or after 60 days without the app.",
  body: z.object({
    platform: z.enum(["ios", "android"]),
    /** The address of this phone at Apple or Google. */
    token: z.string().min(16).max(4_096),
    /** Only an iPhone: with it an order appears on the lock screen by itself (App C.1). */
    liveToken: z.string().min(16).max(4_096).nullable().optional(),
    /** One of our widgets stands on a screen of this phone. It hears of changes without a sound. */
    hasWidget: z.boolean().optional(),
  }),
  answer: Done,
});
export const dropPhone = endpoint({
  id: "dropPhone",
  method: "DELETE",
  path: "/v1/shop/me/device",
  door: "signed_in",
  what: "This phone does not let us show anything any more. Until it does, everything comes by email.",
  answer: Done,
});

export const getPhoneTopics = endpoint({
  id: "getPhoneTopics",
  method: "GET",
  path: "/v1/shop/me/notices/topics",
  door: "signed_in",
  what: "Which notices somebody wants on their phone.",
  answer: z.object({
    topics: z.array(
      z.object({
        topic: PhoneTopic,
        on: z.boolean(),
        /** They said yes or no. We ask once. */
        said: z.boolean(),
      }),
    ),
    /** Nothing comes between these hours, except "Please do not drink this one". */
    quiet: z.object({ from: z.number(), until: z.number() }),
  }),
});
export const setPhoneTopic = endpoint({
  id: "setPhoneTopic",
  method: "PUT",
  path: "/v1/shop/me/notices/topics/:topic",
  door: "signed_in",
  what: "One kind of notice on or off, on all phones of somebody.",
  params: z.object({ topic: PhoneTopic }),
  body: z.object({ on: z.boolean() }),
  answer: Done,
});

export const Notice = z.object({
  id: z.string(),
  /** Which message it is, like `ready` or `runs_out`. */
  kind: z.string(),
  title: z.string(),
  body: z.string(),
  /** The address of its page, as on the website. */
  opens: z.string(),
  /** Its bag stands beside it. */
  look: CoffeeLook.nullable(),
  at: Moment,
});
export type Notice = z.infer<typeof Notice>;

export const listNotices = endpoint({
  id: "listNotices",
  method: "GET",
  path: "/v1/shop/me/notices",
  door: "signed_in",
  what: "What we told somebody in the last 90 days, the newest first. Also what was never shown on a phone.",
  answer: z.object({ today: Day, timeZone: z.string(), notices: z.array(Notice) }),
});
