import type { RoastNow as RoastInCore } from "@eightblocks/core/live";
import { z } from "zod";
import { Cents, CoffeeLook, Day, DayRange, Done, HowToGet, Moment } from "./common";
import { Standing } from "./customers";
import { endpoint } from "./endpoint";
import { byId, byOrder, shop } from "./fields";
import { ProblemKind } from "./orders";
import { Ago, BusinessBags, ShopReason, WhyItStays, WorkLine } from "./work";

// The day of a roastery: today, the roast plan, other days, a break and a test (Web 7.1 to 7.5).

/** How a roast stands. Each situation is explained in `packages/core/src/orders/roast-now.ts`. */
export const RoastNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("open"), isToday: z.boolean() }),
  z.object({ is: z.literal("closing"), takesLong: z.boolean() }),
  z.object({ is: z.literal("closed"), isOver: z.boolean() }),
  z.object({ is: z.literal("roasted"), at: Moment }),
]) satisfies z.ZodType<RoastInCore<string>>;
export const RoastBrief = z.object({
  id: z.string(),
  on: Day,
  state: RoastNow,
  orderBy: Moment,
  orders: z.number(),
  bags: z.number(),
  /** For orders from here. */
  hereGrams: z.number(),
  /** For businesses that order here. */
  businessGrams: z.number(),
  /** With their own bags. */
  grams: z.number(),
  /** null: we do not know their roaster. */
  batches: z.number().nullable(),
});
export type RoastBrief = z.infer<typeof RoastBrief>;
export const PlanCoffee = z.object({
  id: z.string(),
  name: z.string(),
  orders: z.number(),
  bags: z.number(),
  hereGrams: z.number(),
  extra: z.object({ website: z.number(), wholesale: z.number(), shelf: z.number() }),
  /** For businesses that order here (13.6). It is in `grams`, and nobody types it. */
  businessGrams: z.number(),
  /** A blend for one business, which is no coffee of the shop. */
  isBlend: z.boolean(),
  /** The same lines in the roast before this one. */
  lastTime: z.object({ website: z.number(), wholesale: z.number(), shelf: z.number() }).nullable(),
  grams: z.number(),
  lossBps: z.number(),
  /** From their own batches or typed. Otherwise the usual loss of this roast level. */
  lossKnown: z.boolean(),
  greenGrams: z.number(),
  batches: z.object({ count: z.number(), eachGrams: z.number(), extraGrams: z.number() }).nullable(),
  madeOf: z.array(z.object({ name: z.string(), shareBps: z.number() })),
  /** Every bag of it from here is roasted. */
  roasted: z.boolean(),
  /** A shop that shows its machine: the smallest bag they sell, for the steps of plus and minus. */
  stepGrams: z.number(),
});
export type PlanCoffee = z.infer<typeof PlanCoffee>;
/** Why a batch lost more than usual. got_away: none of it is packed. */
export const BatchBecause = z.enum(["darker", "scale", "got_away"]);
export type BatchBecause = z.infer<typeof BatchBecause>;
/** in_work: its green coffee is weighed. checked: only ticked off. weighed: both weights are there. */
export const BatchAtWork = z.object({
  /** null: it is not in the roast log yet. */
  id: z.string().nullable(),
  number: z.number(),
  state: z.enum(["in_work", "checked", "weighed"]),
  greenGrams: z.number().nullable(),
  roastedGrams: z.number().nullable(),
  at: Moment,
  by: z.string().nullable(),
  because: BatchBecause.nullable(),
  corrected: z.boolean(),
});
export type BatchAtWork = z.infer<typeof BatchAtWork>;
/** A coffee of the plan with everything that has happened to it already. All devices of a shop show the same. */
export const CoffeeAtWork = PlanCoffee.extend({
  look: CoffeeLook,
  decaf: z.boolean(),
  /** What is weighed or ticked, the first batch first. */
  done: z.array(BatchAtWork),
  /** What it usually loses. null: fewer than six batches of it are weighed. */
  range: z.object({ usualBps: z.number(), lowBps: z.number(), highBps: z.number() }).nullable(),
  /** Nobody can order it for this roast anymore. */
  without: z.boolean(),
});
export type CoffeeAtWork = z.infer<typeof CoffeeAtWork>;
/** One bag on the packing table. The stickers come out of the printer in the same order. */
export const PackBag = z.object({
  item: z.string(),
  /** The second bag of a line is 2. */
  bag: z.number(),
  number: z.string(),
  name: z.string(),
  called: z.string(),
  /** As in WorkLine. */
  person: z.string(),
  product: z.string(),
  coffee: z.string(),
  size: z.string(),
  grind: z.string(),
  /** "1 of 2", over the whole order. */
  n: z.number(),
  of: z.number(),
  get: HowToGet,
  gift: z.boolean(),
  friend: z.boolean(),
  roasted: z.boolean(),
  /** The day of another roast that this order waits for: an order is roasted when all its bags are, and only then this person hears of it. */
  waitsFor: Day.nullable(),
  /** The day on another bag of this order, which is here already. Both go to the same person. */
  alsoFrom: Day.nullable(),
  /** Nobody can make another bag of this order, and its customer has not said yet what they want instead. Until then it is not complete. */
  asked: z.boolean(),
  packed: z.object({ at: Moment, by: z.string().nullable() }).nullable(),
});
export type PackBag = z.infer<typeof PackBag>;
export const PackLine = z.object({
  number: z.string(),
  name: z.string(),
  coffee: z.string(),
  size: z.string(),
  grind: z.string(),
  quantity: z.number(),
  get: HowToGet,
  roasted: z.boolean(),
});
export const RoastPlan = RoastBrief.extend({
  pickupFrom: Moment,
  /** Until then the last tap can be taken back, also one that said "Only some of it". */
  undoUntil: Moment.nullable(),
  movedFrom: Day.nullable(),
  /** In the order in which this shop roasts. */
  coffees: z.array(CoffeeAtWork),
  /** One line for each bag, coffee by coffee. A bag of a stopped roast is in no list, because nobody packs it. */
  bagsToPack: z.array(PackBag),
  /** Those that stay in the shop: which stop keeps them there, its coffee, and how many bags. */
  stopped: z.array(z.object({ id: z.string(), coffee: z.string(), bags: z.number() })),
  /** So long the roast takes, if the shop has told us how many batches it does in an hour. */
  minutes: z.number().nullable(),
  /** So many bags usually still come before orders close, without the regular ones. null: too few roasts to say it. */
  usualMore: z.number().nullable(),
  /** "Later tonight": we ask then. */
  askAgainAt: Moment.nullable(),
  /** Coffees on their page that nobody has put into this roast. */
  addable: z.array(z.object({ id: z.string(), name: z.string(), stepGrams: z.number() })),
  /** One line for each bag to pack. */
  pack: z.array(PackLine),
  /** What cafés and offices get of it. */
  businesses: z.array(BusinessBags),
  /** Orders of it that are roasted and wait to be set aside. */
  toSetAside: z.array(z.string()),
  toShip: z.array(z.string()),
  machine: z.object({ largestLb: z.number(), smallestLb: z.number() }).nullable(),
  /** Days with a roast around it. */
  days: z.array(z.object({ on: Day, state: RoastNow, bags: z.number() })),
  /** Where a batch that failed would go. */
  next: Day.nullable(),
  /** How many of its customers were moved once already. */
  movedBefore: z.number(),
  /** Bags that regular orders add when orders close. They keep their place, and are in no amount yet. */
  regular: z.array(z.object({ name: z.string(), bags: z.number() })),
  /** Gifts that wait for an address: in this roast if somebody says it before orders close. In no amount yet. */
  gifts: z.array(z.object({ name: z.string(), bags: z.number() })),
});
export type RoastPlan = z.infer<typeof RoastPlan>;
/**
 * A bag from the shelf in an order that still waits for a roast, or that goes in a box. Somebody takes it away from those that anybody can buy, and
 * its customer hears nothing of it.
 */
export const ToKeep = z.object({
  /** The rest is roasted on this day. null: nothing else is in it, and it goes in a box. */
  until: Day.nullable(),
  /** One tick for each (`tickPacked`). */
  bags: z.array(z.object({ item: z.string(), bag: z.number() })),
});
export type ToKeep = z.infer<typeof ToKeep>;
export const Today = z.object({
  /** The clock of the server. */
  now: Moment,
  /** The very first one has not come yet (7.2). */
  fresh: z.boolean(),
  testOrder: z.string().nullable(),
  /** The shop asks for the pickup code every time. */
  needsCode: z.boolean(),
  late: z.array(WorkLine.extend({ what: z.enum(["roast", "ready", "box"]), since: Moment })),
  /** Roasts that are stopped, until somebody says that their bags are off the shelf. For two weeks at most. */
  stops: z.array(
    z.object({ id: z.string(), kind: z.enum(["quality", "safety"]), coffee: z.string(), roastedOn: Day }),
  ),
  questions: z.array(z.object({ id: z.string(), name: z.string(), kind: ProblemKind, answerBy: Moment })),
  roast: RoastBrief.extend({
    coffees: z.array(
      z.object({
        name: z.string(),
        grams: z.number(),
        batches: z.number().nullable(),
        eachGrams: z.number().nullable(),
      }),
    ),
  }).nullable(),
  toSetAside: z.array(WorkLine),
  /** Only the bags from the shelf stand in these lines. */
  toKeep: z.array(WorkLine.extend({ keep: ToKeep })),
  pickups: z.array(WorkLine),
  toShip: z.array(WorkLine),
  /** Roasted, and it leaves for a café or an office today, or should have left already. */
  forBusinesses: z.array(BusinessBags),
  cameBack: z.array(WorkLine),
  /** Boxes with a label that USPS has not scanned yet, and that must not go out like this. */
  keepBack: z.array(WorkLine.extend({ why: WhyItStays })),
  /** Since yesterday. */
  fresher: z.array(WorkLine),
  next: RoastBrief.nullable(),
  /** "Not yet? Tell them when.": the hours that `sayNewTime` takes for bags that are late. Empty: none of them is. */
  newTimes: z.array(Moment),
  /** Bags on the shelf that belong to nobody anymore, until somebody has taken them off. Only those that stand there are in the lines. */
  offShelf: z.array(
    WorkLine.extend({
      /** new_bag: another one comes for it, in an order of its own. */
      because: z.enum(["money_back", "new_bag", "nobody_came"]),
      /** The mail brought it back. */
      cameBack: z.boolean(),
      /** So many of them are fresh enough to be sold again, without the old name. */
      sellable: z.number(),
    }),
  ),
  /** Before the shop closes for the day somebody counts the shelf. null: it is closed today, or nobody picks up here. */
  closing: z
    .object({
      at: Moment,
      counted: z.object({ at: Moment, by: z.string().nullable() }).nullable(),
    })
    .nullable(),
  /** The mail comes later today at this hour. null: not today anymore, or nobody has said when it comes. */
  mailAt: Moment.nullable(),
  /** What would stop new orders, or cost more, with its day. Only for whoever leads the shop. */
  soon: z.array(
    z.object({
      what: z.enum(["license", "agreement", "details", "bank", "fee", "goal"]),
      on: Day,
      /** The new license is here, and we look at it. */
      weLook: z.boolean(),
    }),
  ),
  /** The last order that came in, so that an open screen notices the one after it. */
  newest: z.string().nullable(),
  /** This person wants to hear it. */
  sound: z.boolean(),
});
export type Today = z.infer<typeof Today>;
export const getToday = endpoint({
  id: "getToday",
  method: "GET",
  path: "/v1/roaster/:shop/today",
  door: "staff",
  what: "One call for the morning screen: what is late, what is roasted, picked up and shipped today.",
  params: shop,
  answer: Today,
});
export const getShopMenu = endpoint({
  id: "getShopMenu",
  method: "GET",
  path: "/v1/roaster/:shop/menu",
  door: "member",
  weType: true,
  what: "What stands under each line of the menu on a phone. What somebody may not see is null.",
  params: shop,
  answer: z.object({
    day: z
      .object({
        pickups: z.number(),
        toShip: z.number(),
        /** Orders that somebody has to do something about today. */
        toDo: z.number(),
        roast: z.object({ on: Day, grams: z.number(), batches: z.number().nullable() }).nullable(),
      })
      .nullable(),
    coffees: z.number(),
    roastDays: z.array(z.number()),
    pickup: z.boolean(),
    ships: z.boolean(),
    /** In the last thirty days. */
    scans: z.number(),
    team: z.number(),
    payout: z.object({ on: Day, cents: Cents }).nullable(),
    /** For whoever leads the shop: who bought, who would read its news, and how it stood last night. */
    people: z.object({ customers: z.number(), readers: z.number(), standing: Standing }).nullable(),
    numbers: z
      .object({
        kept: Cents.nullable(),
        ahead: z.string().nullable(),
        paid: z.object({ month: z.string(), cents: Cents }).nullable(),
        tax: z.object({ cents: Cents, dueOn: Day }).nullable(),
      })
      .nullable(),
  }),
});
export const getRoast = endpoint({
  id: "getRoast",
  method: "GET",
  path: "/v1/roaster/:shop/roasts/:on",
  door: "staff",
  what: "The roast plan of a day: how much of each coffee, and what to pack. `next` is the next one.",
  params: shop.extend({ on: z.union([z.iso.date(), z.literal("next")]) }),
  answer: RoastPlan,
});
export const markRoasted = endpoint({
  id: "markRoasted",
  method: "POST",
  path: "/v1/roaster/:shop/roasts/:id/done",
  door: "staff",
  evenOld: true,
  what: "All roasted, or only some coffees. Customers hear it ten minutes later.",
  params: byId,
  body: z.object({
    /** null: everything. */
    products: z.array(z.uuid()).min(1).max(100).nullable(),
    /** This day stands on every bag. Once the day of the roast is over somebody has to say it. */
    on: Day.optional(),
    ago: Ago,
    /** What becomes of the others. */
    others: z
      .object({
        to: z.enum(["later_today", "next_roast"]),
        reason: z.enum(["repair", "illness", "green_late", "bad_batch", "other"]).default("bad_batch"),
        note: z.string().trim().max(280).nullish(),
      })
      .nullish(),
  }),
  answer: z.object({ orders: z.number() }),
});
export const undoRoasted = endpoint({
  id: "undoRoasted",
  method: "POST",
  path: "/v1/roaster/:shop/roasts/:id/undo",
  door: "staff",
  evenOld: true,
  what: "Within ten minutes. Nobody has heard of it yet.",
  params: byId,
  answer: Done,
});
export const moveRoast = endpoint({
  id: "moveRoast",
  method: "POST",
  path: "/v1/roaster/:shop/roasts/:id/move",
  door: "manager",
  what: "The whole roast on another day. Everybody in it hears it, and may take the money instead.",
  params: byId,
  body: z.object({ on: Day, reason: ShopReason, note: z.string().trim().max(280).nullish() }),
  answer: z.object({ orders: z.number() }),
});
export const cancelRoast = endpoint({
  id: "cancelRoast",
  method: "POST",
  path: "/v1/roaster/:shop/roasts/:id/cancel",
  door: "manager",
  what: "Nobody gets coffee from it, or not of these coffees. Each customer picks: the next roast, another coffee, or the money.",
  params: byId,
  body: z.object({
    reason: ShopReason,
    note: z.string().trim().max(280).nullish(),
    /** Only these coffees, and the rest is roasted as planned. Without it nothing of this roast takes place. */
    products: z.array(z.uuid()).min(1).max(100).nullish(),
  }),
  answer: z.object({ orders: z.number() }),
});
export const setExtra = endpoint({
  id: "setExtra",
  method: "PUT",
  path: "/v1/roaster/:shop/roasts/:id/extra",
  door: "staff",
  what: "Their own bags in the same roast: website, wholesale, shelf.",
  params: byId,
  body: z.object({
    product: z.uuid(),
    website: z.number().int().min(0).max(500_000).optional(),
    wholesale: z.number().int().min(0).max(500_000).optional(),
    shelf: z.number().int().min(0).max(500_000).optional(),
  }),
  answer: Done,
});
export const Sticker = z.object({
  number: z.string(),
  name: z.string(),
  coffee: z.string(),
  notes: z.array(z.string()),
  size: z.string(),
  grind: z.string(),
  get: HowToGet,
  roastedOn: Day.nullable(),
  best: DayRange.nullable(),
  /** Flavor was added, so the bag has to say what is in it. */
  ingredients: z.string().nullable(),
  allergens: z.string().nullable(),
  item: z.string(),
  bag: z.number(),
  /** The largest word on it: "Dana K.", and "Dana Kim" as soon as there is another Dana K. on the shelf. */
  called: z.string(),
  /** In other letters, as they wrote it. */
  typedName: z.string().nullable(),
  decaf: z.boolean(),
  /** "1 of 2" */
  n: z.number(),
  of: z.number(),
  /** Two people with this name: the number of the order is larger. */
  sameName: z.boolean(),
  gift: z.boolean(),
});
export type Sticker = z.infer<typeof Sticker>;
export const getStickers = endpoint({
  id: "getStickers",
  method: "GET",
  path: "/v1/roaster/:shop/stickers",
  door: "staff",
  what: "One sticker for each bag of a roast, or of one order.",
  params: shop,
  query: z.object({ roast: Day.optional(), order: z.string().max(20).optional() }),
  answer: z.object({
    shop: z.string(),
    town: z.string(),
    on: Day.nullable(),
    /** The bags of this shop have no label of their own, so its name and address stand on the sticker. null: nobody has said yet. */
    withAddress: z.boolean().nullable(),
    address: z.string().nullable(),
    stickers: z.array(Sticker),
  }),
});
export const GiftCard = z.object({
  number: z.string(),
  from: z.string(),
  to: z.string(),
  note: z.string().nullable(),
  coffee: z.string(),
  roastedOn: Day.nullable(),
  best: DayRange.nullable(),
});
export type GiftCard = z.infer<typeof GiftCard>;
export const getGiftCards = endpoint({
  id: "getGiftCards",
  method: "GET",
  path: "/v1/roaster/:shop/cards",
  door: "staff",
  what: "The cards that go into the boxes of gifts: of one order, or of all that have not left yet. No price.",
  params: shop,
  query: z.object({ order: z.string().max(20).optional() }),
  answer: z.object({ shop: z.string(), today: Day, cards: z.array(GiftCard) }),
});
export const roastEarly = endpoint({
  id: "roastEarly",
  method: "POST",
  path: "/v1/roaster/:shop/roasts/:id/early",
  door: "manager",
  what: "A day early: orders for it close now, and the regular orders of that day come along.",
  params: byId,
  answer: Done,
});
export const OtherDay = z.object({
  day: Day,
  isClosed: z.boolean(),
  /** Minutes after midnight. null: as always. */
  opens: z.number().nullable(),
  closes: z.number().nullable(),
  note: z.string().nullable(),
});
export type OtherDay = z.infer<typeof OtherDay>;
export const lookAtOtherDay = endpoint({
  id: "lookAtOtherDay",
  method: "GET",
  path: "/v1/roaster/:shop/other-days/:day",
  door: "staff",
  what: "Who would be hit by other hours on this day, and what is set for it already.",
  params: shop.extend({ day: Day }),
  answer: z.object({
    /** null: a day like all others. */
    now: OtherDay.nullable(),
    usual: z.array(z.object({ opens: z.number(), closes: z.number() })),
    /** They could pick up on this day, and hear of it. */
    people: z.number(),
    lastDayFor: z.number(),
    boxes: z.number(),
    mailComesAt: z.number().nullable(),
  }),
});
export const setOtherDay = endpoint({
  id: "setOtherDay",
  method: "PUT",
  path: "/v1/roaster/:shop/other-days/:day",
  door: "staff",
  what: "Other hours on one day, closed, or only a sentence for whoever comes. Staff can do it for today.",
  params: shop.extend({ day: Day }),
  body: z.object({
    isClosed: z.boolean(),
    opens: z.number().int().min(0).max(1439).nullable(),
    closes: z.number().int().min(1).max(1440).nullable(),
    note: z.string().trim().max(200).nullable(),
  }),
  answer: z.object({ people: z.number() }),
});
export const removeOtherDay = endpoint({
  id: "removeOtherDay",
  method: "DELETE",
  path: "/v1/roaster/:shop/other-days/:day",
  door: "staff",
  what: "As usual after all.",
  params: shop.extend({ day: Day }),
  answer: Done,
});
export const listOtherDays = endpoint({
  id: "listOtherDays",
  method: "GET",
  path: "/v1/roaster/:shop/other-days",
  door: "staff",
  what: "Single days with other hours, from today on.",
  params: shop,
  answer: z.array(OtherDay),
});
export const pauseShop = endpoint({
  id: "pauseShop",
  method: "POST",
  path: "/v1/roaster/:shop/pause",
  door: "manager",
  what: "No new orders for a while. What is paid goes on.",
  params: shop,
  body: z.object({
    until: z.union([z.literal("tomorrow"), Day]).nullable(),
    note: z.string().trim().max(200).nullish(),
  }),
  answer: Done,
});
export const resumeShop = endpoint({
  id: "resumeShop",
  method: "POST",
  path: "/v1/roaster/:shop/resume",
  door: "manager",
  what: "Orders are on again.",
  params: shop,
  answer: Done,
});
export const placeTestOrder = endpoint({
  id: "placeTestOrder",
  method: "POST",
  path: "/v1/roaster/:shop/test-order",
  door: "manager",
  what: "One order that never counts, to see both sides once.",
  params: shop,
  answer: z.object({ number: z.string() }),
});
export const roastTestOrder = endpoint({
  id: "roastTestOrder",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/roast-test",
  door: "staff",
  what: "The test order does not wait for its roast day.",
  params: byOrder,
  answer: Done,
});
export const removeTestOrder = endpoint({
  id: "removeTestOrder",
  method: "DELETE",
  path: "/v1/roaster/:shop/test-order/:number",
  door: "manager",
  what: "Takes the test order away. Tomorrow it goes by itself.",
  params: byOrder,
  answer: Done,
});
