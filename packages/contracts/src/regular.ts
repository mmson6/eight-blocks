import type { RegularNow as InCore, TurnNow as TurnInCore } from "@eightblocks/core/live";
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
/** What they had chosen, and the shop does not do anymore. */
const NotSo = z.enum(["way", "grind", "address"]);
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

// What is true about a regular order and about each of its next days, as the server has decided it. Each situation and its facts are explained in
// `packages/core/src/regular/regular-now.ts`. The compiler compares the two.

const until = Moment.nullable();
const asked = { until: Moment, totalCents: Cents };
export const TurnNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("skipped") }),
  z.object({ is: z.literal("away") }),
  z.object({ is: z.literal("if_they_are_back") }),
  z.object({ is: z.literal("with_another_coffee") }),
  z.object({ is: z.literal("in_another_way"), what: NotSo }),
  z.object({ is: z.literal("if_they_have_it"), until }),
  z.object({ is: z.literal("planned"), until }),
  z.object({ is: z.literal("set_aside"), ...asked }),
  z.object({ is: z.literal("card_failed"), ...asked }),
]) satisfies z.ZodType<TurnInCore<string>>;
export type TurnNow = z.infer<typeof TurnNow>;

const over = { waits: z.boolean(), yours: Day.nullable() };
export const RegularNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("stopped"), shop: z.enum(["stays", "leaves", "has_left"]) }),
  z.object({ is: z.literal("paused"), until: Day.nullable() }),
  z.object({ is: z.literal("waits_for_card") }),
  z.object({ is: z.literal("can_go_on"), again: z.enum(["coffee", ...NotSo.options]) }),
  z.object({ is: z.literal("coffee_is_over"), ...over }),
  z.object({ is: z.literal("way_is_over"), what: NotSo, ...over }),
  z.object({ is: z.literal("sold_out"), yours: Day.nullable() }),
  z.object({ is: z.literal("shop_is_away"), until: Day.nullable() }),
  z.object({ is: z.literal("shop_leaves"), lastDay: Day }),
  z.object({ is: z.literal("goes_on") }),
]) satisfies z.ZodType<InCore>;
export type RegularNow = z.infer<typeof RegularNow>;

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
        timeZone: z.string(),
        state: RegularNow,
        /** The one that comes next, as far as anybody knows. */
        next: z.object({ on: Day, state: TurnNow }).nullable(),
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
    state: RegularNow,
    /** The next ones, also those that somebody has skipped. `day`: the day of the rhythm. It stands for this turn when somebody skips it. */
    turns: z.array(z.object({ day: Day, on: Day, state: TurnNow })),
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
