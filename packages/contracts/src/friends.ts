import { z } from "zod";
import { AddressInput } from "./buying";
import { BoxInList, Cents, CoffeeLook, Day, DayRange, Done, Grind, Moment, Photo } from "./common";
import { endpoint } from "./endpoint";
import { Address } from "./orders";

// What somebody has tried (Web 12.8), bringing a friend (12.10), and coffee for somebody else (12.9, 12.12).

// ---- 12.8 ----------------------------------------------------------------------------------------

export const Note = z.object({
  coffeeId: z.string(),
  /** The last bag they had of it. An answer goes there (`buyItAgain`). */
  number: z.string(),
  item: z.string(),
  name: z.string(),
  shop: z.string(),
  photo: Photo.nullable(),
  look: CoffeeLook,
  /** Its page, as long as there is one. */
  page: z.object({ market: z.string(), shop: z.string(), coffee: z.string() }).nullable(),
  /** Null: we do not know yet. `came_back`: they bought it more than once. `taste_refund`: their money went back for the taste. */
  opinion: z.object({ again: z.boolean(), from: z.enum(["said", "taste_refund", "came_back"]) }).nullable(),
  because: z.enum(["too_sour", "too_bitter", "too_dark", "too_light", "tasted_old"]).nullable(),
  note: z.string().nullable(),
  times: z.number(),
  lastOn: Day,
});
export type Note = z.infer<typeof Note>;

export const listNotes = endpoint({
  id: "listNotes",
  method: "GET",
  path: "/v1/shop/me/notes",
  door: "signed_in",
  what: "Every coffee somebody has had, with what they think of it. Nobody else ever sees a note.",
  answer: z.object({
    today: Day,
    /** From so many roasters, and so many take orders in the city of the last one. */
    shops: z.number(),
    shopsHere: z.number(),
    coffees: z.array(Note),
  }),
});

// ---- 12.10 ---------------------------------------------------------------------------------------

export const InviteWord = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9]{1,29}$/);

export const getMyInvite = endpoint({
  id: "getMyInvite",
  method: "GET",
  path: "/v1/shop/me/invite",
  door: "signed_in",
  what: "Their own link for friends, and what came of it. Never who came.",
  answer: z.object({
    /** Null: nobody can invite right now. */
    invite: z
      .object({
        /** The whole address, to send. */
        url: z.string(),
        /** For each of the two. */
        points: z.number(),
        worthCents: Cents,
        joined: z.number(),
        /** Their coffee is still on its way. */
        waiting: z.number(),
        got: z.number(),
        gotCents: Cents,
      })
      .nullable(),
  }),
});

export const getInvite = endpoint({
  id: "getInvite",
  method: "GET",
  path: "/v1/shop/invites/:word",
  door: "everybody",
  limit: { most: 60, per: "hour" },
  what: "The link of a friend: whose it is, and what both get.",
  params: z.object({ word: InviteWord }),
  answer: z.object({
    from: z.string(),
    points: z.number(),
    worthCents: Cents,
    /** `sender`: their own link. `known`: they have ordered here before, and this is for new people. */
    you: z.enum(["new", "sender", "known"]),
  }),
});
export type InviteSeen = z.infer<typeof getInvite.answer>;

export const openInvite = endpoint({
  id: "openInvite",
  method: "POST",
  path: "/v1/shop/invites/:word/open",
  door: "everybody",
  limit: { most: 60, per: "hour" },
  what: "This browser remembers for 30 days whose link was opened. The first payment then counts for both.",
  params: z.object({ word: InviteWord }),
  answer: Done,
});

// ---- 12.9 ----------------------------------------------------------------------------------------

export const giftDays = endpoint({
  id: "giftDays",
  method: "GET",
  path: "/v1/shop/gift-days",
  door: "everybody",
  what: "The next roasts that a gift can be in. None: the shop does not ship, or no roast takes orders.",
  query: z.object({ variantId: z.uuid(), quantity: z.coerce.number().int().min(1).max(20).default(1) }),
  answer: z.object({
    shop: z.object({ id: z.string(), name: z.string(), slug: z.string(), market: z.string() }),
    timeZone: z.string(),
    today: Day,
    days: z.array(z.object({ on: Day, orderBy: Moment, arrives: DayRange.nullable() })),
  }),
});
export type GiftDays = z.infer<typeof giftDays.answer>;

// ---- 12.12 ---------------------------------------------------------------------------------------

const byToken = z.object({ token: z.string().min(10).max(300) });
const GiftState = z.enum(["asks", "answered", "held", "on_the_way", "back", "there", "over"]);

export const lookAtGift = endpoint({
  id: "lookAtGift",
  method: "GET",
  path: "/v1/shop/gifts/:token",
  door: "everybody",
  limit: { most: 120, per: "hour" },
  what: "The page of whoever gets a gift: who sends it, the coffee, and where it goes. No price.",
  params: byToken,
  answer: z.object({
    /**
     * `asks`: nobody has said where it goes. `held`: it cannot leave the shop, and the giver says what happens now. `back`: the same, because the mail
     * brings it back. `over`: it does not come anymore.
     */
    state: GiftState,
    /** The bag is with them or on its way, and nobody should drink it: the stopped roast (`getStop`). */
    doNotDrink: z.string().nullable(),
    /** Something was wrong with the first bag, and this is another one for it. */
    isNewBag: z.boolean(),
    /** What was wrong with the first one, and where that one is. null: this is the first one. */
    first: z
      .object({ why: z.enum(["late", "never_came", "roast", "not_right"]), state: GiftState })
      .nullable(),
    /** A first name. */
    from: z.string(),
    to: z.string(),
    note: z.string().nullable(),
    coffee: z.object({
      name: z.string(),
      size: z.string(),
      quantity: z.number(),
      photo: Photo.nullable(),
      look: CoffeeLook,
      grinds: z.array(z.string()),
      best: DayRange.nullable(),
    }),
    shop: z.object({ name: z.string(), slug: z.string(), market: z.string() }),
    shipsTo: z.array(z.string()),
    timeZone: z.string(),
    today: Day,
    roastOn: Day.nullable(),
    arrives: DayRange.nullable(),
    box: BoxInList.nullable(),
    /** The mail could not bring it, and the giver picks it up at the shop. */
    byHand: z.boolean(),
    /** Until then an answer still makes this roast. */
    answerBy: Moment,
    /** What they said, and until orders close they can say it anew. */
    mayChange: z.boolean(),
    grind: z.string().nullable(),
    address: Address.nullable(),
    /** The giver has typed the address after all. */
    byGiver: z.boolean(),
    tracking: z.string().nullable(),
  }),
});
export type GiftPage = z.infer<typeof lookAtGift.answer>;

export const answerGift = endpoint({
  id: "answerGift",
  method: "PUT",
  path: "/v1/shop/gifts/:token",
  door: "everybody",
  limit: { most: 30, per: "hour" },
  what: "Where a gift goes and how it is ground. The address is for this box only, and the giver never sees the street.",
  params: byToken,
  body: z.object({
    name: z.string().trim().min(1).max(100),
    address: AddressInput.extend({ overruled: z.boolean().default(false) }),
    grind: Grind,
  }),
  answer: Done,
});

export const askFriendAgain = endpoint({
  id: "askFriendAgain",
  method: "POST",
  path: "/v1/shop/orders/:number/gift",
  door: "customer",
  what: "The letter to the friend once more, maybe to another address. Three times a day.",
  params: z.object({ number: z.string().max(20) }),
  body: z.object({ email: z.email().max(200).nullish() }),
  answer: Done,
});
