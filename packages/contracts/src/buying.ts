import { z } from "zod";
import {
  Cents,
  CoffeeLook,
  Day,
  DayRange,
  Done,
  EveryWeeks,
  Grind,
  HowToGet,
  Moment,
  Photo,
  RegularBehind,
  ShopBrief,
} from "./common";
import { endpoint } from "./endpoint";

// The bag, the checkout and paying (Web group 2).

/** One line as the browser keeps it. */
export const BagWish = z.object({
  variantId: z.uuid(),
  grind: Grind,
  quantity: z.number().int().min(1).max(20),
  /** A bag that is roasted already, or one from the next roast. */
  from: z.enum(["shelf", "roast"]),
  /** What stood on the page when it went into the bag. */
  saw: z.object({ priceCents: Cents, day: Day.nullable() }).nullable(),
  /** Not before this roast day: a gift may wait (12.9). */
  notBefore: Day.nullish(),
});
export type BagWish = z.infer<typeof BagWish>;

export const ShopChoice = z.object({
  roasteryId: z.uuid(),
  get: HowToGet,
  /** Two dates at one shop: wait for the later one, or come twice (2.8). */
  trips: z.enum(["one", "two"]).default("one"),
});
export type ShopChoice = z.infer<typeof ShopChoice>;

/** What is different from what the customer saw. The words are in docs/WORDS.md, part 3. */
export const Changed = z.discriminatedUnion("what", [
  z.object({ what: z.literal("price"), was: Cents, now: Cents }),
  z.object({ what: z.literal("day"), was: Day, now: Day }),
  z.object({ what: z.literal("grind"), was: z.string() }),
  z.object({ what: z.literal("fewer"), was: z.number(), now: z.number() }),
]);
export type Changed = z.infer<typeof Changed>;

export const BagLine = z.object({
  variantId: z.string(),
  name: z.string(),
  coffeeSlug: z.string().nullable(),
  shopId: z.string().nullable(),
  /** Who sells it, also when it cannot be bought right now. `backOn`: they take orders again on that day. */
  seller: z.object({ name: z.string(), slug: z.string(), backOn: Day.nullable() }).nullable(),
  size: z.string(),
  grams: z.number().nullable(),
  grind: z.string(),
  grinds: z.array(z.string()),
  quantity: z.number(),
  from: z.enum(["shelf", "roast"]),
  priceCents: Cents,
  photo: Photo.nullable(),
  look: CoffeeLook,
  /** The day it was or will be roasted. null: it cannot be bought now. */
  day: Day.nullable(),
  problem: z.enum(["gone", "size_gone", "sold_out", "shop_paused"]).nullable(),
  /** Sold out on the shelf, but this roast makes it. */
  instead: Day.nullable(),
  /** This size is gone, and this one can be bought: the closest in weight. */
  otherSize: z.object({ variantId: z.string(), size: z.string(), priceCents: Cents }).nullable(),
  changed: z.array(Changed),
});
export type BagLine = z.infer<typeof BagLine>;

/** One order: what one shop hands over or sends at one time. */
export const BagOrder = z.object({
  part: z.number(),
  get: HowToGet,
  /** Which lines of the bag are in it. */
  variantIds: z.array(z.string()),
  roastOn: Day.nullable(),
  orderBy: Moment.nullable(),
  pickupFrom: Moment.nullable(),
  leavesOn: Day.nullable(),
  arrives: DayRange.nullable(),
  coffeeCents: Cents,
  discountCents: Cents,
  points: z.number(),
  pointsCents: Cents,
  shippingCents: Cents,
  /** How much more coffee makes the box free. null: this shop has no such rule. */
  untilFreeShippingCents: Cents.nullable(),
  taxCents: Cents,
  totalCents: Cents,
});
export type BagOrder = z.infer<typeof BagOrder>;

export const BagShop = z.object({
  shop: ShopBrief,
  offers: z.array(HowToGet),
  get: HowToGet,
  trips: z.enum(["one", "two"]),
  /** Some of it is ready before the rest. */
  twoDates: z.boolean(),
  orders: z.array(BagOrder),
});
export type BagShop = z.infer<typeof BagShop>;

export const Bag = z.object({
  /** Today at the shops, for "today" and "tomorrow". */
  today: Day,
  lines: z.array(BagLine),
  shops: z.array(BagShop),
  coffeeCents: Cents,
  discountCents: Cents,
  shippingCents: Cents,
  taxCents: Cents,
  beforeTaxCents: Cents,
  totalCents: Cents,
  /** What somebody who is signed in has, and what of it this bag can take. null: nobody is signed in. */
  points: z
    .object({
      have: z.number(),
      /** "Use 184P, $3.68 off this order". Never more than the coffee costs, less fifty cents for the card. */
      canUse: z.number(),
      offCents: Cents,
      used: z.boolean(),
      /** "You earn 57P, $1.14 on this order." */
      earns: z.number(),
      earnsCents: Cents,
    })
    .nullable(),
});
export type Bag = z.infer<typeof Bag>;

export const lookAtBag = endpoint({
  id: "lookAtBag",
  method: "PUT",
  path: "/v1/shop/bag",
  door: "everybody",
  what: "The whole bag in, the checked bag out: prices, dates, and what has changed since.",
  body: z.object({
    lines: z.array(BagWish).max(30),
    shops: z.array(ShopChoice).max(30),
    /** The $3.00 depends on who asks. A guest is known by the email they typed. */
    email: z.email().nullish(),
    usePoints: z.boolean().default(false),
  }),
  answer: Bag,
});

export const AddressInput = z.object({
  recipient: z.string().trim().min(1).max(100),
  street: z.string().trim().min(3).max(120),
  unit: z.string().trim().max(30).nullable().default(null),
  city: z.string().trim().min(1).max(60),
  region: z.string().trim().length(2).toUpperCase(),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{5}(-\d{4})?$/),
});
export type AddressInput = z.infer<typeof AddressInput>;

/** For somebody else (12.9). Either the giver types the address, or we ask the friend. */
export const GiftInput = z.object({
  to: z.string().trim().min(1).max(100),
  /** On a card in the box. */
  note: z.string().trim().max(200).nullable().default(null),
  /** Null: the address of the checkout is the friend's. */
  askEmail: z.email().max(200).nullable().default(null),
});

export const startCheckout = endpoint({
  id: "startCheckout",
  method: "POST",
  path: "/v1/shop/checkouts",
  door: "everybody",
  orders: true,
  what: "Makes draft orders with tax, discount and the exact postage. Nothing is charged.",
  once: true,
  body: z.object({
    lines: z.array(BagWish).min(1).max(30),
    shops: z.array(ShopChoice).max(30),
    /** Without an account. */
    email: z.email().max(200).nullish(),
    name: z.string().trim().min(1).max(100),
    address: AddressInput.extend({
      overruled: z.boolean().default(false),
      /** For next time. Without an account it means nothing. */
      keep: z.boolean().default(false),
    }).nullable(),
    /** "Use 184P" (12.2). Without an account it means nothing. */
    usePoints: z.boolean().default(false),
    /** "Send it regularly" (12.6): one coffee from a roast, and this is the first of many. Needs an account. */
    everyWeeks: EveryWeeks.nullish(),
    /** Coffee for somebody else (12.9): one coffee from a roast, in a box with a card. */
    gift: GiftInput.nullish(),
    /** An earlier checkout of this browser that this one replaces. */
    insteadOf: z.uuid().nullish(),
  }),
  answer: z.object({ checkoutId: z.string(), bag: Bag }),
});

export const DeclineReason = z.enum(["not_enough", "ran_out", "wrong_numbers", "ask_the_bank"]);

export const pay = endpoint({
  id: "pay",
  method: "POST",
  path: "/v1/shop/checkouts/:id/confirm",
  door: "customer",
  orders: true,
  what: "Checks everything once more and charges the card. If something is different, nothing is charged.",
  once: true,
  params: z.object({ id: z.uuid() }),
  body: z.object({
    /** What the card fields gave the browser, or Apple Pay and Google Pay the app. Card numbers never reach us. */
    cardToken: z.string().min(1).max(200),
    /** The amount on the button. */
    totalCents: Cents,
  }),
  answer: z.discriminatedUnion("status", [
    /** The card sheet of the app closes with `browserSecret`: it looks itself what became of the payment. */
    z.object({ status: z.literal("paid"), browserSecret: z.string().nullable() }),
    z.object({ status: z.literal("working"), browserSecret: z.string().nullable() }),
    z.object({ status: z.literal("bank_asks"), browserSecret: z.string() }),
    z.object({ status: z.literal("declined"), because: DeclineReason, triesLeft: z.number() }),
    /** `points`: another window has used them a moment ago. */
    z.object({
      status: z.literal("changed"),
      why: z.enum(["roast", "total", "sold_out", "points"]),
      bag: Bag,
    }),
  ]),
});

export const CheckoutOrder = z.object({
  number: z.string(),
  shop: ShopBrief,
  get: HowToGet,
  roastOn: Day.nullable(),
  roastedOn: Day.nullable(),
  pickupFrom: Moment.nullable(),
  arrives: DayRange.nullable(),
  photo: Photo.nullable(),
  look: CoffeeLook,
  coffees: z.array(
    z.object({ name: z.string(), size: z.string(), grind: z.string(), quantity: z.number(), cents: Cents }),
  ),
  coffeeCents: Cents,
  discountCents: Cents,
  points: z.number(),
  pointsCents: Cents,
  shippingCents: Cents,
  taxCents: Cents,
  totalCents: Cents,
});
export type CheckoutOrder = z.infer<typeof CheckoutOrder>;

export const Checkout = z.object({
  id: z.string(),
  number: z.string(),
  status: z.enum(["open", "paid", "failed", "expired"]),
  /** Somebody has pressed "Pay", and their bank has not answered yet. Open and not this: no card was charged (2.12). */
  paying: z.boolean(),
  today: Day,
  /** "Thanks, Dana." */
  firstName: z.string(),
  email: z.string().nullable(),
  /** A guest may correct a mistyped address for half an hour (2.7). */
  mayCorrectEmail: z.boolean(),
  hasAccount: z.boolean(),
  regular: RegularBehind.nullable(),
  /** They came through the link of a friend, and this first payment counts (12.10). */
  friend: z.object({ from: z.string(), points: z.number() }).nullable(),
  /** For somebody else (12.9). `waits`: they say where it goes. */
  gift: z.object({ to: z.string(), waits: z.boolean() }).nullable(),
  orders: z.array(CheckoutOrder),
  totalCents: Cents,
});
export type Checkout = z.infer<typeof Checkout>;

export const getCheckout = endpoint({
  id: "getCheckout",
  method: "GET",
  path: "/v1/shop/checkouts/:id",
  door: "customer",
  what: "What became of this payment. A page asks again until it is paid.",
  params: z.object({ id: z.uuid() }),
  answer: Checkout,
});

export const receiptAgain = endpoint({
  id: "receiptAgain",
  method: "POST",
  path: "/v1/shop/checkouts/:id/email",
  door: "customer",
  what: "The receipt goes out again. For half an hour a guest may correct a mistyped address.",
  params: z.object({ id: z.uuid() }),
  body: z.object({ email: z.email().max(200).nullish() }),
  answer: Done,
});

export const openReceipt = endpoint({
  id: "openReceipt",
  method: "POST",
  path: "/v1/shop/receipts/:token",
  door: "everybody",
  what: "The link in a receipt opens this one payment in this browser, without an account.",
  params: z.object({ token: z.string().max(200) }),
  answer: z.object({ checkoutId: z.string(), numbers: z.array(z.string()) }),
});

export const notMyOrder = endpoint({
  id: "notMyOrder",
  method: "POST",
  path: "/v1/shop/receipts/:token/not-me",
  door: "everybody",
  what: "Somebody else typed this address. We take it off the order.",
  params: z.object({ token: z.string().max(200) }),
  answer: Done,
});

export const paymentSettings = endpoint({
  id: "paymentSettings",
  method: "GET",
  path: "/v1/shop/payment-settings",
  door: "everybody",
  what: "What the browser needs to show the card fields.",
  answer: z.object({ browserKey: z.string(), scriptUrl: z.string() }),
});

export const letterNews = endpoint({
  id: "letterNews",
  method: "POST",
  path: "/v1/shop/webhooks/mail",
  door: "machine",
  what: "News of the mail company: a letter came to an address of ours, or an email of ours did not arrive. Twice is once.",
  answer: z.object({ received: z.literal(true) }),
});
export const stripeNews = endpoint({
  id: "stripeNews",
  method: "POST",
  path: "/v1/shop/webhooks/stripe",
  door: "machine",
  what: "News from the payment company. The same one twice, or in another order, changes nothing.",
  answer: z.object({ received: z.literal(true) }),
});
