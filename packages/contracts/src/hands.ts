import { z } from "zod";
import { Cents, Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import { Ago, BatchBecause } from "./work";

// What several people of a shop do at the same time, each with a device of their own: ticks at the packing table, the order of the roast, what is
// weighed and in the roaster. And what whoever works there can say about green coffee without seeing a price.

const shop = z.object({ shop: z.string().max(80) });
const byId = shop.extend({ id: z.uuid() });
const Pounds = z.number().positive().max(5_000);

export const tickPacked = endpoint({
  id: "tickPacked",
  method: "PUT",
  path: "/v1/roaster/:shop/packed",
  door: "staff",
  evenOld: true,
  what: "These bags are packed, or not after all. Every device of the shop shows the same ticks.",
  params: shop,
  body: z.object({
    bags: z
      .array(z.object({ item: z.uuid(), bag: z.number().int().min(1).max(500) }))
      .min(1)
      .max(500),
    packed: z.boolean(),
    ago: Ago,
  }),
  answer: Done,
});

export const sortRoast = endpoint({
  id: "sortRoast",
  method: "PUT",
  path: "/v1/roaster/:shop/roast-order",
  door: "staff",
  what: "In which order the shop roasts its coffees. It stays for the next roast.",
  params: shop,
  body: z.object({ products: z.array(z.uuid()).max(300) }),
  answer: Done,
});

export const putBatchIn = endpoint({
  id: "putBatchIn",
  method: "PUT",
  path: "/v1/roaster/:shop/roasts/:id/batches",
  door: "staff",
  evenOld: true,
  what: "The green coffee of a batch is weighed. Without a weight it is only ticked off.",
  params: byId,
  body: z.object({
    product: z.uuid(),
    number: z.number().int().min(1).max(500),
    greenLb: Pounds.nullable(),
    ago: Ago,
  }),
  answer: Done,
});

export const takeBatchOut = endpoint({
  id: "takeBatchOut",
  method: "DELETE",
  path: "/v1/roaster/:shop/roasts/:id/batches/:product/:batch",
  door: "staff",
  evenOld: true,
  what: "The first weight or the tick was a mistake.",
  params: byId.extend({ product: z.uuid(), batch: z.coerce.number().int().min(1).max(500) }),
  answer: Done,
});

export const notePrinted = endpoint({
  id: "notePrinted",
  method: "PUT",
  path: "/v1/roaster/:shop/printer",
  door: "staff",
  evenOld: true,
  what: "What the label printer has printed last, so that the next person puts the right paper in.",
  params: shop,
  body: z.object({ what: z.enum(["stickers", "labels"]) }),
  answer: Done,
});

export const shelfIsRight = endpoint({
  id: "shelfIsRight",
  method: "PUT",
  path: "/v1/roaster/:shop/shelf-count",
  door: "staff",
  evenOld: true,
  what: "Somebody has counted the shelf before closing, and it is right now.",
  params: shop,
  answer: Done,
});

// ---- The roast log ----

export const BatchPage = z.object({
  id: z.string(),
  coffeeId: z.string(),
  coffee: z.string(),
  number: z.number(),
  on: Day,
  /** Minutes after midnight. */
  at: z.number(),
  greenLb: z.number(),
  roastedLb: z.number(),
  lossBps: z.number(),
  range: z.object({ usualBps: z.number(), lowBps: z.number(), highBps: z.number() }).nullable(),
  tooMuch: z.boolean(),
  note: z.string().nullable(),
  because: BatchBecause.nullable(),
  /** Who weighed it: a first name, or the place of a tablet. */
  by: z.string().nullable(),
  /** What stood there before somebody corrected it. */
  was: z.object({ greenLb: z.number(), roastedLb: z.number() }).nullable(),
  /** Until the evening everybody on the shift can weigh it again. After that only whoever leads the shop. */
  mayWeighAgain: z.boolean(),
  /** Customers here with a bag of that day. */
  people: z.array(z.string()),
});
export type BatchPage = z.infer<typeof BatchPage>;

export const getBatch = endpoint({
  id: "getBatch",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/batches/:id",
  door: "member",
  what: "One batch of the roast log, and who has got it.",
  params: byId,
  answer: BatchPage,
});

export const changeBatch = endpoint({
  id: "changeBatch",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/batches/:id",
  door: "staff",
  evenOld: true,
  what: "Weighed again, or why it lost so much. What stood there before stays readable.",
  params: byId,
  body: z.object({
    greenLb: Pounds.optional(),
    roastedLb: Pounds.optional(),
    because: BatchBecause.nullable().optional(),
    note: z.string().trim().max(500).optional(),
  }),
  answer: z.object({ lossBps: z.number(), tooMuch: z.boolean() }),
});

// ---- Sold out for one roast ----

export const soldOutOnce = endpoint({
  id: "soldOutOnce",
  method: "PUT",
  path: "/v1/roaster/:shop/coffees/:id/without",
  door: "staff",
  what: "Nobody can order it for its next roast any more. For the one after that it is there again by itself.",
  params: byId,
  answer: z.object({ without: Day, backFor: Day.nullable() }),
});

export const backForRoast = endpoint({
  id: "backForRoast",
  method: "DELETE",
  path: "/v1/roaster/:shop/coffees/:id/without",
  door: "staff",
  what: "There is some for that roast after all.",
  params: byId,
  answer: Done,
});

// ---- Green coffee, without a price ----

export const GreenHere = z.object({
  today: Day,
  /** On its way, what comes first stands first. */
  waits: z.array(
    z.object({
      id: z.string(),
      lot: z.string(),
      name: z.string(),
      pounds: z.number(),
      bagLb: z.number(),
      orderedOn: Day.nullable(),
      expectedOn: Day.nullable(),
      from: z.string().nullable(),
    }),
  ),
  /** What the shop knows, for something that nobody has ordered here. */
  lots: z.array(z.object({ id: z.string(), name: z.string(), bagLb: z.number() })),
  /** Somebody has said so today already. The same delivery is easily typed twice. */
  arrivedToday: z.array(
    z.object({ lot: z.string(), name: z.string(), pounds: z.number(), by: z.string().nullable() }),
  ),
});
export type GreenHere = z.infer<typeof GreenHere>;

export const getGreenHere = endpoint({
  id: "getGreenHere",
  method: "GET",
  path: "/v1/roaster/:shop/green/here",
  door: "staff",
  what: "Which green coffee is on its way, for whoever unloads it. No price.",
  params: shop,
  answer: GreenHere,
});

export const greenIsHere = endpoint({
  id: "greenIsHere",
  method: "POST",
  path: "/v1/roaster/:shop/green/here",
  door: "staff",
  evenOld: true,
  what: "It is here. Whoever leads the shop hears that the price is still missing.",
  params: shop,
  body: z.object({
    purchase: z.uuid().nullable(),
    lot: z.uuid().nullable(),
    name: z.string().trim().max(120).nullable(),
    pounds: z.number().positive().max(100_000),
    ago: Ago,
  }),
  answer: Done,
});

export const correctArrived = endpoint({
  id: "correctArrived",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/green/arrived/:id",
  door: "manager",
  what: "A delivery was typed wrong: its weight, or what it cost.",
  params: byId,
  body: z.object({
    pounds: z.number().positive().max(100_000),
    centsPerLb: z.number().int().min(1).max(100_000),
    deliveryCents: z.number().int().min(0).max(100_000_000),
  }),
  answer: z.object({ centsPerLb: Cents }),
});

// ---- Small things that everybody on the shift needs ----

export const getShopCode = endpoint({
  id: "getShopCode",
  method: "GET",
  path: "/v1/roaster/:shop/code",
  door: "member",
  what: "The code that brings a customer of the shop to its page, without a fee for them. Everybody may show it.",
  params: shop,
  answer: z.object({
    /** null: the owner has not chosen the short address yet. It is printed, so it is chosen once. */
    url: z.string().nullable(),
    /** How often it was opened in the last thirty days. null: only whoever leads the shop sees it. */
    scans: z.number().nullable(),
  }),
});

/** A page of this shop on our website, like "/payouts". */
const ShopPage = z
  .string()
  .max(300)
  .regex(/^\/(?!\/)[\w\-/?=&.%]*$/);

export const makeWebLink = endpoint({
  id: "makeWebLink",
  method: "POST",
  path: "/v1/roaster/:shop/web-link",
  door: "member",
  evenOld: true,
  what: "Opens a page of the website inside the app, signed in. The link works once and for one minute.",
  params: shop,
  body: z.object({
    /** A page of this shop, like "/payouts". */
    to: ShopPage,
    /** Not of this shop: "/account" and what lies below it, or "/help". */
    ours: z.boolean().optional(),
  }),
  answer: z.object({ url: z.string(), until: Moment }),
});

export const sendToMe = endpoint({
  id: "sendToMe",
  method: "POST",
  path: "/v1/roaster/:shop/send-to-me",
  door: "member",
  what: "On a device of the shop no sign-in of another company opens, and no file with amounts stays. The page goes to the phone and the inbox of whoever has pressed “It is me”.",
  params: shop,
  body: z.object({ to: ShopPage, what: z.enum(["page", "file"]) }),
  answer: Done,
});

// ---- Taps that have waited for a signal ----

const Tap = z.object({
  /** Made by the device. The same one twice counts once. */
  id: z.uuid(),
  ago: z
    .number()
    .min(0)
    .max(7 * 86_400),
  /** A phone sends by itself what waits on it, maybe hours after it was written down. Then this hour counts, and not `ago`. */
  at: Moment.optional(),
});
const AnyId = z.uuid();
const Number_ = z.string().max(20);
/** Everything that has already happened in the shop when the device had no signal. What promises something to a customer is not in it. */
export const WaitingTap = z.discriminatedUnion("what", [
  Tap.extend({
    what: z.literal("hand_over"),
    numbers: z.array(Number_).min(1).max(20),
    proof: z.enum(["name", "code", "qr", "count"]),
    /** Nobody could check it without a signal. If it was wrong, the shop hears it. */
    code: z.string().trim().max(8).nullable(),
    idSeen: z.boolean(),
  }),
  Tap.extend({ what: z.literal("undo_hand_over"), number: Number_ }),
  Tap.extend({ what: z.literal("ready"), numbers: z.array(Number_).min(1).max(200) }),
  Tap.extend({ what: z.literal("undo_ready"), numbers: z.array(Number_).min(1).max(200) }),
  Tap.extend({
    what: z.literal("roasted"),
    roast: AnyId,
    products: z.array(AnyId).max(100).nullable(),
    on: Day,
  }),
  Tap.extend({ what: z.literal("undo_roasted"), roast: AnyId }),
  Tap.extend({
    what: z.literal("pack"),
    bags: z
      .array(z.object({ item: AnyId, bag: z.number().int().min(1).max(500) }))
      .min(1)
      .max(500),
    packed: z.boolean(),
  }),
  Tap.extend({
    what: z.literal("batch_in"),
    roast: AnyId,
    product: AnyId,
    number: z.number().int().min(1).max(500),
    greenLb: Pounds.nullable(),
  }),
  Tap.extend({
    what: z.literal("batch_out"),
    roast: AnyId,
    product: AnyId,
    number: z.number().int().min(1).max(500),
  }),
  Tap.extend({
    what: z.literal("weigh"),
    roast: AnyId.nullable(),
    product: AnyId,
    number: z.number().int().min(1).max(500),
    greenLb: Pounds,
    roastedLb: Pounds,
    because: BatchBecause.nullable(),
    note: z.string().trim().max(500).nullable(),
  }),
  Tap.extend({
    what: z.literal("another_bag"),
    number: Number_,
    item: AnyId.nullable(),
    because: z.enum(["torn", "wrong_grind", "wrong_coffee", "wants_another"]),
    fromReady: z.boolean(),
  }),
  Tap.extend({
    what: z.literal("still_here"),
    number: Number_,
    because: z.enum(["forgot", "somebody_else"]),
  }),
  Tap.extend({
    what: z.literal("ready_bags"),
    size: AnyId,
    /** What the page had shown, and what stands there now. What was sold in between stays sold. */
    saw: z.number().int().min(0).max(5_000),
    bags: z.number().int().min(0).max(5_000),
    roastedOn: Day,
  }),
  /** The count before closing: every bag of the list stands on the shelf. */
  Tap.extend({ what: z.literal("shelf_right") }),
  Tap.extend({
    what: z.literal("count_green"),
    counts: z
      .array(z.object({ lot: AnyId, pounds: z.number().min(0).max(100_000) }))
      .min(1)
      .max(200),
  }),
  Tap.extend({
    what: z.literal("green_here"),
    purchase: AnyId.nullable(),
    lot: AnyId.nullable(),
    name: z.string().trim().max(120).nullable(),
    pounds: z.number().positive().max(100_000),
  }),
  Tap.extend({
    what: z.literal("went_out"),
    numbers: z.array(Number_).min(1).max(50),
    /** Of the box, if it goes by mail and somebody has read it from the label. */
    tracking: z.string().trim().max(60).nullable().optional(),
  }),
  Tap.extend({
    what: z.literal("sold_out"),
    coffee: AnyId,
    /** Only for this roast. null: until somebody turns it on again. */
    on: Day.nullable(),
  }),
]);
export type WaitingTap = z.infer<typeof WaitingTap>;

export const sendTaps = endpoint({
  id: "sendTaps",
  method: "POST",
  path: "/v1/roaster/:shop/taps",
  door: "staff",
  evenOld: true,
  what: "Taps that have waited on a device without a signal, the oldest first. Each counts once, with the time at which it was made.",
  params: shop,
  body: z.object({ taps: z.array(WaitingTap).min(1).max(100) }),
  answer: z.object({
    taps: z.array(
      z.object({
        id: z.string(),
        /**
         * done: it counts. known: it had arrived before. late: too old for its hour, so the page asks once. no: it does not fit any more, for
         * example because somebody else was faster. again: something was in the way, so the device keeps it and sends it once more.
         */
        state: z.enum(["done", "known", "late", "no", "again"]),
        /** Why not. Or "twice" for one that counts: somebody else had handed over the same bag, while this tap waited for a signal. */
        code: z.string().nullable(),
      }),
    ),
  }),
});
