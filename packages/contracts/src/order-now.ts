import type { OrderNow as InCore, OrderPlace as PlaceInCore } from "@eightblocks/core/live";
import { z } from "zod";
import { Day, Moment } from "./common";

// What is true about an order right now, as the server has decided it. Each situation and its facts are explained in
// `packages/core/src/orders/order-now.ts`. The compiler compares the two.

const Wants = z.enum(["ship", "pick_up"]).nullable();
const instead = { instead: z.enum(["new_bag", "money"]), bags: z.number() };

const PLACES = [
  z.object({ is: z.literal("waits_for_address") }),
  z.object({ is: z.literal("from_the_shelf") }),
  z.object({ is: z.literal("in_a_roast"), on: Day, isOver: z.boolean(), isOpen: z.boolean() }),
  z.object({ is: z.literal("roasted") }),
  z.object({ is: z.literal("came_back"), wants: Wants }),
  z.object({ is: z.literal("ready"), isLastDay: z.boolean() }),
  z.object({ is: z.literal("stays_in_shop"), isTold: z.boolean() }),
  z.object({ is: z.literal("on_its_way"), due: Day.nullable() }),
  z.object({
    is: z.literal("late_in_the_mail"),
    days: z.number(),
    now: Day.nullable(),
    was: Day,
    chooseFrom: Day,
  }),
  z.object({ is: z.literal("goes_back"), wants: Wants }),
  z.object({ is: z.literal("given_up"), daysLate: z.number(), goesBack: z.boolean(), ...instead }),
  z.object({ is: z.literal("with_them"), at: Moment.nullable() }),
  z.object({
    is: z.literal("never_had_it"),
    because: z.enum(["somebody_else", "not_there", "in_the_mail", "never_left"]),
    ...instead,
  }),
  z.object({ is: z.literal("still_there"), until: Day }),
  z.object({ is: z.literal("given_away"), until: Day }),
  z.object({ is: z.literal("cancelled") }),
  z.object({ is: z.literal("refunded"), hadIt: z.boolean() }),
] as const;
export const OrderPlace = z.discriminatedUnion("is", PLACES) satisfies z.ZodType<PlaceInCore<string>>;
export type OrderPlace = z.infer<typeof OrderPlace>;

const ON_THE_WAY = [
  ...PLACES,
  z.object({
    is: z.literal("not_ready"),
    isEarly: z.boolean(),
    chooseFrom: Moment.nullable(),
    place: OrderPlace,
  }),
  z.object({ is: z.literal("new_time"), was: Moment.nullable(), place: OrderPlace }),
] as const;

export const OrderNow = z.discriminatedUnion("is", [
  ...ON_THE_WAY,
  z.object({ is: z.literal("do_not_drink"), place: OrderPlace }),
  z.object({
    is: z.literal("asks"),
    about: z.enum(["moved", "cannot_make", "returned", "shop_closed", "not_ready", "late", "stop"]),
    mayWait: z.boolean(),
    meanwhile: z.discriminatedUnion("is", ON_THE_WAY),
  }),
]) satisfies z.ZodType<InCore<string>>;
export type OrderNow = z.infer<typeof OrderNow>;
