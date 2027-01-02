import { z } from "zod";
import { Cents, Day, Done, Moment, OpenWindow } from "./common";
import { endpoint } from "./endpoint";
import { byId, shop } from "./fields";

// Days, hours, the page and the links of a shop (Web 8.6 to 8.10, 8.18, 8.19, 8.25).

const text = (max: number) => z.string().trim().max(max);
/**
 * A new name, address or phone that waits for our look. `new_town`: nobody has looked up its sales tax. `our_look`: nothing of that is true anymore, and
 * nobody of us has been here yet.
 */
const Waits = z.object({
  field: z.enum(["name", "address", "phone"]),
  now: z.string(),
  after: z.string(),
  because: z.enum(["first_week", "somebody_else", "new_town", "our_look"]),
});
/** Minutes after midnight. */
const Minutes = z.number().int().min(0).max(1439);

export const RoastRhythm = z.object({
  id: z.string(),
  weekday: z.number(),
  everyWeeks: z.number(),
  firstOn: Day.nullable(),
  closes: z.object({ daysBefore: z.number(), at: z.number() }),
  pickup: z.object({ daysAfter: z.number(), at: z.number() }),
  boxes: z.object({ daysAfter: z.number(), at: z.number().nullable() }),
  maxBags: z.number().nullable(),
  coffees: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The next one that still takes orders. */
  next: z
    .object({ id: z.string(), on: Day, orderBy: Moment, pickupFrom: Moment, bags: z.number() })
    .nullable(),
});
export type RoastRhythm = z.infer<typeof RoastRhythm>;

export const DaysOff = z.object({
  id: z.string(),
  from: Day,
  until: Day,
  reason: z.string().nullable(),
  /** Days with a roast that does not take place. */
  skipped: z.array(Day),
});
export type DaysOff = z.infer<typeof DaysOff>;

export const getRoastDays = endpoint({
  id: "getRoastDays",
  method: "GET",
  path: "/v1/roaster/:shop/roast-days",
  door: "manager",
  weType: true,
  what: "When the shop roasts, when orders close, when pickup starts, and its days off.",
  params: shop,
  answer: z.object({
    days: z.array(RoastRhythm),
    /** One extra roast, on a day of its own. */
    extras: z.array(
      z.object({ id: z.string(), on: Day, orderBy: Moment, pickupFrom: Moment, bags: z.number() }),
    ),
    daysOff: z.array(DaysOff),
    coffees: z.array(z.object({ id: z.string(), name: z.string() })),
    /** Weekdays with opening hours. Pickup can only start on one of them. */
    openOn: z.array(z.number()),
    /** What a visitor of the page reads at this moment. */
    seen: z.object({ on: Day, orderBy: Moment, pickupFrom: Moment }).nullable(),
    /** Green coffee in pounds: for one 12 oz bag, and in their largest batch. null: no roaster is typed in. */
    green: z.object({ forABagLb: z.number(), inABatchLb: z.number() }).nullable(),
  }),
});

export const saveRoastDay = endpoint({
  id: "saveRoastDay",
  method: "POST",
  path: "/v1/roaster/:shop/roast-days",
  door: "manager",
  weType: true,
  what: "“Every Tuesday”. A roast that already has orders keeps its times.",
  params: shop,
  body: z.object({
    id: z.uuid().nullish(),
    weekday: z.number().int().min(0).max(6),
    everyWeeks: z.number().int().min(1).max(2).default(1),
    closesDaysBefore: z.number().int().min(0).max(6),
    closesAt: Minutes,
    pickupDaysAfter: z.number().int().min(0).max(6),
    pickupAt: Minutes,
    boxesDaysAfter: z.number().int().min(0).max(6),
    boxesAt: Minutes.nullish(),
    maxBags: z.number().int().min(1).max(9999).nullish(),
    coffees: z.array(z.uuid()).max(300),
  }),
  answer: z.object({
    id: z.string(),
    /** Coffees that lost their last roast day and left the page. */
    offPage: z.array(z.string()),
    /** Before the shop opens: coffees that waited only for a roast day, and are on sale from now on. */
    onSale: z.array(z.string()),
  }),
});

export const stopRoastDay = endpoint({
  id: "stopRoastDay",
  method: "DELETE",
  path: "/v1/roaster/:shop/roast-days/:id",
  door: "manager",
  weType: true,
  what: "No more roasts on this weekday. Refused while one of them has orders: they are moved first.",
  params: byId,
  answer: z.object({ offPage: z.array(z.string()) }),
});

export const addExtraRoast = endpoint({
  id: "addExtraRoast",
  method: "POST",
  path: "/v1/roaster/:shop/extra-roasts",
  door: "manager",
  weType: true,
  what: "One roast on a day of its own.",
  params: shop,
  body: z.object({
    on: Day,
    closesDaysBefore: z.number().int().min(0).max(6),
    closesAt: Minutes,
    pickupDaysAfter: z.number().int().min(0).max(6),
    pickupAt: Minutes,
    maxBags: z.number().int().min(1).max(9999).nullish(),
    coffees: z.array(z.uuid()).min(1).max(300),
  }),
  answer: z.object({ id: z.string() }),
});

export const lookAtMove = endpoint({
  id: "lookAtMove",
  method: "GET",
  path: "/v1/roaster/:shop/roasts/:id/look",
  door: "manager",
  what: "What happens if this whole roast moves to another day.",
  params: byId,
  query: z.object({ on: Day.optional() }),
  answer: z.object({
    id: z.string(),
    from: Day,
    orders: z.number(),
    bags: z.number(),
    boxes: z.number(),
    /** So many of these orders get another day and hear of it. The others wait for a later roast anyway: one trip for bags from two roasts. */
    hear: z.number(),
    /** Moved once already: without a yes their money goes back. */
    movedBefore: z.number(),
    /** Days that make sense: their next roasts, and the days around. */
    days: z.array(Day),
    to: z
      .object({
        on: Day,
        pickupFrom: Moment,
        /** Boxes arrive so many days later than promised. */
        boxesLater: z.number(),
        /** A roast of theirs is on that day already, and the two become one. */
        joins: z.boolean(),
      })
      .nullable(),
  }),
});

export const lookAtDaysOff = endpoint({
  id: "lookAtDaysOff",
  method: "GET",
  path: "/v1/roaster/:shop/days-off/look",
  door: "manager",
  weType: true,
  what: "Which roasts and bags a break would touch.",
  params: shop,
  query: z.object({ from: Day, until: Day }),
  answer: z.object({
    roasts: z.array(z.object({ id: z.string(), on: Day, orders: z.number() })),
    /** Bags that wait and are kept longer. */
    waiting: z.number(),
    next: Day.nullable(),
  }),
});

export const addDaysOff = endpoint({
  id: "addDaysOff",
  method: "POST",
  path: "/v1/roaster/:shop/days-off",
  door: "manager",
  weType: true,
  what: "Closed on these days: no roast, no pickup. Refused while a roast in it has orders.",
  params: shop,
  body: z.object({ from: Day, until: Day, reason: text(60).nullish() }),
  answer: z.object({ id: z.string() }),
});

export const deleteDaysOff = endpoint({
  id: "deleteDaysOff",
  method: "DELETE",
  path: "/v1/roaster/:shop/days-off/:id",
  door: "manager",
  weType: true,
  what: "Open after all.",
  params: byId,
  answer: Done,
});

export const Place = z.object({
  pickup: z.boolean(),
  street: z.string().nullable(),
  town: z.string().nullable(),
  region: z.string(),
  postalCode: z.string().nullable(),
  hours: z.array(OpenWindow),
  note: z.string().nullable(),
  proof: z.enum(["name", "code"]),
  /** "I am here" rings in the shop. */
  ringsHere: z.boolean(),
  ships: z.boolean(),
  shipsTo: z.array(z.string()),
  freeFromCents: Cents.nullable(),
  /** A new address that waits for our look. */
  addressWaits: Waits.nullable(),
  /** So many regular orders go on in each way. If the shop gives one up, these people have to pick the other one. */
  regular: z.object({ pickup: z.number(), shipping: z.number() }),
});
export type Place = z.infer<typeof Place>;

export const getPlace = endpoint({
  id: "getPlace",
  method: "GET",
  path: "/v1/roaster/:shop/place",
  door: "manager",
  weType: true,
  what: "Where and when people pick up, and whether boxes go out.",
  params: shop,
  answer: Place,
});

export const savePlace = endpoint({
  id: "savePlace",
  method: "PATCH",
  path: "/v1/roaster/:shop/place",
  door: "manager",
  weType: true,
  what: "Hours count at once. A new address waits for us in the first week, and in a town that is new to us.",
  params: shop,
  body: z.object({
    pickup: z.boolean().optional(),
    street: text(120).min(3).optional(),
    town: text(60).min(2).optional(),
    postalCode: z
      .string()
      .regex(/^\d{5}(-\d{4})?$/)
      .optional(),
    hours: z.array(OpenWindow).max(21).optional(),
    note: text(300).nullable().optional(),
    proof: z.enum(["name", "code"]).optional(),
    ringsHere: z.boolean().optional(),
    ships: z.boolean().optional(),
    freeFromCents: Cents.min(100).max(1_000_000).nullable().optional(),
  }),
  answer: z.object({ waits: z.boolean() }),
});

export const setShopHabits = endpoint({
  id: "setShopHabits",
  method: "PATCH",
  path: "/v1/roaster/:shop/habits",
  door: "staff",
  what: "What a page asks once, and everybody on the shift may answer: when the mail comes, and whether our sticker has to name the shop.",
  params: shop,
  body: z.object({
    /** Minutes after midnight. null: nobody knows. */
    mailComesAt: z
      .number()
      .int()
      .min(6 * 60)
      .max(21 * 60)
      .nullable()
      .optional(),
    /** true: their bags have no label of their own, and the law wants the name and the address on them. */
    stickerWithAddress: z.boolean().optional(),
  }),
  answer: Done,
});

export const PageOfShop = z.object({
  name: z.string(),
  /** eightblocks.market/chicago/roasters/blue-door. null: nothing of it is public yet. */
  path: z.string().nullable(),
  story: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  instagram: z.string().nullable(),
  /** What a bag costs in the shop. Only a page without orders shows it. */
  prices: z.object({ fromCents: Cents, untilCents: Cents }).nullable(),
  hours: z.array(OpenWindow),
  photos: z.array(z.object({ id: z.string(), url: z.string(), alt: z.string() })),
  /** Changes that wait for our look. */
  waits: z.array(Waits),
  /** Still in the first week, when a new name, address or phone waits. */
  protected: z.boolean(),
  protectedUntil: Day.nullable(),
  confirmedOn: Day.nullable(),
  /** Last month, and how many asked to hear when it takes orders. */
  seen: z.object({
    month: Day,
    views: z.number(),
    website: z.number(),
    directions: z.number(),
    asked: z.number(),
  }),
});
export type PageOfShop = z.infer<typeof PageOfShop>;

export const getPageOfShop = endpoint({
  id: "getPageOfShop",
  method: "GET",
  path: "/v1/roaster/:shop/page",
  door: "staff",
  weType: true,
  what: "What stands on the public page, for the team.",
  params: shop,
  answer: PageOfShop,
});

export const savePageOfShop = endpoint({
  id: "savePageOfShop",
  method: "PATCH",
  path: "/v1/roaster/:shop/page",
  door: "manager",
  weType: true,
  what: "Words, phone, Instagram and pictures of the page.",
  params: shop,
  body: z.object({
    name: text(80).min(2).optional(),
    story: text(400).nullable().optional(),
    phone: text(30).nullable().optional(),
    website: text(200).nullable().optional(),
    instagram: text(60).nullable().optional(),
    prices: z
      .object({ fromCents: Cents.min(100).max(100_000), untilCents: Cents.min(100).max(100_000) })
      .refine((p) => p.fromCents <= p.untilCents, { error: "the lower one first" })
      .nullable()
      .optional(),
    photos: z
      .array(z.object({ id: z.uuid().nullish(), upload: z.uuid().nullish() }))
      .max(12)
      .optional(),
  }),
  answer: z.object({ waits: z.boolean() }),
});

export const getLinks = endpoint({
  id: "getLinks",
  method: "GET",
  path: "/v1/roaster/:shop/links",
  door: "manager",
  what: "The short address, what came through it, and the customers they had before.",
  params: shop,
  answer: z.object({
    /** "bluedoor". null: not chosen yet. */
    linkName: z.string().nullable(),
    suggestion: z.string().nullable(),
    scans: z.number(),
    orders: z.number(),
    followers: z.number(),
    ownCustomers: z.number(),
  }),
});

export const chooseLinkName = endpoint({
  id: "chooseLinkName",
  method: "POST",
  path: "/v1/roaster/:shop/links/name",
  door: "manager",
  what: "Once and for good, because it is printed.",
  params: shop,
  body: z.object({
    name: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]{3,30}$/),
  }),
  answer: z.object({ linkName: z.string() }),
});

export const addOwnCustomers = endpoint({
  id: "addOwnCustomers",
  method: "POST",
  path: "/v1/roaster/:shop/own-customers",
  door: "manager",
  what: "Emails of customers they already have. They count as theirs here, and we never write to them.",
  params: shop,
  body: z.object({ text: z.string().min(3).max(2_000_000) }),
  answer: z.object({ added: z.number(), known: z.number(), unreadable: z.number() }),
});

export const getMachine = endpoint({
  id: "getMachine",
  method: "GET",
  path: "/v1/roaster/:shop/machine",
  door: "manager",
  what: "The roaster, and what each coffee loses in it.",
  params: shop,
  answer: z.object({
    name: z.string().nullable(),
    largestLb: z.number().nullable(),
    smallestLb: z.number().nullable(),
    anHour: z.number().nullable(),
    aDay: z.number().nullable(),
    losses: z.array(
      z.object({
        coffee: z.string(),
        lossBps: z.number(),
        from: z.enum(["usual", "typed", "weighed"]),
        batches: z.number(),
      }),
    ),
  }),
});

export const saveMachine = endpoint({
  id: "saveMachine",
  method: "PUT",
  path: "/v1/roaster/:shop/machine",
  door: "manager",
  what: "Four numbers, once. The roast plan works out the batches.",
  params: shop,
  body: z
    .object({
      name: text(60).nullish(),
      largestLb: z.number().min(0.2).max(1000),
      smallestLb: z.number().min(0.1).max(1000),
      anHour: z.number().min(0.5).max(20),
      aDay: z.number().int().min(1).max(200),
    })
    .refine((m) => m.smallestLb <= m.largestLb, { path: ["smallestLb"] }),
  answer: Done,
});
