import { z } from "zod";
import { CityPromises, CoffeeLook, Day, EveryWeeks, HowToGet, Moment, Role, TeamCan } from "./common";
import { endpoint } from "./endpoint";
import { shop } from "./fields";
import { OrderNow } from "./order-now";
import { ShopNow } from "./shop-now";
import { BusinessOrderNow } from "./wholesale";

// A roastery as its team sees it (Web group 7 and 14): the frame around each page, and an order, a bag and a roast as they stand in
// every list. Amounts are left out for staff: `money` is null for them.

/** So many seconds ago. A device without a signal sends its taps later, and the clock of a tablet can be wrong. */
export const Ago = z
  .number()
  .min(0)
  .max(7 * 86_400)
  .optional();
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
  state: ShopNow,
  /** A notice is running: the last day for new orders (Web 9.6). null: there is none, or that day is over. */
  leavesOn: Day.nullable(),
  /** false: one of us typed it in, and the owner has not said yes to it yet (Web 6.20). */
  isPublic: z.boolean(),
  today: Day,
  now: Moment,
  role: Role,
  can: TeamCan.extend({
    /** Reads the Monday review. Staff only if an owner lets them. */
    review: z.boolean(),
    /** Writes to a customer. Staff only if an owner lets them. A tablet of the shop asks who it is, and then it counts for that person. */
    write: z.boolean(),
  }),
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
        can: TeamCan,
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
  state: OrderNow,
  roastOn: Day.nullable(),
  roastedOn: Day.nullable(),
  readyAt: Moment.nullable(),
  /** "Evanston, IL" */
  town: z.string().nullable(),
  /** Its label is printed, and the mail has not scanned it. */
  label: z.boolean(),
  isTest: z.boolean(),
  isNewBag: z.boolean(),
  /** One bag of it must not leave the shop, because its roast was stopped. `items` says which one. */
  stopped: z.boolean(),
  /** A card goes in the box, and no price. */
  isGift: z.boolean(),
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
  state: BusinessOrderNow,
  /** Coffees in it whose roast was stopped. */
  stopped: z.array(z.string()),
});
export type BusinessBags = z.infer<typeof BusinessBags>;
export const ShopReason = z.enum(["repair", "illness", "green_late", "bad_batch", "other"]);
