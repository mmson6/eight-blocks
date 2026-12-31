import { z } from "zod";
import { AddressInput, BagWish, DeclineReason } from "./buying";
import {
  BoxInList,
  BoxStatus,
  Cents,
  CityPromises,
  CoffeeLook,
  Day,
  DayRange,
  Done,
  Grind,
  HowToGet,
  Moment,
  NewBagState,
  Photo,
  RegularBehind,
  ShopBrief,
} from "./common";
import { endpoint } from "./endpoint";

// An order after it is paid (Web group 3). A page shows what stands here and never works out by itself what is possible:
// `allowed` holds the steps this person may take right now.

export const OrderStatus = z.enum([
  "draft",
  "placed",
  "scheduled",
  "roasted",
  "ready",
  "shipped",
  "fulfilled",
  "expired",
  "cancelled",
  "refunded",
]);
export type OrderStatus = z.infer<typeof OrderStatus>;

export const CustomerStep = z.enum([
  "change",
  "cancel",
  "extend_hold",
  "ship_instead",
  "send_again",
  "pickup_instead",
  "say_got_it",
  "undo_got_it",
]);

export const ProblemKind = z.enum([
  "late",
  "not_here",
  "damaged_box",
  "came_back_address",
  "came_back_carrier",
  "shop_closed",
  "not_ready",
  "not_found",
  "given_to_someone_else",
  "wrong_coffee",
  "wrong_grind",
  "missing_bag",
  "too_little",
  "torn_bag",
  "old_date",
  "burnt_or_stale",
  "bad_smell_or_mold",
  "foreign_object",
  "not_my_taste",
  "felt_ill",
  "charged_twice",
  "refund_missing",
  "discount_missing",
]);
export type ProblemKind = z.infer<typeof ProblemKind>;
/** Why a report stopped a whole roast by itself. */
export const StopReason = z.enum(["something_in_it", "felt_ill", "mold"]);

export const ReportStatus = z.enum([
  "tip_given",
  "waits_for_photo",
  "waits_for_customer",
  "waits_for_shop",
  "calling",
  "open",
  "approved",
  "declined",
  "second_look",
  "closed",
]);

export const Address = z.object({
  recipient: z.string(),
  street: z.string(),
  unit: z.string().nullable(),
  city: z.string(),
  region: z.string(),
  postalCode: z.string(),
});
export type Address = z.infer<typeof Address>;

export const OrderItem = z.object({
  id: z.string(),
  name: z.string(),
  /** Its page, while the shop sells it. */
  slug: z.string().nullable(),
  size: z.string(),
  grams: z.number(),
  grind: z.string(),
  /** What can still be chosen before the order-by time. */
  grinds: z.array(z.string()),
  quantity: z.number(),
  cents: Cents,
  photo: Photo.nullable(),
  look: CoffeeLook,
  roastedOn: Day.nullable(),
  /** When it tastes best, counted from its roast. */
  best: DayRange.nullable(),
  /** Its roast was stopped. A bag that is still in the shop stays there. If `stops` says nothing about it, nobody has told them yet. */
  stopped: z.boolean(),
  /** It was stopped before the rest of the order left the shop, by hand or in a box. So it stayed there. */
  stayed: z.boolean(),
  /** A ready bag that stands apart already, with their name on it, while the rest is still roasted. Its grind stays, and the name of the order. */
  isSetAside: z.boolean(),
});
export type OrderItem = z.infer<typeof OrderItem>;

/** Bought, and not in the order anymore: nobody could make these bags, or find them, and the money for them went back. */
export const LeftOut = z.object({
  id: z.string(),
  name: z.string(),
  size: z.string(),
  quantity: z.number(),
  cents: Cents,
});
export type LeftOut = z.infer<typeof LeftOut>;

export const Money = z.object({
  coffeeCents: Cents,
  discountCents: Cents,
  /** Paid with so many points, and what they were worth. */
  points: z.number(),
  pointsCents: Cents,
  shippingCents: Cents,
  taxCents: Cents,
  totalCents: Cents,
});

export const Refund = z.object({
  amountCents: Cents,
  /** waiting: we are sending it. failed: the card is closed, and we pay another way. */
  status: z.enum(["waiting", "sent", "arrived", "failed"]),
  reason: z.string(),
  at: Moment,
  /** On the statement by this day. */
  statementBy: Day,
  /** It came back, and one of us has paid it like this: "Check 1042, mailed today". */
  otherWay: z.object({ at: Moment, how: z.string() }).nullable(),
});
export type Refund = z.infer<typeof Refund>;

export const Choice = z.object({
  kind: z.enum(["moved", "cannot_make", "returned", "shop_closed", "not_ready", "late"]),
  options: z.array(z.enum(["new_day", "next_roast", "swap", "pick_up", "ship", "wait", "new_bag", "refund"])),
  /** What happens when nobody answers in time. */
  withoutAnswer: z.string(),
  answerBy: Moment,
  /** Why, in the words of the shop. */
  shopSays: z.string().nullable(),
  /** The coffees that it is about, by name. */
  coffees: z.array(z.string()),
  /** The rest of the order comes as planned. */
  isPart: z.boolean(),
  /** cannot_make: it was made, or stood on the shelf, and is not there anymore. Otherwise it is not in its roast. */
  isGone: z.boolean(),
  /** For the options: the new day, the next roast, the other coffee. */
  roastOn: Day.nullable(),
  pickupFrom: Moment.nullable(),
  wasOn: Day.nullable(),
  arrives: DayRange.nullable(),
  swap: z.object({ name: z.string(), differenceCents: Cents }).nullable(),
  /** A box that came back: whose mistake it was, and what the mail wrote. */
  fault: z.enum(["address", "carrier"]).nullable(),
  note: z.string().nullable(),
  /** What comes back with "refund". */
  refundCents: Cents,
  /** The last day at the shop with "pick_up". */
  holdUntil: Day.nullable(),
});
export type Choice = z.infer<typeof Choice>;

export const Order = z.object({
  number: z.string(),
  status: OrderStatus,
  get: HowToGet,
  shop: ShopBrief.extend({
    phone: z.string().nullable(),
    at: z.object({ lat: z.number(), lng: z.number() }).nullable(),
    pickupNote: z.string().nullable(),
  }),
  promises: CityPromises,
  today: Day,
  /** The clock of the server. "Come by until 3:00 pm today" depends on it. */
  now: Moment,
  allowed: z.array(CustomerStep),
  placedAt: Moment,
  roastOn: Day.nullable(),
  roastedOn: Day.nullable(),
  roastedAt: Moment.nullable(),
  /** What we promised at the checkout. null: it comes in a box. */
  pickupFrom: Moment.nullable(),
  readyAt: Moment.nullable(),
  holdUntil: Day.nullable(),
  /** After the hold the bag waits one more week. */
  keptUntil: Day.nullable(),
  arrives: DayRange.nullable(),
  shippedAt: Moment.nullable(),
  /** Picked up, or delivered. */
  gotItAt: Moment.nullable(),
  /**
   * It is over, and they never had its bag: another one comes instead. Without `gotItAt` it never left the shop. Otherwise somebody else picked it up,
   * or no box was at their door.
   */
  isReplaced: z.boolean(),
  /** The other one does not come either: they have the money for it. */
  moneyInstead: z.boolean(),
  changeUntil: Moment.nullable(),
  /** on_time, or the shop has not pressed its button in time. */
  late: z.enum(["on_time", "ask_shop", "late", "customer_chooses"]),
  /** From this moment on they may take the money, if it is still not ready. */
  chooseFrom: Moment.nullable(),
  pickup: z.object({ name: z.string(), code: z.string() }).nullable(),
  /** It can be a card in the wallet of a phone (App 5.10). null: there is nothing to pick up anymore. */
  wallet: z.object({ apple: z.boolean(), google: z.boolean() }).nullable(),
  /** The shop needed longer and has said a new hour. It stands in `pickupFrom`, and here is what had been promised (App C.9). */
  newTime: z.object({ was: Moment.nullable() }).nullable(),
  /** Somebody else picks it up with a link (App C.8). */
  friend: z.object({ since: Moment, email: z.string().nullable() }).nullable(),
  /** Their name is in letters that nobody at the counter may be able to call out (App C.13). `says`: what the sticker says instead. */
  counterName: z.object({ says: z.string().nullable() }).nullable(),
  shipTo: Address.nullable(),
  /** What is in it now. */
  items: z.array(OrderItem),
  without: z.array(LeftOut),
  money: Money,
  payment: z.object({
    checkoutId: z.string(),
    number: z.string(),
    totalCents: Cents,
    card: z.string().nullable(),
    /** Other shops in the same payment. */
    withShops: z.array(z.string()),
    /** One shop for each other order of this payment that somebody still waits for. */
    stillCome: z.array(z.string()),
  }),
  box: z
    .object({
      tracking: z.string().nullable(),
      status: BoxStatus,
      /** What the mail said last, and when. */
      news: z.string().nullable(),
      newsAt: Moment.nullable(),
      expectedOn: Day.nullable(),
      /** The shop gave it to the mail on a later day than planned. */
      leftLate: z.boolean(),
    })
    .nullable(),
  choice: Choice.nullable(),
  refunds: z.array(Refund),
  problems: z.array(
    z.object({
      id: z.string(),
      kind: ProblemKind,
      status: ReportStatus,
      at: Moment,
      itemName: z.string().nullable(),
    }),
  ),
  /** New bags for this order, and the order that this new bag belongs to. */
  newBags: z.array(
    z.object({
      number: z.string(),
      roastOn: Day.nullable(),
      state: NewBagState,
      /** So many bags are in it. */
      bags: z.number(),
    }),
  ),
  replaces: z.string().nullable(),
  regular: RegularBehind.nullable(),
  /** Coffee for somebody else (12.9). The address holds no street when the friend has typed it. */
  gift: z
    .object({
      to: z.string(),
      note: z.string().nullable(),
      /** Nobody has said yet where it goes. */
      waits: z.boolean(),
      answeredBy: z.enum(["friend", "giver"]).nullable(),
      asked: z
        .object({
          email: z.string(),
          /** Until then an answer still makes this roast. */
          answerBy: Moment,
          /** After that the money goes back. */
          giveUpAt: Moment,
          /** The letter came back. */
          bounced: z.boolean(),
        })
        .nullable(),
    })
    .nullable(),
  /** What it would cost to have it mailed after all. */
  shipInstead: z
    .object({
      cents: Cents,
      /** null: the box is still on its way back, and leaves again the day it is there. */
      leavesOn: Day.nullable(),
      arrives: DayRange.nullable(),
    })
    .nullable(),
  /** Chosen for a box that is on its way back. It happens the day it is at the shop. */
  planned: z.enum(["pick_up", "ship"]).nullable(),
  stops: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(["quality", "safety"]),
      coffee: z.string(),
      roastedOn: Day,
      /** "settled": they had their money, or a new bag, before it was stopped. */
      choice: z.enum(["new_bag", "refund", "settled"]).nullable(),
      /** So many bags of that roast are in this order. */
      bags: z.number(),
      /** The rest of the order has left the shop, and this bag stayed there, because its roast was stopped before. */
      stayed: z.boolean(),
      chooseBy: Day.nullable(),
      /** Nothing was wrong with it after all. What they were promised stays. */
      fineAgain: z.boolean(),
    }),
  ),
  talkId: z.string().nullable(),
  /** The same coffees again, as far as they can be bought now. */
  again: z.array(BagWish),
  /** A coffee they have not answered "would you buy it again?" for. */
  askAbout: z.string().nullable(),
  isGuest: z.boolean(),
  isTest: z.boolean(),
});
export type Order = z.infer<typeof Order>;

const byNumber = z.object({ number: z.string().max(20) });

export const getOrder = endpoint({
  id: "getOrder",
  method: "GET",
  path: "/v1/shop/orders/:number",
  door: "customer",
  what: "One order with everything its page needs, and with what is possible right now.",
  params: byNumber,
  answer: Order,
});

export const OrderBrief = z.object({
  number: z.string(),
  status: OrderStatus,
  get: HowToGet,
  shop: z.object({ slug: z.string(), name: z.string(), market: z.string(), timeZone: z.string() }),
  today: Day,
  placedAt: Moment,
  gotItAt: Moment.nullable(),
  /** It is over, and they never had its bag: another one comes instead, or their money went back for that one, too. */
  isReplaced: z.boolean(),
  moneyInstead: z.boolean(),
  roastOn: Day.nullable(),
  /** What we promised at the checkout. */
  pickupFrom: Moment.nullable(),
  /** It is ready, and waits so long. */
  holdUntil: Day.nullable(),
  arrives: DayRange.nullable(),
  /** Where its box is, and the day that USPS names for it. */
  box: BoxInList.nullable(),
  /** Its roast was stopped for safety, and they have a bag of it, or it is on its way to them. */
  doNotDrink: z.boolean(),
  /** "Colombia Pink Bourbon, 2 bags" */
  coffees: z.array(z.object({ name: z.string(), quantity: z.number() })),
  photo: Photo.nullable(),
  look: CoffeeLook,
  totalCents: Cents,
  /** A question waits for an answer, or a roast was stopped, and they have not chosen yet: a new bag, or the money. */
  asks: z.boolean(),
  /** The shop has not pressed its button in time, and we have asked it (`late` of the order). */
  isLate: z.boolean(),
  /** The same coffees again, as far as they can be bought now. */
  again: z.array(BagWish),
  isNewBag: z.boolean(),
  isTest: z.boolean(),
  /** The name of whoever drinks it. */
  giftFor: z.string().nullable(),
  /** They have not said where it goes. */
  giftWaits: z.boolean(),
});
export type OrderBrief = z.infer<typeof OrderBrief>;

export const listOrders = endpoint({
  id: "listOrders",
  method: "GET",
  path: "/v1/shop/orders",
  door: "signed_in",
  what: "My orders: what is on its way first, then the earlier ones, the newest first.",
  query: z.object({ before: z.string().max(40).optional() }),
  answer: z.object({ now: z.array(OrderBrief), earlier: z.array(OrderBrief), next: z.string().nullable() }),
});

export const changeOrder = endpoint({
  id: "changeOrder",
  method: "PATCH",
  path: "/v1/shop/orders/:number",
  door: "customer",
  orders: true,
  what: "Grind, name, address, or pickup instead of a box. Until the order-by time.",
  params: byNumber,
  body: z.object({
    grinds: z.record(z.string(), Grind).optional(),
    name: z.string().trim().min(1).max(100).optional(),
    get: z.literal("pickup").optional(),
    address: AddressInput.extend({ overruled: z.boolean().default(false) }).optional(),
  }),
  answer: Done,
});

export const cancelOrder = endpoint({
  id: "cancelOrder",
  method: "POST",
  path: "/v1/shop/orders/:number/cancel",
  door: "customer",
  what: "Until the order-by time. All the money goes back in the same minute.",
  once: true,
  params: byNumber,
  answer: z.object({ refundCents: Cents }),
});

export const answerChoice = endpoint({
  id: "answerChoice",
  method: "POST",
  path: "/v1/shop/orders/:number/choice",
  door: "customer",
  what: "Something changed after paying, and the customer decides how it goes on.",
  once: true,
  params: byNumber,
  body: z.object({
    option: z.enum(["new_day", "next_roast", "swap", "pick_up", "ship", "wait", "new_bag", "refund"]),
    address: AddressInput.extend({ overruled: z.boolean().default(false) }).optional(),
  }),
  answer: Done,
});

export const addressWasRight = endpoint({
  id: "addressWasRight",
  method: "POST",
  path: "/v1/shop/orders/:number/address-was-right",
  door: "customer",
  what: "A box came back, and the customer says the address was right. If the mail knows the address, it was their mistake.",
  params: byNumber,
  answer: z.object({ right: z.boolean() }),
});

export const payPostage = endpoint({
  id: "payPostage",
  method: "POST",
  path: "/v1/shop/orders/:number/ship",
  door: "customer",
  orders: true,
  what: "A pickup is mailed after all, or a box goes out again. A small payment of its own.",
  once: true,
  params: byNumber,
  body: z.object({
    address: AddressInput.extend({ overruled: z.boolean().default(false) }),
    cardToken: z.string().min(1).max(200),
    /** The amount on the button. */
    totalCents: Cents,
  }),
  answer: z.discriminatedUnion("status", [
    z.object({ status: z.literal("paid"), browserSecret: z.string().nullable() }),
    z.object({ status: z.literal("working"), browserSecret: z.string().nullable() }),
    z.object({ status: z.literal("bank_asks"), browserSecret: z.string() }),
    z.object({ status: z.literal("declined"), because: DeclineReason }),
  ]),
});

export const sendToFriend = endpoint({
  id: "sendToFriend",
  method: "POST",
  path: "/v1/shop/orders/:number/pass",
  door: "customer",
  what: "Somebody else picks it up. They get the code and the way there by email.",
  params: byNumber,
  body: z.object({ email: z.email().max(200) }),
  answer: Done,
});

export const ProblemPage = z.object({
  kind: ProblemKind,
  /** Does this kind fit an order in this state? */
  possible: z.boolean(),
  until: Day.nullable(),
  photo: z.enum(["needed", "helpful", "no"]),
  /** What comes back for one bag, for two, and so on. */
  refunds: z.array(Cents),
  newBag: z.object({ roastOn: Day, pickupFrom: Moment, arrives: DayRange.nullable() }).nullable(),
  best: DayRange.nullable(),
  /** Their one refund for taste went out on this day. */
  tasteRefundOn: Day.nullable(),
  /** Over the limit of the rule: a person reads it first, and answers until then. */
  personAnswersBy: Moment.nullable(),
});
export type ProblemPage = z.infer<typeof ProblemPage>;

export const lookAtProblem = endpoint({
  id: "lookAtProblem",
  method: "GET",
  path: "/v1/shop/orders/:number/problem",
  door: "customer",
  what: "What a page has to say before a report is sent. Nothing is written.",
  params: byNumber,
  query: z.object({ kind: ProblemKind, item: z.uuid().optional() }),
  answer: ProblemPage,
});

export const ReportNext = z.enum([
  "solved",
  "person",
  "tip",
  "photo",
  "calling",
  "asked_shop",
  "declined",
  "choose",
  "fine",
]);

export const reportProblem = endpoint({
  id: "reportProblem",
  method: "POST",
  path: "/v1/shop/orders/:number/reports",
  door: "customer",
  what: "Something is wrong. Most of it is solved in the same minute. The answer says which page comes next.",
  once: true,
  params: byNumber,
  body: z.object({
    kind: ProblemKind,
    item: z.uuid().nullish(),
    bags: z.number().int().min(1).max(50).default(1),
    wants: z.enum(["new_bag", "refund"]).nullish(),
    note: z.string().trim().max(2000).nullish(),
    /** Pictures that were sent before with `sendPhoto`. */
    photos: z.array(z.uuid()).max(6).default([]),
    answers: z.record(z.string().max(20), z.string().max(60)).default({}),
    /** Only for a call about safety. */
    phone: z.string().trim().max(30).nullish(),
  }),
  answer: z.object({ reportId: z.string(), next: ReportNext }),
});

export const Report = z.object({
  id: z.string(),
  kind: ProblemKind,
  status: ReportStatus,
  at: Moment,
  bags: z.number(),
  itemId: z.string().nullable(),
  itemName: z.string().nullable(),
  wants: z.string(),
  note: z.string().nullable(),
  answers: z.record(z.string(), z.string()),
  decidedAt: Moment.nullable(),
  /** By a rule, in the same minute. */
  byItself: z.boolean(),
  /** What one of us wrote. */
  answer: z.string().nullable(),
  /** What comes back, or came back. */
  amountCents: Cents,
  /** One of us answers until then. */
  answerBy: Moment.nullable(),
  /** The shop was asked, and has until then. */
  shopAnswersBy: Moment.nullable(),
  shopAnswer: z.enum(["mixed_up", "still_here", "was_here", "no_answer"]).nullable(),
  mayAskAgain: z.boolean(),
  newBag: z
    .object({
      number: z.string(),
      roastOn: Day.nullable(),
      pickupFrom: Moment.nullable(),
      arrives: DayRange.nullable(),
      status: OrderStatus,
    })
    .nullable(),
  refund: Refund.nullable(),
  /** Instead of the coffee they did not like, from roasters they know. */
  suggest: z.enum(["fruity_bright", "chocolate_nutty", "bold_dark"]).nullable(),
});
export type Report = z.infer<typeof Report>;

const byReport = byNumber.extend({ id: z.uuid() });

export const getReport = endpoint({
  id: "getReport",
  method: "GET",
  path: "/v1/shop/orders/:number/reports/:id",
  door: "customer",
  what: "What became of a report.",
  params: byReport,
  answer: Report,
});

export const lookAgain = endpoint({
  id: "lookAgain",
  method: "POST",
  path: "/v1/shop/orders/:number/reports/:id/second-look",
  door: "customer",
  what: "We said no, and they ask once more. A person reads all of it again, and that answer is final.",
  params: byReport,
  body: z.object({ note: z.string().trim().min(3).max(2000), photos: z.array(z.uuid()).max(6).default([]) }),
  answer: Done,
});

export const turnedUp = endpoint({
  id: "turnedUp",
  method: "POST",
  path: "/v1/shop/orders/:number/reports/:id/turned-up",
  door: "customer",
  what: "The box or the bag is there after all.",
  params: byReport,
  answer: Done,
});

export const getPayments = endpoint({
  id: "getPayments",
  method: "GET",
  path: "/v1/shop/orders/:number/payments",
  door: "customer",
  what: "Every try to charge the card, every refund, and whether the $3.00 came off. Looked up while they wait.",
  params: byNumber,
  answer: z.object({
    card: z.string().nullable(),
    totalCents: Cents,
    timeZone: z.string(),
    today: Day,
    tries: z.array(z.object({ at: Moment, amountCents: Cents, paid: z.boolean() })),
    refunds: z.array(Refund),
    /** By shop: what our discount did. */
    discounts: z.array(
      z.object({ shop: z.string(), cents: Cents, state: z.enum(["taken_off", "missing", "not_first"]) }),
    ),
  }),
});

export const sendPhoto = endpoint({
  id: "sendPhoto",
  method: "POST",
  path: "/v1/shop/orders/:number/photos",
  door: "customer",
  what: "A picture for a report. The file itself is the body. Where it was taken is thrown away.",
  params: byNumber,
  answer: z.object({ id: z.string(), url: z.string() }),
});

export const buyItAgain = endpoint({
  id: "buyItAgain",
  method: "POST",
  path: "/v1/shop/orders/:number/again",
  door: "customer",
  what: "Would you buy it again? The shop sees totals only, from five answers on.",
  params: byNumber,
  body: z.object({
    item: z.uuid(),
    again: z.boolean(),
    because: z.enum(["too_sour", "too_bitter", "too_dark", "too_light", "tasted_old"]).nullish(),
    note: z.string().trim().max(500).nullish(),
  }),
  answer: Done,
});

export const findOrder = endpoint({
  id: "findOrder",
  method: "POST",
  path: "/v1/shop/orders/find",
  door: "everybody",
  limit: { most: 5, per: "hour" },
  what: "A guest looks for their orders by email. The answer is the same whether there is one or not.",
  body: z.object({ email: z.email().max(200) }),
  answer: Done,
});

export const Stop = z.object({
  id: z.string(),
  kind: z.enum(["quality", "safety"]),
  shop: ShopBrief.extend({ phone: z.string().nullable() }),
  coffee: z.string(),
  photo: Photo.nullable(),
  look: CoffeeLook,
  sizes: z.array(z.string()),
  roastedOn: Day,
  message: z.string(),
  toldAt: Moment,
  chooseBy: Day.nullable(),
  /** How many people bought it here. */
  people: z.number(),
  /** Until then it stands at the top of the shop's page. */
  postedUntil: Day,
  /** It was a false alarm. What people were promised stays. */
  fineAgain: z.boolean(),
});
export type Stop = z.infer<typeof Stop>;

export const getStop = endpoint({
  id: "getStop",
  method: "GET",
  path: "/v1/shop/batch-stops/:id",
  door: "everybody",
  what: "A roast that was stopped. If nobody should drink it, everybody may read it.",
  params: z.object({ id: z.uuid() }),
  answer: Stop,
});

export const getMyStop = endpoint({
  id: "getMyStop",
  method: "GET",
  path: "/v1/shop/orders/:number/stops/:id",
  door: "customer",
  what: "The same for somebody who has a bag of it, with what they can choose. Opening it counts as read.",
  params: byReport,
  answer: Stop.extend({
    refundCents: Cents,
    card: z.string().nullable(),
    newBag: z
      .object({ roastOn: Day, pickupFrom: Moment, arrives: DayRange.nullable(), bags: z.number() })
      .nullable(),
    /** "had_…": they got it before this roast was stopped, so there is nothing to choose. */
    choice: z.enum(["new_bag", "refund", "had_new_bag", "had_money"]).nullable(),
  }),
});

export const chooseAfterStop = endpoint({
  id: "chooseAfterStop",
  method: "POST",
  path: "/v1/shop/orders/:number/stops/:id/choice",
  door: "customer",
  what: "A new bag, or the money.",
  once: true,
  params: byReport,
  body: z.object({ option: z.enum(["new_bag", "refund"]) }),
  answer: z.object({ got: z.enum(["new_bag", "refund", "settled"]) }),
});

export const TalkLine = z.object({
  author: z.enum(["customer", "us", "roastery"]),
  /** Lines of our own rule are a word with "#" in front. */
  body: z.string(),
  at: Moment,
});
export const Talk = z.object({
  id: z.string(),
  about: z.string(),
  orderNumber: z.string().nullable(),
  coffee: z.string().nullable(),
  shop: z.string().nullable(),
  /** Somebody of the team of this shop has asked us, for the shop. */
  ofShop: z.string().nullable(),
  timeZone: z.string(),
  today: Day,
  status: z.enum(["open", "answered", "closed"]),
  lines: z.array(TalkLine),
  startedAt: Moment,
  solvedAt: Moment.nullable(),
  wasAllRight: z.boolean().nullable(),
  /** One of us answers until then. */
  answerBy: Moment.nullable(),
});
export type Talk = z.infer<typeof Talk>;

export const getTalk = endpoint({
  id: "getTalk",
  method: "GET",
  path: "/v1/shop/orders/:number/talk",
  door: "customer",
  what: "The conversation about this order.",
  params: byNumber,
  answer: Talk,
});

export const listTalks = endpoint({
  id: "listTalks",
  method: "GET",
  path: "/v1/shop/me/talks",
  door: "signed_in",
  what: "My conversations with us, the newest first.",
  answer: z.object({ talks: z.array(Talk) }),
});

export const listShopTalks = endpoint({
  id: "listShopTalks",
  method: "GET",
  path: "/v1/roaster/:shop/talks",
  door: "member",
  what: "What this person has asked us for the shop, and what somebody has asked on a tablet of it, with our answers. The newest first.",
  params: z.object({ shop: z.string().max(80) }),
  answer: z.object({ talks: z.array(Talk) }),
});

export const writeAboutOrder = endpoint({
  id: "writeAboutOrder",
  method: "POST",
  path: "/v1/shop/orders/:number/talk",
  door: "customer",
  what: "One more line in the conversation about this order.",
  params: byNumber,
  body: z.object({ body: z.string().trim().min(1).max(4000) }),
  answer: Done,
});

export const writeToUs = endpoint({
  id: "writeToUs",
  method: "POST",
  path: "/v1/shop/talk",
  door: "everybody",
  limit: { most: 20, per: "day" },
  what: "A question to us. One of us answers within four working hours.",
  body: z.object({
    body: z.string().trim().min(1).max(4000),
    email: z.email().max(200).nullish(),
    about: z.string().trim().max(80).nullish(),
    talkId: z.uuid().nullish(),
    /** Somebody of this shop asks for it. The answer comes to the app for roasteries. */
    shop: z.string().max(80).nullish(),
  }),
  answer: Done,
});

export const wasItAllRight = endpoint({
  id: "wasItAllRight",
  method: "POST",
  path: "/v1/shop/orders/:number/talk/right",
  door: "customer",
  what: "Was everything all right in the end? If not, one of us reads it. With `report`: a week after it was solved.",
  params: byNumber,
  body: z.object({
    yes: z.boolean(),
    report: z.uuid().nullish(),
    note: z.string().trim().max(2000).nullish(),
  }),
  answer: Done,
});

export const boxNews = endpoint({
  id: "boxNews",
  method: "POST",
  path: "/v1/shop/webhooks/easypost",
  door: "machine",
  what: "News about boxes from the label company. The same one twice changes nothing.",
  answer: z.object({ received: z.literal(true) }),
});
