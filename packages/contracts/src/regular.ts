import { z } from "zod";
import { SavedAddress } from "./account";
import { DeclineReason } from "./buying";
import { Cents, CoffeeLook, Day, Done, EveryWeeks, Moment, Photo, Taste } from "./common";
import { endpoint } from "./endpoint";
import { ShopName } from "./shop";

// The same coffee again and again (Web 12.6 and 12.7, App group 7).

const Get = z.enum(["pickup", "shipping"]);
const Grind = z.string().min(1).max(30);
const Quantity = z.number().int().min(1).max(20);
const mine = z.object({ id: z.uuid() });

const CoffeeInIt = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  market: z.string(),
  shop: ShopName,
  photo: Photo.nullable(),
  look: CoffeeLook,
});

export const lookAtRegular = endpoint({
  id: "lookAtRegular",
  method: "GET",
  path: "/v1/shop/regular",
  door: "everybody",
  what: "What a coffee would cost each time, on which days it is roasted, and how often the shop can keep it up.",
  query: z.object({
    variantId: z.uuid(),
    quantity: z.coerce.number().int().min(1).max(20).default(1),
    everyWeeks: z.coerce.number().pipe(EveryWeeks).optional(),
    get: Get.optional(),
  }),
  answer: z.object({
    coffee: CoffeeInIt,
    size: z.string(),
    today: Day,
    timeZone: z.string(),
    /** Which ways the shop has, and which rhythms fit its roast days. */
    ways: z.array(Get),
    rhythms: z.array(EveryWeeks),
    everyWeeks: EveryWeeks,
    get: Get,
    first: z.object({ on: Day, orderBy: Moment }),
    after: z.array(Day),
    unitCents: Cents,
    shippingCents: Cents,
    /** Before tax. */
    eachCents: Cents,
  }),
});
export type RegularOrderLook = z.infer<typeof lookAtRegular.answer>;

const PauseWeeks = z.union([z.literal(4), z.literal(8)]);
/** way_gone: the shop does not ship anymore, or nobody can pick up there. */
export const PausedBecause = z.enum(["customer", "card", "coffee_gone", "way_gone"]);
const TurnState = z.enum(["planned", "set_aside", "card_failed", "skipped"]);

const NotNow = z.enum(["gone", "way_gone", "sold_out", "shop_away"]).nullable();

export const listRegularOrders = endpoint({
  id: "listRegularOrders",
  method: "GET",
  path: "/v1/shop/me/regular",
  door: "signed_in",
  what: "The regular orders of somebody that go on or wait, each with its next roast.",
  answer: z.object({
    today: Day,
    regular: z.array(
      z.object({
        id: z.string(),
        coffee: CoffeeInIt,
        quantity: z.number(),
        everyWeeks: EveryWeeks,
        get: Get,
        paused: z.object({ because: PausedBecause, until: Day.nullable() }).nullable(),
        /** The first one that can come, as far as we know. */
        next: z
          .object({ on: Day, state: TurnState, changeUntil: Moment.nullable(), timeZone: z.string() })
          .nullable(),
        /** Why the coffee cannot be had now, and the day on which the shop is back, if it has named one. */
        notNow: NotNow,
        backOn: Day.nullable(),
      }),
    ),
  }),
});
export type RegularOrderLine = z.infer<typeof listRegularOrders.answer>["regular"][number];

export const getRegularOrder = endpoint({
  id: "getRegularOrder",
  method: "GET",
  path: "/v1/shop/me/regular/:id",
  door: "signed_in",
  what: "One regular order: its next days, what each costs, the card, and what can be done with it.",
  params: mine,
  answer: z.object({
    id: z.string(),
    today: Day,
    timeZone: z.string(),
    coffee: CoffeeInIt,
    variantId: z.string(),
    size: z.string(),
    grind: z.string(),
    quantity: z.number(),
    everyWeeks: EveryWeeks,
    get: Get,
    address: SavedAddress.nullable(),
    unitCents: Cents,
    shippingCents: Cents,
    eachCents: Cents,
    card: z.object({ id: z.string(), brand: z.string(), last4: z.string() }),
    state: z.enum(["active", "paused", "stopped"]),
    paused: z.object({ because: PausedBecause, until: Day.nullable() }).nullable(),
    /** Why the coffee cannot be had now. */
    notNow: NotNow,
    /** shop_away: the day on which they are back, if they have named one. */
    backOn: Day.nullable(),
    /** The shop leaves: it sells here until this day, and then this stops by itself. null: it stays. */
    lastDay: Day.nullable(),
    turns: z.array(
      z.object({
        /** The day of the rhythm: it stands for this turn when somebody skips it. */
        day: Day,
        on: Day,
        state: TurnState,
        changeUntil: Moment.nullable(),
        /** With tax, once the bank was asked. */
        totalCents: Cents.nullable(),
      }),
    ),
    /** On which day it would go on after a pause of so many weeks. */
    pauses: z.array(z.object({ weeks: PauseWeeks, until: Day })),
    /** An order of it that is on its way. */
    onItsWay: z.string().nullable(),
  }),
});
export type RegularOrderPage = z.infer<typeof getRegularOrder.answer>;

export const skipTurn = endpoint({
  id: "skipTurn",
  method: "PUT",
  path: "/v1/shop/me/regular/:id/skipped/:day",
  door: "signed_in",
  what: "Not this time. What the bank kept ready is let go.",
  params: mine.extend({ day: Day }),
  answer: Done,
});
export const keepTurn = endpoint({
  id: "keepTurn",
  method: "DELETE",
  path: "/v1/shop/me/regular/:id/skipped/:day",
  door: "signed_in",
  what: "This one after all, as long as orders for its roast are open.",
  params: mine.extend({ day: Day }),
  answer: Done,
});

export const RegularWish = z.object({
  variantId: z.uuid(),
  grind: Grind,
  quantity: Quantity,
  everyWeeks: EveryWeeks,
  get: Get,
  addressId: z.uuid().nullable(),
});
export type RegularWish = z.infer<typeof RegularWish>;

export const getRegularChoices = endpoint({
  id: "getRegularChoices",
  method: "GET",
  path: "/v1/shop/me/regular/:id/choices",
  door: "signed_in",
  what: "What a regular order can be changed to: the coffees of the same roaster, their sizes, grinds and rhythms. The closest in taste come first.",
  params: mine,
  answer: z.object({
    ways: z.array(Get),
    coffees: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        look: CoffeeLook,
        taste: Taste.nullable(),
        /** Close in taste to the one that it is now. */
        isClose: z.boolean(),
        rhythms: z.array(EveryWeeks),
        sizes: z.array(
          z.object({
            variantId: z.string(),
            label: z.string(),
            priceCents: Cents,
            grinds: z.array(z.string()),
          }),
        ),
      }),
    ),
  }),
});
export type RegularChoices = z.infer<typeof getRegularChoices.answer>;

export const lookAtRegularChange = endpoint({
  id: "lookAtRegularChange",
  method: "POST",
  path: "/v1/shop/me/regular/:id/look",
  door: "signed_in",
  what: "What it would cost each time, before anything is saved.",
  params: mine,
  body: RegularWish,
  answer: z.object({ eachCents: Cents }),
});

/** What the bank says about the next one, if it was asked. `nothing`: its time has not come. */
const BankSays = z.object({ bank: z.enum(["set_aside", "card_failed", "nothing"]) });
export const changeRegular = endpoint({
  id: "changeRegular",
  method: "PUT",
  path: "/v1/shop/me/regular/:id",
  door: "signed_in",
  orders: true,
  what: "Another coffee, grind, quantity, rhythm or way. The amount on the button has to be the right one.",
  params: mine,
  body: RegularWish.extend({ eachCents: Cents }),
  answer: BankSays,
});
export const payRegularWith = endpoint({
  id: "payRegularWith",
  method: "PUT",
  path: "/v1/shop/me/regular/:id/card",
  door: "signed_in",
  orders: true,
  what: "Another card that they keep. If its time has come, the bank is asked at once.",
  params: mine,
  body: z.object({ cardId: z.string().min(1).max(100) }),
  answer: BankSays,
});
export const pauseRegular = endpoint({
  id: "pauseRegular",
  method: "PUT",
  path: "/v1/shop/me/regular/:id/pause",
  door: "signed_in",
  what: "Nothing is charged while it waits: one month, two, or until they turn it on.",
  params: mine,
  body: z.object({ weeks: PauseWeeks.nullable() }),
  answer: Done,
});
export const resumeRegular = endpoint({
  id: "resumeRegular",
  method: "DELETE",
  path: "/v1/shop/me/regular/:id/pause",
  door: "signed_in",
  orders: true,
  what: "It goes on with the next roast that fits.",
  params: mine,
  answer: Done,
});
export const stopRegular = endpoint({
  id: "stopRegular",
  method: "DELETE",
  path: "/v1/shop/me/regular/:id",
  door: "signed_in",
  what: "It is over. An order whose roast has closed still comes.",
  params: mine,
  answer: Done,
});

export const keepCard = endpoint({
  id: "keepCard",
  method: "POST",
  path: "/v1/shop/me/cards",
  door: "signed_in",
  what: "Keeps a card without charging it.",
  once: true,
  body: z.object({ cardToken: z.string().min(1).max(200) }),
  answer: z.discriminatedUnion("status", [
    z.object({ status: z.literal("kept"), cardId: z.string(), browserSecret: z.string().nullable() }),
    z.object({ status: z.literal("bank_asks"), browserSecret: z.string() }),
    z.object({ status: z.literal("declined"), because: DeclineReason }),
  ]),
});
