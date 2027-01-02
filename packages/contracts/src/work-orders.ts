import type { LabelNow as LabelInCore } from "@eightblocks/core/live";
import { z } from "zod";
import { Cents, Day, DayRange, Done, EveryWeeks, HowToGet, Moment, NewBagState, Photo } from "./common";
import { endpoint } from "./endpoint";
import { byOrder, shop } from "./fields";
import { OrderNow } from "./order-now";
import { LeftOut, ProblemKind, TalkLine } from "./orders";
import { ReportAtShop } from "./problem-now";
import { Ago, BusinessBags, LineItem, ShopReason, WhyItStays, WorkLine } from "./work";

// The orders of a roastery: its list, one of them, the counter, and the boxes (Web 7.6 to 7.12).

const Numbers = z.array(z.string().max(20)).min(1).max(200);
const HowHandedOver = z.object({
  /** "count": nobody saw it, but the count before closing says that the bag is gone. */
  proof: z.enum(["name", "code", "qr", "count"]),
  code: z.string().trim().max(8).nullish(),
  /** The shop asks for the code, and they showed a photo ID with the name instead. */
  idSeen: z.boolean().default(false),
  ago: Ago,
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
  /** The mail brought it back, and the bags in it are damaged (Web 7.20). */
  "box_damaged",
]);
export const ShopOrder = z.object({
  number: z.string(),
  state: OrderNow,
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
      tracking: z.string().nullable(),
      /** false: USPS is still making its label. */
      hasLabel: z.boolean(),
      news: z.string().nullable(),
      expectedOn: Day.nullable(),
      grams: z.number(),
    })
    .nullable(),
  /** What we wrote to the customer came back: say it at the counter. */
  emailFails: z.boolean(),
  /** We asked the customer something, and they have not answered yet. */
  asks: z
    .object({
      kind: z.enum(["moved", "cannot_make", "returned", "shop_closed", "not_ready", "late"]),
      answerBy: Moment,
      /** What happens if they say nothing. The second time it is the money. */
      withoutAnswer: z.string(),
    })
    .nullable(),
  /** The next roast with this coffee, for "Move it to the next roast". */
  next: z.object({ on: Day, pickupFrom: Moment }).nullable(),
  totalCents: Cents,
  problems: z.array(z.object({ id: z.string(), kind: ProblemKind, state: ReportAtShop })),
  talk: z.array(TalkLine),
  isTest: z.boolean(),
  /** They get it every so many weeks. */
  regular: EveryWeeks.nullable(),
  /** Whose gift it is, for whom, and what stands on the card in the box (12.9). */
  gift: z.object({ from: z.string(), to: z.string(), note: z.string().nullable() }).nullable(),
  /** It is a new bag for this order. */
  replaces: z.string().nullable(),
  newBags: z.array(z.string()),
  /** How the last of them stands. */
  newBagState: NewBagState.nullable(),
  /**
   * The stop that keeps a bag of it here, and what its customer wants for that bag. `told`: false until we have written to them. settled: they had
   * something for it before.
   */
  stop: z
    .object({
      id: z.string(),
      told: z.boolean(),
      choice: z.enum(["new_bag", "refund", "settled", "other_roast"]).nullable(),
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
  params: byOrder,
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
  params: byOrder,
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
  params: byOrder,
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
  params: byOrder,
  answer: Done,
});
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
export const undoHandOver = endpoint({
  id: "undoHandOver",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/undo",
  door: "staff",
  evenOld: true,
  what: "Wrong person, within ten minutes.",
  params: byOrder,
  answer: Done,
});
export const cannotMake = endpoint({
  id: "cannotMake",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/cannot-make",
  door: "staff",
  what: "We ask the customer what they want instead.",
  params: byOrder,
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
  params: byOrder,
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
  params: byOrder,
  body: z.object({ sellAgain: z.boolean() }),
  answer: z.object({ bags: z.number() }),
});
export const boxDamaged = endpoint({
  id: "boxDamaged",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/box-damaged",
  door: "staff",
  what: "The box came back, and the bags in it are damaged. We pay for new ones, or give the money back if nobody knows the right address.",
  params: byOrder,
  answer: z.object({ solvedWith: z.enum(["new_bag", "refund"]) }),
});
export const fromShelf = endpoint({
  id: "fromShelf",
  method: "POST",
  path: "/v1/roaster/:shop/orders/:number/from-shelf",
  door: "staff",
  what: "A good bag of it stands on the shelf, so the new one goes out today.",
  params: byOrder,
  answer: Done,
});
const label = { url: z.string().nullable(), at: Moment };
/** What whoever packs has to know about a box. Each situation and its facts are explained in `packages/core/src/orders/label-now.ts`. */
export const LabelNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("to_print") }),
  z.object({ is: z.literal("late"), leavesOn: Day }),
  z.object({ is: z.literal("after_all") }),
  z.object({ is: z.literal("new_address") }),
  z.object({ is: z.literal("is_made") }),
  z.object({ is: z.literal("printed"), ...label }),
  z.object({ is: z.literal("not_scanned"), ...label }),
  z.object({ is: z.literal("must_stay"), why: WhyItStays, url: z.string().nullable() }),
]) satisfies z.ZodType<LabelInCore<string>>;
export type LabelNow = z.infer<typeof LabelNow>;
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
  state: LabelNow,
  roastedOn: Day.nullable(),
  cameBack: z.boolean(),
  /** A card goes in the box, and nothing with a price. */
  isGift: z.boolean(),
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
  params: byOrder,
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
