import { z } from "zod";
import {
  BoxInList,
  Cents,
  CityPromises,
  CoffeeLook,
  Day,
  DayRange,
  Done,
  EveryWeeks,
  HowToGet,
  Moment,
  NewBagState,
  Photo,
} from "./common";
import { Standing } from "./customers";
import { endpoint } from "./endpoint";
import { LeftOut, OrderStatus, ProblemKind, ReportStatus, StopReason, TalkLine } from "./orders";

// The day of a roastery (Web group 7 and 14). Everything here is seen by the team only. Amounts are left out for staff:
// `money` is null for them.

const shop = z.object({ shop: z.string().max(80) });
const byNumber = shop.extend({ number: z.string().max(20) });
const byId = shop.extend({ id: z.uuid() });

/** So many seconds ago. A device without a signal sends its taps later, and the clock of a tablet can be wrong. */
export const Ago = z
  .number()
  .min(0)
  .max(7 * 86_400)
  .optional();
const Numbers = z.array(z.string().max(20)).min(1).max(200);
const HowHandedOver = z.object({
  /** "count": nobody saw it, but the count before closing says that the bag is gone. */
  proof: z.enum(["name", "code", "qr", "count"]),
  code: z.string().trim().max(8).nullish(),
  /** The shop asks for the code, and they showed a photo ID with the name instead. */
  idSeen: z.boolean().default(false),
  ago: Ago,
});

export const Role = z.enum(["owner", "manager", "staff", "accountant"]);
export type Role = z.infer<typeof Role>;

export const HeldBecause = z.enum([
  "license_ran_out",
  "agreement_missing",
  "details_unconfirmed",
  "bank_missing",
  "us",
]);

/** Which shop this is, and what stands beside every page of it. */
export const Work = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  market: z.object({ slug: z.string(), name: z.string() }),
  /** "IL" */
  region: z.string(),
  promises: CityPromises,
  timeZone: z.string(),
  status: z.enum(["page_only", "onboarding", "active", "paused", "offboarded"]),
  /** false: one of us typed it in, and the owner has not said yes to it yet (Web 6.20). */
  isPublic: z.boolean(),
  takesOrders: z.boolean(),
  heldBecause: HeldBecause.nullable(),
  /** What one of us wrote, when that is the reason. */
  heldNote: z.string().nullable(),
  /** Only when that is the reason. */
  licenseEnded: Day.nullable(),
  pausedUntil: Day.nullable(),
  pausedAt: Moment.nullable(),
  pauseNote: z.string().nullable(),
  /** Somebody gave notice: the last day for new orders, and whether it is over (Web 9.6). */
  leaving: z.object({ lastOrderOn: Day, isOver: z.boolean() }).nullable(),
  today: Day,
  now: Moment,
  role: Role,
  /** Staff sees the Monday review only if an owner lets them. */
  seesReview: z.boolean(),
  /** Of the staff only whoever an owner lets writes to a customer. A tablet of the shop asks who it is, and then it counts for that person. */
  mayWrite: z.boolean(),
  /** Problems that need an answer from the shop. */
  waiting: z.number(),
  me: z.object({ name: z.string(), email: z.string() }),
  /** They work in several shops. */
  others: z.boolean(),
  /** One of us looks at the numbers, because an owner allows it until then. Nothing can be changed. */
  lookingUntil: Moment.nullable(),
  /** One of us types this shop in for its owner. Nothing of it is public (Web 10.23). */
  weType: z.boolean(),
  /** Does it supply businesses, and how many of them wait for an answer (Web 13.4)? */
  wholesale: z.object({ on: z.boolean(), asks: z.number() }),
});
export type Work = z.infer<typeof Work>;

export const myShops = endpoint({
  id: "myShops",
  method: "GET",
  path: "/v1/roaster/mine",
  door: "signed_in",
  what: "Which shops this person can open, and as what.",
  answer: z.object({
    shops: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        neighborhood: z.string().nullable(),
        role: Role,
        takesOrders: z.boolean(),
        status: Work.shape.status,
        /** What waits there today: orders to hand over or to pack. */
        waiting: z.number(),
      }),
    ),
  }),
});

export const getWork = endpoint({
  id: "getWork",
  method: "GET",
  path: "/v1/roaster/:shop",
  door: "member",
  weType: true,
  what: "The frame around every page of a shop: its name, its state, who looks.",
  params: shop,
  answer: Work,
});

/** One coffee of an order, as somebody finds its bag on the shelf. */
export const LineItem = z.object({
  item: z.string(),
  product: z.string(),
  name: z.string(),
  size: z.string(),
  grind: z.string(),
  quantity: z.number(),
  look: CoffeeLook,
  decaf: z.boolean(),
  /** One bag of it must not leave the shop. */
  stopped: z.boolean(),
});
export type LineItem = z.infer<typeof LineItem>;

/**
 * Why a box with a label must not go out like this. stopped: all of it is from a stopped roast. part: one of its coffees is, and it was packed before
 * that. money_back, new_bag: nobody waits for it.
 */
export const WhyItStays = z.enum(["stopped", "part", "money_back", "new_bag"]);
export type WhyItStays = z.infer<typeof WhyItStays>;

/** One order as a line of a list. */
export const WorkLine = z.object({
  number: z.string(),
  /** "Dana K." */
  name: z.string(),
  /** "House Espresso, 12 oz × 2" */
  coffees: z.string(),
  bags: z.number(),
  get: HowToGet,
  status: OrderStatus,
  roastOn: Day.nullable(),
  roastedOn: Day.nullable(),
  readyAt: Moment.nullable(),
  /** "Evanston, IL" */
  town: z.string().nullable(),
  /** Its label is printed, and the mail has not scanned it. */
  label: z.boolean(),
  /** Where its box is, once the mail has it. */
  box: BoxInList.nullable(),
  /** A box that came back stands in the shop. */
  cameBack: z.boolean(),
  /** The customer has to answer a question first. */
  asks: z.boolean(),
  isTest: z.boolean(),
  isNewBag: z.boolean(),
  /** One bag of it must not leave the shop, because its roast was stopped. `items` says which one. */
  stopped: z.boolean(),
  /** None of its bags may. */
  stays: z.boolean(),
  /** A card goes in the box, and no price. `waits`: nobody has said where it goes. */
  gift: z.enum(["waits", "ready"]).nullable(),
  /** The whole name, as it is called out: "Dana Kim". */
  called: z.string(),
  /** The same for all orders of one person at this shop, and for nobody else, also if two have the same name. It says nothing about them. */
  person: z.string(),
  items: z.array(LineItem),
  /** They get it every so many weeks. */
  regular: EveryWeeks.nullable(),
  /** The last day on which it waits on the shelf. */
  holdUntil: Day.nullable(),
  pickupFrom: Moment.nullable(),
  /** The shop needed longer, and has said until when. */
  newTime: z.boolean(),
  /** Somebody else picks it up. */
  friend: z.boolean(),
  /** Bought from the bags that were ready. It has no roast to wait for. */
  fromReady: z.boolean(),
  /** It was packed for the mail, and somebody picks it up after all: it has to come out of its box. */
  wasBoxed: z.boolean(),
  /** A box has to be with the mail on this day. */
  leavesOn: Day.nullable(),
  /** When a box should be there. */
  arrives: z.object({ from: Day, until: Day }).nullable(),
  placedAt: Moment.nullable(),
  /** It is over, and its bag has never left: another one goes out instead. */
  neverLeft: z.boolean(),
  /** The other one does not go out either, because its customer took the money. */
  moneyInstead: z.boolean(),
  /** Who has given it away, and how. "customer": they said it themselves. */
  handed: z
    .object({
      at: Moment,
      by: z.string().nullable(),
      how: z.enum(["name", "code", "qr", "count", "customer"]).nullable(),
    })
    .nullable(),
});
export type WorkLine = z.infer<typeof WorkLine>;

/** 5 lb bags for a café or an office (13.6), as somebody packs them. */
export const BusinessBags = z.object({
  number: z.string(),
  company: z.string(),
  lines: z.array(z.object({ name: z.string(), bags: z.number() })),
  grind: z.string(),
  getsThere: z.enum(["delivery", "shipping", "pickup"]),
  goesOutOn: Day.nullable(),
  /** It left the shop. */
  isOut: z.boolean(),
  /** Coffees in it whose roast was stopped. As long as it is here, all of it stays. */
  stopped: z.array(z.string()),
});
export type BusinessBags = z.infer<typeof BusinessBags>;

export const RoastBrief = z.object({
  id: z.string(),
  on: Day,
  status: z.enum(["open", "closed", "roasted", "cancelled"]),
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
  roastedAt: Moment.nullable(),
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
  /** Nobody can order for it anymore, and in a minute the regular orders are in it, too. */
  isClosing: z.boolean(),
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
  days: z.array(z.object({ on: Day, status: RoastBrief.shape.status, bags: z.number() })),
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
    products: z.array(z.uuid()).max(100).nullable(),
    /** Pressed after midnight, or on the next morning. This day stands on every bag. */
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

export const ShopReason = z.enum(["repair", "illness", "green_late", "bad_batch", "other"]);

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

/** to_roast: everything that waits for a roast, day by day. done: what is over, the last one first. */
export const OrdersShown = z.enum(["open", "today", "next", "to_roast", "waiting", "to_ship", "done"]);
export type OrdersShown = z.infer<typeof OrdersShown>;

export const listShopOrders = endpoint({
  id: "listShopOrders",
  method: "GET",
  path: "/v1/roaster/:shop/orders",
  door: "staff",
  what: "Orders by what has to happen with them, or by a name or number.",
  params: shop,
  query: z.object({
    show: OrdersShown.default("open"),
    q: z.string().trim().max(80).optional(),
    before: z.string().max(20).optional(),
  }),
  answer: z.object({
    counts: z.object({
      open: z.number(),
      today: z.number(),
      next: z.number(),
      waiting: z.number(),
      to_ship: z.number(),
    }),
    orders: z.array(WorkLine),
    /** Bags of cafés and offices with this name. Only of a search. */
    cafes: z.array(BusinessBags),
    next: z.string().nullable(),
  }),
});

/**
 * What somebody showed or said at the counter. here: hand it over. waits: it is not roasted yet. elsewhere: another shop has it. picked_up: somebody
 * has it already. by_mail: it goes there in a box. replaced: another bag goes out for it, with the same code. cancelled, stopped: nobody gets this one.
 */
export const CodeFound = z.object({
  state: z.enum(["here", "waits", "elsewhere", "picked_up", "replaced", "by_mail", "cancelled", "stopped"]),
  /** null: it belongs to another shop. */
  number: z.string().nullable(),
  name: z.string(),
  coffees: z.string(),
  shop: z.object({ name: z.string(), town: z.string().nullable() }).nullable(),
  /** When it was picked up. */
  at: Moment.nullable(),
  by: z.string().nullable(),
  roastOn: Day.nullable(),
  pickupFrom: Moment.nullable(),
});
export type CodeFound = z.infer<typeof CodeFound>;

export const lookAtCode = endpoint({
  id: "lookAtCode",
  method: "POST",
  path: "/v1/roaster/:shop/shown-code",
  door: "staff",
  evenOld: true,
  what: "Whose bag it is, from the four numbers, or from the picture on a phone. Nothing found: nobody has this code.",
  params: shop,
  body: z.object({
    code: z.string().trim().max(8),
    /** Only the picture holds it. */
    number: z.string().max(20).optional(),
  }),
  answer: z.object({ found: z.array(CodeFound) }),
});

export const ShopStep = z.enum([
  "mark_ready",
  "hand_over",
  "undo_hand_over",
  "cannot_make",
  "from_shelf",
  "print_label",
  "cancel_label",
  "roast_test",
  /** Another bag was given, or there is none left (roasters 3.20). */
  "bag_wrong",
  /** It is still here, although somebody had pressed “Hand over” (roasters 3.25). */
  "still_here",
]);

export const ShopOrder = z.object({
  number: z.string(),
  status: OrderStatus,
  get: HowToGet,
  today: Day,
  now: Moment,
  /** As the customer typed it. */
  name: z.string(),
  can: z.array(ShopStep),
  /** The shop asks for the code every time. */
  needsCode: z.boolean(),
  undoUntil: Moment.nullable(),
  placedAt: Moment,
  roastOn: Day.nullable(),
  roastedOn: Day.nullable(),
  pickupFrom: Moment.nullable(),
  readyAt: Moment.nullable(),
  holdUntil: Day.nullable(),
  keptUntil: Day.nullable(),
  leavesOn: Day.nullable(),
  arrives: DayRange.nullable(),
  town: z.string().nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      size: z.string(),
      grind: z.string(),
      quantity: z.number(),
      cents: Cents,
      photo: Photo.nullable(),
      roastedOn: Day.nullable(),
      stopped: z.boolean(),
    }),
  ),
  /** Nobody makes these bags, or looks for them. */
  without: z.array(LeftOut),
  history: z.array(
    z.object({
      what: z.string(),
      at: Moment,
      /** A first name of the team, "customer", or null for the clock. */
      by: z.string().nullable(),
      proof: z.enum(["name", "code", "qr", "count"]).nullable(),
      note: z.string().nullable(),
    }),
  ),
  /** Not for staff. */
  money: z
    .object({
      coffeeCents: Cents,
      commissionCents: Cents,
      commissionBps: z.number(),
      because: z.enum(["first", "repeat", "own", "new_bag"]),
      cardFeeCents: Cents,
      /** The label of a new bag, or free shipping by the shop. */
      labelCents: Cents,
      /** What went back to the customer is not the shop's anymore, less our commission and the card fee, which come back, too. */
      backCents: Cents,
      receiveCents: Cents,
      /** The customer paid this much less, and that is on us. */
      oursCents: Cents,
      /** On this Friday, once the coffee is with the customer. */
      paidOn: Day.nullable(),
    })
    .nullable(),
  customer: z.object({
    name: z.string(),
    isNew: z.boolean(),
    broughtBy: z.enum(["platform", "roastery"]),
    /** Only of people the shop brought itself. */
    email: z.string().nullable(),
  }),
  box: z
    .object({
      status: z.enum(["buying", "label", "in_transit", "late", "delivered", "returning", "returned"]),
      tracking: z.string().nullable(),
      labelUrl: z.string().nullable(),
      /** null: USPS is still making its label. */
      printedAt: Moment.nullable(),
      news: z.string().nullable(),
      expectedOn: Day.nullable(),
      grams: z.number(),
    })
    .nullable(),
  /** What we wrote to the customer came back: say it at the counter. */
  emailFails: z.boolean(),
  /** We asked the customer something. */
  asks: z
    .object({
      kind: z.enum(["moved", "cannot_make", "returned", "shop_closed", "not_ready", "late"]),
      answerBy: Moment,
      /** What happens if they say nothing. The second time it is the money. */
      withoutAnswer: z.string(),
      chosen: z.string().nullable(),
    })
    .nullable(),
  /** The next roast with this coffee, for "Move it to the next roast". */
  next: z.object({ on: Day, pickupFrom: Moment }).nullable(),
  totalCents: Cents,
  problems: z.array(z.object({ id: z.string(), kind: ProblemKind, status: ReportStatus })),
  talk: z.array(TalkLine),
  isTest: z.boolean(),
  /** They get it every so many weeks. */
  regular: EveryWeeks.nullable(),
  /** Whose gift it is, for whom, and what stands on the card in the box (12.9). */
  gift: z
    .object({ from: z.string(), to: z.string(), note: z.string().nullable(), waits: z.boolean() })
    .nullable(),
  /** It is a new bag for this order. */
  replaces: z.string().nullable(),
  newBags: z.array(z.string()),
  /** How the last of them stands. */
  newBagState: NewBagState.nullable(),
  /** Nobody waits for any of it anymore: they get another bag instead, or the money. With only one of two bags settled the other one still counts. */
  isReplaced: z.boolean(),
  moneyInstead: z.boolean(),
  /**
   * The stop that keeps a bag of it here, and what its customer wants for that bag. `told`: false until we have written to them. settled: they had
   * something for it before.
   */
  stop: z
    .object({
      id: z.string(),
      told: z.boolean(),
      choice: z.enum(["new_bag", "refund", "settled"]).nullable(),
    })
    .nullable(),
  /** Others with the same first name on the same shelf. */
  sameName: z.array(z.string()),
  /** The whole name, as it is called out and as it stands on the bag. */
  called: z.string(),
  /** They wrote it in other letters. */
  typedName: z.string().nullable(),
  /** Somebody else picks it up. */
  friend: z.boolean(),
  newTime: z.boolean(),
  /** They asked their bank for the money. The shop has nothing to do. */
  atBankSince: Moment.nullable(),
  /** The name next to it on the shelf, if that bag was given away today. */
  neighbor: z.object({ name: z.string(), at: Moment }).nullable(),
  lineItems: z.array(LineItem),
});
export type ShopOrder = z.infer<typeof ShopOrder>;

export const getShopOrder = endpoint({
  id: "getShopOrder",
  method: "GET",
  path: "/v1/roaster/:shop/orders/:number",
  door: "staff",
  what: "One order as the shop sees it.",
  params: byNumber,
  answer: ShopOrder,
});

export const markReady = endpoint({
  id: "markReady",
  method: "POST",
  path: "/v1/roaster/:shop/ready",
  door: "staff",
  evenOld: true,
  what: "These bags stand on the shelf. Each customer gets an email, and the seven days start.",
  params: shop,
  body: z.object({ numbers: Numbers, ago: Ago }),
  answer: z.object({ ready: z.array(z.string()), not: z.array(z.string()) }),
});

export const handOver = endpoint({
  id: "handOver",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/hand-over",
  door: "staff",
  evenOld: true,
  what: "The bag is in their hands. A tap without a signal carries its own time.",
  params: byNumber,
  body: HowHandedOver.extend({ at: Moment.nullish() }),
  answer: Done,
});

export const handOverMany = endpoint({
  id: "handOverMany",
  method: "POST",
  path: "/v1/roaster/:shop/bags/hand-over",
  door: "staff",
  evenOld: true,
  what: "One person, several bags: all of them at once, or none. The code of one of them is enough for all that this person has bought.",
  params: shop,
  body: HowHandedOver.extend({ numbers: z.array(z.string().max(20)).min(1).max(20) }),
  answer: Done,
});

export const atCounter = endpoint({
  id: "atCounter",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/counter",
  door: "staff",
  evenOld: true,
  what: "What happened to a bag: another one given, none left, or it lay on the table when they were gone.",
  params: byNumber,
  body: z.discriminatedUnion("what", [
    z.object({
      what: z.literal("another_bag"),
      item: z.uuid().nullable(),
      because: z.enum(["torn", "wrong_grind", "wrong_coffee", "wants_another"]),
      /** It was one of the bags that anybody can buy. */
      fromReady: z.boolean(),
      ago: Ago,
    }),
    z.object({
      what: z.literal("none_left"),
      item: z.uuid().nullable(),
      because: z.enum(["torn", "wrong_grind", "wrong_coffee", "wants_another", "not_found"]),
      ago: Ago,
    }),
    z.object({ what: z.literal("still_here"), because: z.enum(["forgot", "somebody_else"]), ago: Ago }),
  ]),
  answer: Done,
});

export const hideName = endpoint({
  id: "hideName",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/hide-name",
  door: "staff",
  what: "Somebody has typed an insult. The number of the order stands in its place, and we hear of it.",
  params: byNumber,
  answer: Done,
});

// ---- A promise, and a day that is not like the others ----

export const sayNewTime = endpoint({
  id: "sayNewTime",
  method: "POST",
  path: "/v1/roaster/:shop/new-time",
  door: "staff",
  what: "Their bags are ready later. They hear it right away, and until then nobody can take the money back.",
  params: shop,
  body: z.object({
    /** All bags of this roast that are not on the shelf yet, or only these orders. */
    roastOn: Day.nullable(),
    numbers: Numbers.nullable(),
    at: Moment,
  }),
  answer: z.object({ orders: z.number() }),
});

export const askLater = endpoint({
  id: "askLater",
  method: "POST",
  path: "/v1/roaster/:shop/ask-later",
  door: "staff",
  what: "“Did you roast today?” Later tonight. Whoever says it twice is asked at nine from then on.",
  params: shop,
  body: z.object({ roastOn: Day }),
  answer: z.object({ askAt: Moment }),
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

export const undoHandOver = endpoint({
  id: "undoHandOver",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/undo",
  door: "staff",
  evenOld: true,
  what: "Wrong person, within ten minutes.",
  params: byNumber,
  answer: Done,
});

export const cannotMake = endpoint({
  id: "cannotMake",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/cannot-make",
  door: "staff",
  what: "We ask the customer what they want instead.",
  params: byNumber,
  body: z.object({
    reason: ShopReason,
    note: z.string().trim().max(280).nullish(),
    items: z.array(z.uuid()).max(30).nullish(),
  }),
  answer: Done,
});

export const writeToCustomer = endpoint({
  id: "writeToCustomer",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/message",
  door: "staff",
  what: "We send it for them and pass on the reply.",
  person: true,
  params: byNumber,
  body: z.object({ body: z.string().trim().min(2).max(1000) }),
  answer: Done,
});

export const takeOffShelf = endpoint({
  id: "takeOffShelf",
  method: "PUT",
  path: "/v1/roaster/:shop/orders/:number/off-shelf",
  door: "staff",
  evenOld: true,
  what: "This bag belongs to nobody anymore, and is off the shelf. A fresh one can be sold again.",
  params: byNumber,
  body: z.object({ sellAgain: z.boolean() }),
  answer: z.object({ bags: z.number() }),
});

export const boxDamaged = endpoint({
  id: "boxDamaged",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/box-damaged",
  door: "staff",
  what: "The box came back, and the bags in it are damaged. We pay for new ones, or give the money back if nobody knows the right address.",
  params: byNumber,
  answer: z.object({ solvedWith: z.enum(["new_bag", "refund"]) }),
});

export const fromShelf = endpoint({
  id: "fromShelf",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/from-shelf",
  door: "staff",
  what: "A good bag of it stands on the shelf, so the new one goes out today.",
  params: byNumber,
  answer: Done,
});

export const BoxToShip = z.object({
  number: z.string(),
  name: z.string(),
  town: z.string(),
  coffees: z.string(),
  /** Coffees of the same order that do not go in the box, because their roast was stopped. */
  stays: z.array(z.string()),
  /** Worked out from the bags. */
  grams: z.number(),
  ounces: z.number(),
  /** What the customer was charged, or what the label costs by our table. */
  cents: Cents,
  /** If it goes with the next mail. */
  arrives: DayRange.nullable(),
  paidBy: z.enum(["customer", "roastery", "platform"]),
  status: z.enum(["none", "buying", "label"]),
  labelUrl: z.string().nullable(),
  printedAt: Moment.nullable(),
  roastedOn: Day.nullable(),
  cameBack: z.boolean(),
  /** A card goes in the box, and nothing with a price. */
  isGift: z.boolean(),
  /**
   * late: it should have left before today. after_all: it waited on the shelf, and goes by mail now. new_address: it came back, and has another
   * label. not_scanned: its label is two days old, and nobody has seen the box. The others: it has a label, and must not go out like this.
   */
  hint: z.enum(["late", "after_all", "new_address", "not_scanned", ...WhyItStays.options]).nullable(),
  /** On this day it should leave, or should have left. */
  leavesOn: Day.nullable(),
  /** Its label has “Test” on it and costs nothing. */
  isTest: z.boolean(),
});
export type BoxToShip = z.infer<typeof BoxToShip>;

const Inches = z.number().min(0.1).max(108);
/** The outside of a box for so much coffee, in inches. */
const BoxMeasure = z.object({
  upToGrams: z.number().int(),
  length: Inches,
  width: Inches,
  height: Inches,
});
export type BoxMeasure = z.infer<typeof BoxMeasure>;

export const listBoxes = endpoint({
  id: "listBoxes",
  method: "GET",
  path: "/v1/roaster/:shop/labels",
  door: "staff",
  what: "Boxes that go out: with a label, and without one.",
  params: shop,
  answer: z.object({
    boxes: z.array(BoxToShip),
    /** One box for each weight, the smallest first. `isOurs`: nobody has measured it yet, so it is what we guess. */
    sizes: z.array(BoxMeasure.extend({ isOurs: z.boolean() })),
    /** The next mail, whose day stands on a label from now. `at`: minutes after midnight, or null as long as nobody has said when it comes. */
    mail: z.object({ on: Day, at: z.number().nullable() }),
    /** The last ones were heavier than we had said, so somebody should weigh them. */
    weighThem: z.boolean(),
    /** Labels do not come right now. We keep trying since then. */
    labelsWaitSince: Moment.nullable(),
    /** The mail comes for them on this day. */
    collect: z.object({ on: Day, boxes: z.number() }).nullable(),
  }),
});

export const printLabels = endpoint({
  id: "printLabels",
  method: "POST",
  path: "/v1/roaster/:shop/labels",
  door: "staff",
  what: "Buys one label for each box. Twice buys once.",
  params: shop,
  body: z.object({
    boxes: z
      .array(z.object({ number: z.string().max(20), grams: z.number().int().min(20).max(30_000).nullish() }))
      .min(1)
      .max(100),
    /** Only the boxes that somebody measured just now. They stay for the next time. */
    sizes: z.array(BoxMeasure).max(10).optional(),
  }),
  answer: Done,
});

export const cancelLabel = endpoint({
  id: "cancelLabel",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/label/cancel",
  door: "staff",
  what: "Not shipping this one. The label gives its price back.",
  params: byNumber,
  answer: Done,
});

export const askToCollect = endpoint({
  id: "askToCollect",
  method: "POST",
  path: "/v1/roaster/:shop/labels/collect",
  door: "staff",
  what: "The mail collects the boxes, free, with the next mail.",
  params: shop,
  answer: z.object({ on: Day, boxes: z.number() }),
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
  params: byNumber,
  answer: Done,
});

export const removeTestOrder = endpoint({
  id: "removeTestOrder",
  method: "DELETE",
  path: "/v1/roaster/:shop/test-order/:number",
  door: "manager",
  what: "Takes the test order away. Tomorrow it goes by itself.",
  params: byNumber,
  answer: Done,
});

// ---- When something is wrong ------------------------------------------------------------------------

export const OwnProblemKind = z.enum([
  "wrong_grind",
  "wrong_coffee",
  "torn_bag",
  "burnt_or_stale",
  "late",
  "other",
]);

export const ShopProblem = z.object({
  id: z.string(),
  /** From here, or typed in by the shop. */
  place: z.enum(["eightblocks", "counter", "website", "wholesale"]),
  on: Day,
  kind: z.string(),
  name: z.string().nullable(),
  coffee: z.string().nullable(),
  color: z.string().nullable().describe("The color of that coffee."),
  roastedOn: Day.nullable(),
  solvedWith: z.string().nullable(),
  /** What it cost the shop. null for staff. */
  costCents: Cents.nullable(),
  /** We paid for it. */
  onUs: z.boolean(),
  status: z.enum(["waits_for_shop", "waits_for_us", "solved", "disagreed", "nothing"]),
});
export type ShopProblem = z.infer<typeof ShopProblem>;

export const listShopProblems = endpoint({
  id: "listShopProblems",
  method: "GET",
  path: "/v1/roaster/:shop/problems",
  door: "staff",
  what: "Everything that went wrong in six months, from here and from their own counter.",
  params: shop,
  answer: z.object({
    questions: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        kind: ProblemKind,
        handedOverAt: Moment.nullable(),
        answerBy: Moment,
      }),
    ),
    since: Day,
    /** Orders in this time, from here. */
    orders: z.number(),
    shopPaidCents: Cents.nullable(),
    wePaidCents: Cents,
    problems: z.array(ShopProblem),
    /** Stopped batches that are not over. */
    stops: z.array(
      z.object({ id: z.string(), coffee: z.string(), roastedOn: Day, kind: z.enum(["quality", "safety"]) }),
    ),
  }),
});

export const getShopProblem = endpoint({
  id: "getShopProblem",
  method: "GET",
  path: "/v1/roaster/:shop/problems/:id",
  door: "staff",
  what: "One report, as the shop sees it: what was said, what we did, and what it costs.",
  params: byId,
  answer: z.object({
    id: z.string(),
    kind: ProblemKind,
    status: ReportStatus,
    number: z.string(),
    name: z.string(),
    at: Moment,
    note: z.string().nullable(),
    photos: z.array(z.string()),
    items: z
      .array(LineItem)
      .describe("The bags that it is about. All of the order when they did not say which."),
    coffee: z.string().nullable(),
    photo: Photo.nullable(),
    bags: z.number(),
    solvedWith: z.enum(["new_bag", "refund", "nothing"]).nullable(),
    newBag: z
      .object({
        number: z.string(),
        roastOn: Day.nullable(),
        status: OrderStatus,
        /** "I have one on the shelf" */
        mayTakeFromShelf: z.boolean(),
      })
      .nullable(),
    refundCents: Cents.nullable(),
    pays: z.enum(["roastery", "platform", "carrier", "customer", "nobody"]).nullable(),
    /** Not for staff. */
    costCents: Cents.nullable(),
    labelCents: Cents.nullable(),
    commissionBackCents: Cents.nullable(),
    paidOn: Day.nullable(),
    disagreeBy: Day.nullable(),
    agreedAt: Moment.nullable(),
    disagreedAt: Moment.nullable(),
    disagreedNote: z.string().nullable(),
    settled: z.object({ at: Moment, right: z.boolean(), text: z.string().nullable() }).nullable(),
    /** We asked the shop, and it has not answered. */
    question: z
      .object({
        answerBy: Moment,
        answer: z.enum(["mixed_up", "still_here", "was_here", "no_answer"]).nullable(),
        handedOver: z
          .object({
            at: Moment,
            by: z.string().nullable(),
            proof: z.enum(["name", "code", "qr", "count"]).nullable(),
          })
          .nullable(),
        /** Others who picked up on that day, with that first name (`isSame`) or with one that somebody could take for it. */
        sameName: z.array(z.object({ name: z.string(), at: Moment, isSame: z.boolean() })),
        nextRoast: Day.nullable(),
      })
      .nullable(),
  }),
});

export const agreeWithProblem = endpoint({
  id: "agreeWithProblem",
  method: "POST",
  path: "/v1/roaster/:shop/problems/:id/agree",
  door: "staff",
  what: "That is right.",
  params: byId,
  answer: Done,
});

export const disagreeWithProblem = endpoint({
  id: "disagreeWithProblem",
  method: "POST",
  path: "/v1/roaster/:shop/problems/:id/disagree",
  door: "manager",
  what: "A person reads both sides again. The customer keeps the new bag either way.",
  params: byId,
  body: z.object({
    note: z.string().trim().min(3).max(2000),
    photos: z.array(z.uuid()).max(6).default([]),
  }),
  answer: Done,
});

export const answerShopQuestion = endpoint({
  id: "answerShopQuestion",
  method: "POST",
  path: "/v1/roaster/:shop/problems/:id/answer",
  door: "staff",
  what: "Who picked it up? Is it still there? One tap within 24 hours.",
  params: byId,
  body: z.object({
    answer: z.enum(["mixed_up", "still_here", "was_here"]),
    note: z.string().trim().max(1000).nullish(),
  }),
  answer: Done,
});

export const sendShopPhoto = endpoint({
  id: "sendShopPhoto",
  method: "POST",
  path: "/v1/roaster/:shop/photos",
  door: "staff",
  what: "A picture of the shop for a report. The file itself is the body.",
  params: shop,
  answer: z.object({ id: z.string(), url: z.string() }),
});

export const addOwnProblem = endpoint({
  id: "addOwnProblem",
  method: "POST",
  path: "/v1/roaster/:shop/problems",
  door: "staff",
  what: "Something went wrong at their own counter, on their website or at a café.",
  params: shop,
  body: z.object({
    place: z.enum(["counter", "website", "wholesale"]),
    on: Day,
    kind: OwnProblemKind,
    product: z.uuid().nullish(),
    roastedOn: Day.nullish(),
    solvedWith: z.enum(["new_bag", "money_back", "sorry"]),
    costCents: Cents.min(0).max(1_000_000).default(0),
    note: z.string().trim().max(500).nullish(),
  }),
  answer: z.object({ id: z.string() }),
});

export const getQuality = endpoint({
  id: "getQuality",
  method: "GET",
  path: "/v1/roaster/:shop/quality",
  door: "staff",
  what: "What the pattern says: kinds of problems, problems in 100 orders, and what people taste.",
  params: shop,
  answer: z.object({
    since: Day,
    kinds: z.array(z.object({ kind: z.string(), count: z.number() })),
    months: z.array(z.object({ month: Day, problems: z.number(), orders: z.number() })),
    /** Only coffees with five answers or more carry numbers. */
    tastes: z.array(
      z.object({
        coffee: z.string(),
        answers: z.number(),
        again: z.number().nullable(),
        why: z
          .object({
            too_sour: z.number(),
            too_bitter: z.number(),
            too_light: z.number(),
            too_dark: z.number(),
            tasted_old: z.number(),
          })
          .nullable(),
      }),
    ),
  }),
});

export const lookAtBatch = endpoint({
  id: "lookAtBatch",
  method: "GET",
  path: "/v1/roaster/:shop/batches",
  door: "staff",
  what: "Where the bags of one roast are, before it is stopped.",
  params: shop,
  query: z.object({ product: z.uuid().optional(), roasted: Day.optional() }),
  answer: z.object({
    /** What was roasted lately. */
    roasts: z.array(z.object({ product: z.string(), coffee: z.string(), roastedOn: Day, bags: z.number() })),
    chosen: z
      .object({
        product: z.string(),
        coffee: z.string(),
        roastedOn: Day,
        shelf: z.number(),
        bags: z.number(),
        people: z.number(),
        /** What people paid for them. */
        cents: Cents.nullable(),
        website: z.number(),
        wholesale: z.number(),
        counter: z.number(),
        /** Cafés and offices that ordered it here. They hear it from us. */
        businesses: z.array(z.string()),
        /** Those of them that have it already. For the others it stays in the shop. */
        cafesHave: z.array(z.string()),
        /** So much comes off the invoices of those. */
        cafesCents: Cents.nullable(),
      })
      .nullable(),
  }),
});

export const stopBatch = endpoint({
  id: "stopBatch",
  method: "POST",
  path: "/v1/roaster/:shop/batch-stops",
  door: "staff",
  evenOld: true,
  what: "Takes one roast off sale and tells everybody who bought it here.",
  person: true,
  once: true,
  params: shop,
  body: z.object({
    product: z.uuid(),
    roastedOn: Day,
    kind: z.enum(["quality", "safety"]),
    message: z.string().trim().min(3).max(1000),
  }),
  answer: z.object({ stopId: z.string(), people: z.number() }),
});

export const getShopStop = endpoint({
  id: "getShopStop",
  method: "GET",
  path: "/v1/roaster/:shop/batch-stops/:id",
  door: "staff",
  what: "A stopped batch: who has read it, what they chose, what is left to do.",
  params: byId,
  answer: z.object({
    id: z.string(),
    kind: z.enum(["quality", "safety"]),
    coffee: z.string(),
    roastedOn: Day,
    /** What people were told. Null: nobody has written to them yet, and `reason` says why it was stopped. */
    message: z.string().nullable(),
    reason: StopReason.nullable(),
    stoppedAt: Moment,
    stoppedBy: z.enum(["roastery", "us", "rule"]),
    toldAt: Moment.nullable(),
    chooseBy: Day.nullable(),
    reopenedAt: Moment.nullable(),
    people: z.number(),
    read: z.number(),
    newBags: z.number(),
    refunds: z.number(),
    refundCents: Cents.nullable(),
    undecided: z.number(),
    /** They have a label already, and one of its bags may be in there. */
    boxes: z.array(z.object({ number: z.string(), name: z.string(), why: WhyItStays })),
    /** Cafés and offices that got some of it here. Somebody calls them first. */
    cafes: z.array(z.object({ number: z.string(), company: z.string(), phone: z.string().nullable() })),
    reportsBefore: z.number(),
    steps: z.array(
      z.object({
        step: z.enum(["shelf", "cafes", "own_website", "counter_sign", "written_down"]),
        done: z.boolean(),
        by: z.string().nullable(),
        at: Moment.nullable(),
        note: z.string().nullable(),
      }),
    ),
  }),
});

export const reopenBatch = endpoint({
  id: "reopenBatch",
  method: "POST",
  path: "/v1/roaster/:shop/batch-stops/:id/reopen",
  door: "staff",
  what: "This coffee is fine again. Only we can open what nobody should drink.",
  // Whoever takes back what a person has said says who they are.
  person: true,
  params: byId,
  answer: Done,
});

export const tickStopStep = endpoint({
  id: "tickStopStep",
  method: "PUT",
  path: "/v1/roaster/:shop/batch-stops/:id/steps/:step",
  door: "staff",
  evenOld: true,
  what: "One thing after a stopped batch is done.",
  params: byId.extend({ step: z.enum(["shelf", "cafes", "own_website", "counter_sign", "written_down"]) }),
  body: z.object({ done: z.boolean(), note: z.string().trim().max(1000).nullish() }),
  answer: Done,
});
