import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";
import { byId, Id, Money, Short, shop } from "./fields";
import { GreenOrder, GreenOrderLine } from "./numbers";

// The owner's numbers: what is ahead, the bank, and “what if” (Web 16).

/** A day of the plan. */
export const AgendaItem = z.object({
  on: Day,
  kind: z.enum(["tax", "green", "cash", "roasting"]),
  what: z.enum(["sales_tax", "income_tax", "event", "order", "ends", "lowest", "cost"]),
  name: z.string(),
  supplier: z.string().nullable(),
  cents: Cents.nullable(),
  bags: z.number().nullable(),
  lotId: z.string().nullable(),
  eventId: z.string().nullable(),
  isSure: z.boolean(),
});
export type AgendaItem = z.infer<typeof AgendaItem>;
/** Something only the shop knows: a market, a holiday, a new café. */
export const PlannedEvent = z.object({
  id: z.string(),
  name: z.string(),
  from: Day,
  until: Day.nullable(),
  again: z.enum(["once", "every_week", "every_month", "every_year"]),
  extraBags: z.number(),
  coffeeId: z.string().nullable(),
  coffee: z.string().nullable(),
});
export type PlannedEvent = z.infer<typeof PlannedEvent>;
/** The bank, day by day. */
export const BankPlan = z.object({
  title: z.string(),
  days: z.array(
    z.object({
      on: Day,
      balance: Cents,
    }),
  ),
  lowest: z.object({
    on: Day,
    balance: Cents,
  }),
  /** What falls on the lowest day, the largest first. */
  because: z.array(z.string()),
  end: Cents,
  items: z.array(
    z.object({
      on: Day,
      label: z.string(),
      cents: Cents,
      sure: z.boolean(),
      kind: z.enum([
        "wholesale",
        "sales_tax",
        "income_tax",
        "green",
        "packaging",
        "payout",
        "own_sales",
        "regular",
        "own_pay",
        "planned",
      ]),
    }),
  ),
});
export type BankPlan = z.infer<typeof BankPlan>;
export const WhatIfBase = z.object({
  /** Bags at the counter, on the website and on Eight Blocks, and how many of them are small ones. */
  bags: z.number(),
  smallBags: z.number(),
  /** What these bags left, and what wholesale left. */
  retailLeft: z.number(),
  wholesaleLeft: z.number(),
  /** What the beans in them cost. */
  retailBeans: z.number(),
  wholesaleBeans: z.number(),
  /** Rent, wages and the rest, with the usual repairs, less what drinks bring. */
  shop: z.number(),
  /** What a card takes of a dollar more, in basis points. */
  cardBps: z.number(),
});
export type WhatIfBase = z.infer<typeof WhatIfBase>;
/** How things stand now, beside each slider. */
export const WhatIfNow = z.object({
  lowPrice: Cents.nullable(),
  highPrice: Cents.nullable(),
  greenPerLb: Cents.nullable(),
  shop: Cents,
  most: z.object({ id: z.string(), name: z.string(), price: Cents }).nullable(),
});
export type WhatIfNow = z.infer<typeof WhatIfNow>;
export const AheadPage = z.object({
  from: Day,
  until: Day,
  title: z.string(),
  weeks: z.array(
    z.object({
      monday: Day,
      bags: z.number().nullable(),
      low: z.number().nullable(),
      high: z.number().nullable(),
      more: z.boolean(),
      lowest: Cents.nullable(),
    }),
  ),
  floor: Cents,
  orders: z.array(GreenOrder),
  fixed: z.array(AgendaItem),
  agenda: z.array(AgendaItem),
  needsWeeks: z.boolean(),
  needsBalance: z.boolean(),
  needsCount: z.boolean(),
  decide: z.object({
    order: z
      .object({
        runsOutOn: Day.nullable(),
        thenUntil: Day.nullable(),
        by: Day,
        arrives: Day,
        supplierId: z.string().nullable(),
        supplier: z.string().nullable(),
        lines: z.array(GreenOrderLine),
        cents: Cents,
      })
      .nullable(),
    easier: z
      .object({
        what: z.string(),
        paidOn: Day,
        lowestNow: Cents,
        lowestThen: Cents,
        on: Day,
      })
      .nullable(),
  }),
  town: z.string(),
});
export type AheadPage = z.infer<typeof AheadPage>;
export const RoastingPage = z.discriminatedUnion("ready", [
  z.object({
    ready: z.literal(false),
    weeks: z.number(),
    events: z.array(PlannedEvent),
  }),
  z.object({
    ready: z.literal(true),
    title: z.string(),
    next: z.object({
      expected: z.number(),
      /** Eight of ten weeks land between low and high. */
      low: z.number(),
      high: z.number(),
    }),
    sold: z.array(
      z.object({
        monday: Day,
        bags: z.number(),
      }),
    ),
    points: z.array(
      z.object({
        expected: z.number(),
        /** Eight of ten weeks land between low and high. */
        low: z.number(),
        high: z.number(),
        monday: Day,
      }),
    ),
    missPercent: z.number().nullable(),
    weeksTested: z.number(),
    hasSeason: z.boolean(),
    hasWholesale: z.boolean(),
    bump: z
      .object({
        name: z.string(),
        monday: Day.nullable(),
      })
      .nullable(),
    day: z
      .object({
        on: Day,
        rows: z.array(
          z.object({
            coffeeId: z.string(),
            name: z.string(),
            orderedLb: z.number(),
            shelfLb: z.number(),
            roastedLb: z.number(),
            greenLb: z.number(),
            batches: z.number().nullable(),
            batchLb: z.number().nullable(),
          }),
        ),
        pounds: z.number(),
      })
      .nullable(),
    events: z.array(PlannedEvent),
  }),
]);
export type RoastingPage = z.infer<typeof RoastingPage>;
export const EventEffect = z.object({
  roastedLb: z.number(),
  greenLb: z.number(),
  roastOn: z.array(Day),
  /** Green of which there is not enough. Empty: there is. */
  short: z.array(z.string()),
  knowsGreen: z.boolean(),
  bankCents: Cents.nullable(),
  bankBy: Day,
});
export type EventEffect = z.infer<typeof EventEffect>;
export const CashPage = z.discriminatedUnion("ready", [
  z.object({
    ready: z.literal(false),
    today: Day,
    floor: Cents,
  }),
  z.object({
    ready: z.literal(true),
    today: Day,
    floor: Cents,
    balance: z.object({
      on: Day,
      cents: Cents,
      by: z.string(),
    }),
    isOld: z.boolean(),
    until: Day,
    weeks: z.number(),
    now: BankPlan,
    easier: z
      .object({
        what: z.string(),
        supplier: z.string().nullable(),
        paidOn: Day,
        plan: BankPlan,
      })
      .nullable(),
  }),
]);
export type CashPage = z.infer<typeof CashPage>;
export const SeasonsPage = z.discriminatedUnion("ready", [
  z.object({
    ready: z.literal(false),
    months: z.number(),
  }),
  z.object({
    ready: z.literal(true),
    title: z.string(),
    year: z.number(),
    months: z.array(
      z.object({
        month: z.string(),
        bags: z.number(),
      }),
    ),
    average: z.number(),
    summerPercent: z.number(),
    steps: z.array(
      z.discriminatedUnion("what", [
        z.object({
          what: z.literal("order_bags"),
          on: Day,
          weeks: z.number(),
          bagsLastDecember: z.number(),
        }),
        z.object({
          what: z.literal("order_green"),
          on: Day,
          lastYearLb: z.number(),
          usualLb: z.number(),
          growthPercent: z.number().nullable(),
          planLb: z.number(),
          cents: Cents.nullable(),
        }),
        z.object({
          what: z.literal("gift_set"),
          on: Day,
        }),
        z.object({
          what: z.literal("more_roast_days"),
          on: Day,
          batchesADay: z.number(),
        }),
        z.object({
          what: z.literal("last_roast"),
          on: Day,
        }),
        z.object({
          what: z.literal("week_off"),
          on: Day,
          leftLastYear: Cents,
        }),
      ]),
    ),
    growthPercent: z.number().nullable(),
  }),
]);
export type SeasonsPage = z.infer<typeof SeasonsPage>;
export const getAhead = endpoint({
  id: "getAhead",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead",
  door: "numbers",
  what: "Ten weeks on one page: bags, green, the bank, and fixed days.",
  params: shop,
  answer: AheadPage,
});
export const makeCalendar = endpoint({
  id: "makeCalendar",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/calendar",
  door: "numbers",
  what: "An address for a calendar program. A new one ends the one before.",
  params: shop,
  answer: z.object({ token: z.string() }),
});
export const readCalendar = endpoint({
  id: "readCalendar",
  method: "GET",
  path: "/v1/calendars/:token",
  door: "everybody",
  what: "The days of the plan for a calendar program: dates and names, never an amount.",
  params: z.object({ token: z.string().min(20).max(100) }),
  answer: z.object({
    shop: z.string(),
    slug: z.string(),
    days: z.array(z.object({ on: Day, what: z.string(), name: z.string() })),
    at: z.iso.datetime(),
  }),
});
export const getRoasting = endpoint({
  id: "getRoasting",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/roasting",
  door: "numbers",
  what: "How many bags to expect, and what to roast next.",
  params: shop,
  answer: RoastingPage,
});
const Event = z.object({
  from: Day,
  until: Day.nullable(),
  again: z.enum(["once", "every_week", "every_month", "every_year"]),
  extraBags: z.number().int().min(-5000).max(5000),
  coffeeId: z.uuid().nullable(),
});
export const tryEvent = endpoint({
  id: "tryEvent",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/events/effect",
  door: "manager",
  what: "What an event changes, before it is saved.",
  params: shop,
  body: Event,
  answer: z.object({ effect: EventEffect.nullable() }),
});
export const saveEvent = endpoint({
  id: "saveEvent",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/events",
  door: "manager",
  what: "Something only the shop knows: a market, a holiday, a new café. With an id it is changed.",
  params: shop,
  body: Event.extend({ id: z.uuid().nullable(), name: Short }),
  answer: Id,
});
export const deleteEvent = endpoint({
  id: "deleteEvent",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/events/:id",
  door: "manager",
  what: "Takes an event out of the plan.",
  params: byId,
  answer: Done,
});
export const getCash = endpoint({
  id: "getCash",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/cash",
  door: "numbers",
  what: "The bank, day by day, and the one change that helps most.",
  params: shop,
  answer: CashPage,
});
export const setBalance = endpoint({
  id: "setBalance",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/balance",
  door: "manager",
  what: "What is in the bank this morning.",
  params: shop,
  body: z.object({ cents: Money }),
  answer: Done,
});
export const getWhatIf = endpoint({
  id: "getWhatIf",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/what-if",
  door: "numbers",
  what: "A usual week. The page moves its parts by itself.",
  params: shop,
  answer: z.object({ base: WhatIfBase.nullable(), now: WhatIfNow.nullable() }),
});
export const getSeasons = endpoint({
  id: "getSeasons",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/ahead/seasons",
  door: "numbers",
  what: "Last year, month by month, and the dates to get ready for this one.",
  params: shop,
  answer: SeasonsPage,
});
