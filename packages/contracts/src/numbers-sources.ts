import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";
import { byId, Every, Id, Money, shop } from "./fields";
import { OwnPlace, StartPage, WentLine } from "./numbers";

// The owner's numbers: the first answers, and where all of it comes from (Web 15.1, 18).

export const SalesSource = z.enum(["shopify", "square", "squarespace", "wix", "woocommerce", "csv"]);
export type SalesSource = z.infer<typeof SalesSource>;
export const FirstAnswer = z.object({
  title: z.string(),
  from: Day,
  until: Day,
  went: z.array(WentLine),
  kept: Cents,
  keptBps: z.number(),
  withinPercent: z.number(),
  guesses: z.number(),
  bag: z
    .object({
      name: z.string(),
      label: z.string(),
      left: Cents,
    })
    .nullable(),
  bagsForShop: z.number().nullable(),
  hasWholesale: z.boolean(),
  weigh: z
    .object({
      id: z.string(),
      name: z.string(),
      lossBps: z.number(),
      pointCents: Cents,
    })
    .nullable(),
  counted: z.boolean(),
  power: z
    .object({
      cents: Cents,
    })
    .nullable(),
});
export type FirstAnswer = z.infer<typeof FirstAnswer>;
export const BeansPage = z.object({
  coffees: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      roast: z.enum(["light", "medium", "dark"]).nullable(),
      lossBps: z.number(),
      lossFrom: z.enum(["typed", "usual", "weighed"]),
      /** What their own batches say, beside a number that somebody typed. Null under six of them. */
      weighedBps: z.number().nullable(),
      /** Pounds of green for one small bag: a price times this is what its beans cost. */
      greenLb: z.number().nullable(),
      size: z.string().nullable(),
      beans: z.number().nullable(),
      /** Empty: nobody has said yet what it is made of. Then it is one coffee, with its own name. */
      parts: z.array(
        z.object({
          lotId: z.string(),
          name: z.string(),
          word: z.string(),
          percent: z.number(),
          centsPerLb: Cents.nullable(),
        }),
      ),
    }),
  ),
  sizes: z.array(
    z.object({
      grams: z.number(),
      label: z.string(),
      cents: Cents,
      isUsual: z.boolean(),
    }),
  ),
  lots: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
});
export type BeansPage = z.infer<typeof BeansPage>;
export const ShopCostsPage = z.object({
  rows: z.array(
    z.object({
      category: z.enum([
        "other",
        "rent",
        "wages",
        "power_gas",
        "software",
        "phone_internet",
        "accountant",
        "insurance",
      ]),
      every: z.enum(["month", "quarter", "year", "week"]),
      cents: Cents.nullable(),
      /** Two bills of one kind are changed one by one, in the list of regular costs. */
      several: z.boolean(),
    }),
  ),
  /** What a week of the other regular costs takes. The page adds what is typed to it. */
  othersAWeek: Cents,
});
export type ShopCostsPage = z.infer<typeof ShopCostsPage>;
/** What hands in the numbers of a place by itself, and the orders in it that wait for a word. */
const HandedIn = {
  connected: z.enum(["shopify", "square"]).nullable(),
  waits: z.object({ fileId: z.string(), count: z.number() }).nullable(),
};
export const WeekToType = z.object({
  from: Day,
  until: Day,
  isLast: z.boolean(),
  places: z.array(
    z.object({
      place: OwnPlace,
      sells: z.boolean(),
      /** Null: nobody has told us yet. */
      cents: Cents.nullable(),
      /** The file says it, so there is nothing to type. */
      fromFile: z.boolean(),
      before: Cents.nullable(),
      usual: Cents.nullable(),
      sendsFiles: z.boolean(),
      ...HandedIn,
    }),
  ),
  here: Cents,
  balance: z
    .object({
      on: Day,
      cents: Cents,
    })
    .nullable(),
  typedToday: z.boolean(),
  note: z.string().nullable(),
  noteId: z.string().nullable(),
  drinks: Cents.nullable(),
  goods: Cents.nullable(),
  /** What the files say about them. Then there is nothing to type, or only what is not in a file. */
  drinksFromFile: Cents.nullable(),
  goodsFromFile: Cents.nullable(),
  sellsDrinks: z.boolean(),
  drinksCostBps: z.number(),
  /** Coffee that nobody paid for, written down for this week so far. */
  notSoldLb: z.number(),
  /** What the coffee left, and what the shop took: the page about drinks puts its own line between them. */
  afterBags: Cents,
  shop: Cents,
});
export type WeekToType = z.infer<typeof WeekToType>;
/** A shop system, a register or a bank that hands in its numbers by itself. */
export const SourceNow = z.object({
  id: z.string(),
  source: z.enum(["shopify", "square", "bank"]),
  name: z.string(),
  places: z.array(z.enum(["counter", "website"])),
  startsOn: Day,
  /** When it answered last. Null: the first reading is not through yet. */
  lastAt: z.iso.datetime().nullable(),
  /** It was connected, or connected again, and what is missing has not come in yet. */
  isReading: z.boolean(),
  trouble: z.object({ why: z.enum(["silent", "signed_out", "left"]), since: z.iso.datetime() }).nullable(),
  /** Orders or payments that need a word of the owner. A bank has no place and no file. */
  waits: z.array(
    z.object({
      place: z.enum(["counter", "website"]).nullable(),
      fileId: z.string().nullable(),
      count: z.number(),
    }),
  ),
});
export type SourceNow = z.infer<typeof SourceNow>;
export const ConnectPage = z.object({
  places: z.array(
    z.object({
      place: OwnPlace,
      how: z.enum(["file", "typed", "none"]),
      /** The day we heard about it, and the last day it covers. */
      on: Day.nullable(),
      until: Day.nullable(),
      ...HandedIn,
    }),
  ),
  connected: z.array(SourceNow),
  sellsHere: z.boolean(),
  costs: z.object({
    on: Day.nullable(),
    withoutReceipt: z.number(),
    waiting: z.number(),
  }),
  green: z.object({
    on: Day.nullable(),
    lots: z.number(),
  }),
  rates: z.object({
    counter: z.object({
      rateBps: z.number(),
      fixed: Cents,
    }),
    website: z.object({
      rateBps: z.number(),
      fixed: Cents,
    }),
    box: Cents,
    freePostage: Cents,
  }),
  wholesale: z.object({
    centsPerLb: Cents.nullable(),
    bagLb: z.number(),
    bagCents: Cents.nullable(),
    sells: z.boolean(),
  }),
  wants: z.array(z.string()),
  letInUntil: z.iso.datetime().nullable(),
});
export type ConnectPage = z.infer<typeof ConnectPage>;
export const AlertsAbout = z.object({
  /** Whoever may read the review and has not switched it off. */
  review: z.array(z.string()),
  floor: Cents,
  hasBalance: z.boolean(),
});
export type AlertsAbout = z.infer<typeof AlertsAbout>;
/** It came from a connected store, by itself. `isFirst`: then the owner looks once at how we read it. */
const FromStore = z.object({ isFirst: z.boolean() }).nullable();
export const FilePage = z.union([
  z.object({
    look: z.null(),
    id: z.string(),
    kind: z.enum(["sales", "roast_log"]),
    place: OwnPlace.nullable(),
    source: SalesSource,
    name: z.string(),
    on: Day,
    done: z.boolean(),
    brought: z.number(),
    connected: FromStore,
  }),
  z.object({
    look: z.object({
      columns: z.array(
        z.object({
          title: z.string(),
          means: z.string(),
          example: z.string(),
        }),
      ),
      titles: z.array(z.string()),
      meanings: z.array(z.string()),
      missing: z.array(z.string()),
      found: z.number(),
      fresh: z.number(),
      skipped: z.number(),
      unread: z.array(z.string()),
      from: Day.nullable(),
      until: Day.nullable(),
      cents: Cents,
      open: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          times: z.number(),
          cents: Cents,
          grams: z.number().nullable(),
        }),
      ),
      /** What we took each name for. An owner sees a wrong one at once. */
      names: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          means: z.union([
            z.object({
              as: z.literal("coffee"),
              coffeeId: z.string().nullable(),
              grams: z.number().nullable(),
            }),
            z.object({
              as: z.enum(["drinks_and_food", "goods"]),
            }),
            z.object({
              as: z.literal("leave_out"),
            }),
          ]),
        }),
      ),
      coffees: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          sizes: z.array(
            z.object({
              grams: z.number(),
              label: z.string(),
            }),
          ),
        }),
      ),
      hasPeople: z.boolean(),
      hasTimes: z.boolean(),
      replacesTyped: z.boolean(),
    }),
    id: z.string(),
    kind: z.enum(["sales", "roast_log"]),
    place: OwnPlace.nullable(),
    source: SalesSource,
    name: z.string(),
    on: Day,
    done: z.boolean(),
    brought: z.number(),
    connected: FromStore,
  }),
]);
export type FilePage = z.infer<typeof FilePage>;
const Bps = z.number().int().min(0).max(10_000);
export const getStart = endpoint({
  id: "getStart",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start",
  door: "numbers",
  what: "How far the set-up has come.",
  params: shop,
  answer: StartPage,
});
export const getFirstAnswer = endpoint({
  id: "getFirstAnswer",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start/answer",
  door: "numbers",
  what: "What was kept last week, and how exact it is.",
  params: shop,
  answer: z.object({ answer: FirstAnswer.nullable() }),
});
export const getBeans = endpoint({
  id: "getBeans",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start/beans",
  door: "numbers",
  what: "What green costs, what the roaster takes, what a bag costs.",
  params: shop,
  answer: BeansPage,
});
export const saveBeans = endpoint({
  id: "saveBeans",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/start/beans",
  door: "manager",
  what: "Saves them. What was not touched stays a usual number.",
  params: shop,
  body: z.object({
    coffees: z
      .array(
        z.object({
          id: z.uuid(),
          lossBps: Bps.max(4000).optional(),
          centsPerLb: Money.min(1).max(100_000).optional(),
        }),
      )
      .max(300),
    lots: z.array(z.object({ id: z.uuid(), centsPerLb: Money.min(1).max(100_000) })).max(300),
    packaging: z.array(z.object({ grams: z.number().int().positive(), cents: Money.max(10_000) })).max(50),
  }),
  answer: Done,
});
export const saveBlend = endpoint({
  id: "saveBlend",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/coffees/:id/made-of",
  door: "manager",
  what: "What a coffee is made of. The parts are one hundred percent.",
  params: byId,
  body: z.object({
    parts: z
      .array(
        z.object({
          lotId: z.uuid().nullable(),
          name: z.string().trim().max(120),
          percent: z.number().int().min(1).max(100),
        }),
      )
      .min(1)
      .max(8),
  }),
  answer: Done,
});
export const getShopCosts = endpoint({
  id: "getShopCosts",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/start/shop",
  door: "numbers",
  what: "Rent, wages, power.",
  params: shop,
  answer: ShopCostsPage,
});
export const saveShopCosts = endpoint({
  id: "saveShopCosts",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/start/shop",
  door: "manager",
  what: "Saves them. An empty row takes a cost away.",
  params: shop,
  body: z.object({
    rows: z
      .array(
        z.object({
          category: z.enum([
            "rent",
            "wages",
            "power_gas",
            "insurance",
            "software",
            "phone_internet",
            "accountant",
            "other",
          ]),
          cents: Money.nullable(),
          every: Every,
        }),
      )
      .max(8),
  }),
  answer: Done,
});
export const getTypedWeek = endpoint({
  id: "getTypedWeek",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/typed-week",
  door: "numbers",
  what: "A week in a few numbers, with what is known already.",
  params: shop,
  query: z.object({ week: Day.optional() }),
  answer: WeekToType,
});
export const saveTypedWeek = endpoint({
  id: "saveTypedWeek",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/typed-week/:week",
  door: "manager",
  what: "Saves them. Twice or half of what is usual: it asks once (are_you_sure).",
  params: shop.extend({ week: Day }),
  body: z.object({
    places: z.partialRecord(OwnPlace, Money.nullable()),
    drinks: Money.nullable().optional(),
    goods: Money.nullable().optional(),
    balance: Money.nullable().optional(),
    note: z.string().trim().max(500).nullable().optional(),
    notSoldLb: z.number().min(0).max(5000).nullable().optional(),
    sellsDrinks: z.boolean().optional(),
    drinksCostBps: Bps.optional(),
    sure: z.boolean().optional(),
  }),
  answer: Done,
});
export const soldNothing = endpoint({
  id: "soldNothing",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/nothing-sold",
  door: "manager",
  what: "“We were closed.” A zero is a number, too.",
  params: shop,
  body: z.object({
    place: OwnPlace,
    week: Day.optional(),
    days: z.array(Day).max(366).optional(),
  }),
  answer: Done,
});
export const getSources = endpoint({
  id: "getSources",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/sources",
  door: "numbers",
  what: "Where the numbers come from, and what a sale costs at each place.",
  params: shop,
  answer: ConnectPage.extend({
    costsAddress: z.string().nullable(),
    /** Which of them can be connected at all by now. */
    /** For Shopify a shop makes a key itself. For these two somebody has to let us in first. */
    canConnect: z.object({ square: z.boolean(), bank: z.boolean() }),
  }),
});
export const saveRates = endpoint({
  id: "saveRates",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/rates",
  door: "manager",
  what: "What a card costs, a box, free postage, and what cafés pay.",
  params: shop,
  body: z.object({
    counter: z.object({ rateBps: Bps.max(2000), fixed: Money.max(500) }),
    website: z.object({ rateBps: Bps.max(2000), fixed: Money.max(500) }),
    box: Money.max(10_000),
    freePostage: Money.max(20_000),
    wholesale: z
      .object({
        centsPerLb: Money.min(1).max(100_000).nullable(),
        bagLb: z.number().positive().max(200),
        bagCents: Money.max(10_000).nullable(),
      })
      .optional(),
  }),
  answer: Done,
});
export const saveNumbersSetting = endpoint({
  id: "saveNumbersSetting",
  method: "PATCH",
  path: "/v1/roaster/:shop/numbers/setting",
  door: "manager",
  what: "The floor for the bank, the part for income tax, how often the state wants a return.",
  params: shop,
  body: z.object({
    cashFloor: Money.optional(),
    incomeTaxBps: Bps.max(6000).nullable().optional(),
    salesTaxEvery: z.enum(["month", "quarter", "year"]).nullable().optional(),
  }),
  answer: Done,
});
export const letUsLook = endpoint({
  id: "letUsLook",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/let-us-look",
  door: "owner",
  what: "Lets one of us see these numbers until tonight, or ends it.",
  params: shop,
  body: z.object({ yes: z.boolean() }),
  answer: z.object({ until: z.iso.datetime().nullable() }),
});
export const getAlertsAbout = endpoint({
  id: "getAlertsAbout",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/alerts-about",
  door: "numbers",
  what: "Who gets the review, and the floor of the bank.",
  params: shop,
  answer: AlertsAbout,
});
export const sendNumbersFile = endpoint({
  id: "sendNumbersFile",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/files",
  door: "manager",
  what: "A file from a store, a register or a roasting program, as it is. Up to 20 MB.",
  params: shop,
  query: z.object({
    kind: z.enum(["sales", "roast_log"]),
    place: OwnPlace.optional(),
    name: z.string().max(300),
  }),
  answer: Id,
});
export const getNumbersFile = endpoint({
  id: "getNumbersFile",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/files/:id",
  door: "manager",
  what: "What is in a file, before anything of it counts.",
  params: byId,
  answer: FilePage,
});
export const setFileColumns = endpoint({
  id: "setFileColumns",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/files/:id/columns",
  door: "manager",
  what: "“Created at” is the date. An empty title: the file has no such column.",
  params: byId,
  body: z.object({ columns: z.record(z.string().max(40), z.string().max(300)) }),
  answer: Done,
});
/** What a name in a file is for us. */
export const NameMeans = z.discriminatedUnion("as", [
  z.object({
    as: z.literal("coffee"),
    coffeeId: z.uuid().nullable(),
    grams: z.number().int().positive().max(50_000).nullable(),
  }),
  z.object({ as: z.enum(["goods", "drinks_and_food", "leave_out"]) }),
]);
export type NameMeans = z.infer<typeof NameMeans>;
export const bringFile = endpoint({
  id: "bringFile",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/files/:id/bring",
  door: "manager",
  what: "Everything in it that is not here yet. The same order never counts twice.",
  params: byId,
  body: z.object({ names: z.record(z.string().max(400), NameMeans), people: z.boolean() }),
  answer: z.object({ brought: z.number(), week: Day.nullable() }),
});
export const dropFile = endpoint({
  id: "dropFile",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/files/:id",
  door: "manager",
  what: "Forgets a file that was not brought in.",
  params: byId,
  answer: Done,
});
