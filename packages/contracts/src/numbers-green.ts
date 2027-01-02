import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";
import { byId, Money, Short, shop } from "./fields";
import { GreenOrder } from "./numbers";

// The owner's numbers: green coffee, and what the roaster takes (Web 16.4, 9.3).

/** What a coffee usually loses in the roaster, in basis points. */
export const LossRange = z.object({
  lowBps: z.number(),
  highBps: z.number(),
  usualBps: z.number(),
});
export type LossRange = z.infer<typeof LossRange>;
export const GreenPage = z.object({
  title: z.string(),
  hasLots: z.boolean(),
  counted: z.boolean(),
  canPlan: z.boolean(),
  lots: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      word: z.string(),
      onHandLb: z.number(),
      aWeekLb: z.number(),
      days: z.number(),
      runsOutOn: Day.nullable(),
      orderBy: Day.nullable(),
      orderIn: z.number().nullable(),
      state: z.enum(["fine", "soon", "now", "late"]),
      isLast: z.boolean(),
      bags: z.number(),
      bagLb: z.number(),
      suggestLb: z.number(),
      suggestCents: Cents,
      centsPerLb: Cents.nullable(),
      worth: Cents,
      countedOn: Day.nullable(),
    }),
  ),
  /** Lots that nobody has bought or counted yet. */
  unknown: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
  pounds: z.number(),
  worth: Cents,
  firstToRunOut: z.string().nullable(),
  safetyDays: z.number(),
  orders: z.array(GreenOrder),
  /** Here, and nobody has said what it cost. */
  withoutPrice: z.array(
    z.object({
      id: z.string(),
      lotId: z.string(),
      word: z.string(),
      pounds: z.number(),
      arrivedOn: Day,
      /** Who unloaded it: a first name, or the place of a tablet. */
      by: z.string().nullable(),
    }),
  ),
  waiting: z.array(
    z.object({
      id: z.string(),
      lotId: z.string(),
      word: z.string(),
      pounds: z.number(),
      expectedOn: Day.nullable(),
      late: z.boolean(),
    }),
  ),
  ending: z.array(
    z.object({
      lotId: z.string(),
      word: z.string(),
      onHandLb: z.number(),
      aWeekLb: z.number(),
      endsOn: Day,
      lastRoast: Day.nullable(),
      coffees: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          pageSays: Day.nullable(),
        }),
      ),
    }),
  ),
});
export type GreenPage = z.infer<typeof GreenPage>;
export const GreenOrderPage = z.object({
  title: z.string(),
  supplier: z
    .object({
      id: z.string(),
      name: z.string(),
      email: z.string().nullable(),
      leadDays: z.number(),
      payWhen: z.enum(["on_order", "on_arrival", "net_15", "net_30"]),
    })
    .nullable(),
  lines: z.array(
    z.object({
      lotId: z.string(),
      name: z.string(),
      word: z.string(),
      bags: z.number(),
      suggested: z.number(),
      bagLb: z.number(),
      pounds: z.number(),
      centsPerLb: Cents.nullable(),
      cents: Cents,
      aWeekLb: z.number(),
      lastsUntil: Day.nullable(),
      oneLess: Day.nullable(),
      boughtOn: Day.nullable(),
      safetyDays: z.number(),
    }),
  ),
  cents: Cents,
  by: Day,
  arrives: Day,
  coverWeeks: z.number(),
  /** The lowest day of the bank with this order in it. Null: nobody typed a balance. */
  bank: z
    .object({
      lowestOn: Day,
      lowest: Cents,
      floor: Cents,
    })
    .nullable(),
  mail: z.object({
    subject: z.string(),
    text: z.string(),
  }),
  isOrdered: z.boolean(),
});
export type GreenOrderPage = z.infer<typeof GreenOrderPage>;
export const LotPage = z.object({
  id: z.string(),
  name: z.string(),
  word: z.string(),
  code: z.string().nullable(),
  harvest: z.string().nullable(),
  supplier: z
    .object({
      id: z.string(),
      name: z.string(),
    })
    .nullable(),
  suppliers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      contact: z.string().nullable(),
      email: z.string().nullable(),
      leadDays: z.number(),
      payWhen: z.enum(["on_order", "on_arrival", "net_15", "net_30"]),
    }),
  ),
  bagLb: z.number(),
  safetyDays: z.number(),
  isLast: z.boolean(),
  closed: z.boolean(),
  onHandLb: z.number().nullable(),
  countedOn: Day.nullable(),
  aWeekLb: z.number().nullable(),
  lastsUntil: Day.nullable(),
  orderBy: Day.nullable(),
  centsPerLb: Cents.nullable(),
  prices: z.array(
    z.object({
      /** The delivery, for whoever corrects it. */
      id: z.string(),
      on: Day,
      pounds: z.number(),
      centsPerLb: Cents,
    }),
  ),
  /** What the last change of the price means for one small bag. */
  bagChange: z
    .object({
      coffee: z.string(),
      month: z.string(),
      cents: Cents,
    })
    .nullable(),
  trail: z
    .object({
      boughtOn: Day,
      boughtLb: z.number(),
      supplier: z.string().nullable(),
      bags: z.number(),
      beforeLb: z.number(),
      usedLb: z.number(),
      batches: z.number(),
      countedOn: Day.nullable(),
      countedLb: z.number().nullable(),
      booksLb: z.number().nullable(),
      nowLb: z.number(),
    })
    .nullable(),
  into: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      shareBps: z.number(),
      aWeekLb: z.number(),
      left: Cents.nullable(),
    }),
  ),
});
export type LotPage = z.infer<typeof LotPage>;
export const CountPage = z.object({
  lots: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      booksLb: z.number().nullable(),
      countedOn: Day.nullable(),
    }),
  ),
});
export type CountPage = z.infer<typeof CountPage>;
export const ArrivedPage = z.object({
  today: Day,
  lots: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      word: z.string(),
      supplierId: z.string().nullable(),
      bagLb: z.number(),
      code: z.string().nullable(),
      centsPerLb: Cents.nullable(),
      waits: z
        .object({
          id: z.string(),
          pounds: z.number(),
          /** null: nobody has ever said what this one costs. */
          centsPerLb: Cents.nullable(),
          expectedOn: Day.nullable(),
          /** It is here already, and only its price is missing. */
          arrivedOn: Day.nullable(),
          by: z.string().nullable(),
        })
        .nullable(),
      bag: z
        .object({
          coffee: z.string(),
          left: Cents.nullable(),
          /** Green for one small bag. A new price times this is what changes. */
          greenLb: z.number(),
        })
        .nullable(),
    }),
  ),
  suppliers: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
});
export type ArrivedPage = z.infer<typeof ArrivedPage>;
export const LogPage = z.object({
  coffees: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      word: z.string(),
      batches: z.number(),
    }),
  ),
  coffee: z
    .object({
      id: z.string(),
      name: z.string(),
      word: z.string(),
    })
    .nullable(),
  range: LossRange.nullable(),
  needsBatches: z.number(),
  dots: z.array(
    z.object({
      id: z.string(),
      on: Day,
      greenLb: z.number(),
      roastedLb: z.number(),
      lossBps: z.number(),
      odd: z.boolean(),
    }),
  ),
  oddCount: z.number(),
  worst: z
    .object({
      id: z.string(),
      on: Day,
      note: z.string().nullable(),
      shortLb: z.number(),
      bags: z.number(),
      almostOne: z.boolean(),
      cents: Cents.nullable(),
    })
    .nullable(),
  batches: z.array(
    z.object({
      id: z.string(),
      on: Day,
      at: z.number(),
      coffee: z.string(),
      greenLb: z.number(),
      roastedLb: z.number(),
      lossBps: z.number(),
      note: z.string().nullable(),
      coffeeId: z.string(),
      number: z.number(),
      /** Why it lost so much. got_away: none of it is packed. */
      because: z.enum(["darker", "scale", "got_away"]).nullable(),
      /** Somebody has weighed it again. */
      isCorrected: z.boolean(),
    }),
  ),
});
export type LogPage = z.infer<typeof LogPage>;
export const WeighPage = z.object({
  today: Day,
  roast: z
    .object({
      id: z.string(),
      on: Day,
    })
    .nullable(),
  coffees: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      inRoast: z.boolean(),
      next: z.number(),
      of: z.number().nullable(),
      range: LossRange.nullable(),
      usualBps: z.number(),
    }),
  ),
});
export type WeighPage = z.infer<typeof WeighPage>;
const Pounds = z.number().positive().max(100_000);
const Maybe = z.string().trim().max(500).nullable();
export const getGreen = endpoint({
  id: "getGreen",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green",
  door: "numbers",
  what: "How long each green coffee lasts, and what to order next.",
  params: shop,
  answer: GreenPage,
});
export const getGreenOrder = endpoint({
  id: "getGreenOrder",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/order",
  door: "numbers",
  what: "One order to one importer, with the text for the email.",
  params: shop,
  query: z.object({
    supplier: z.uuid().optional(),
    lot: z.uuid().optional(),
    /** "lot:3,lot:2": another number of bags. */
    bags: z.string().max(600).optional(),
  }),
  answer: GreenOrderPage,
});
export const greenOrdered = endpoint({
  id: "greenOrdered",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/green/orders",
  door: "manager",
  what: "“I ordered it.” From now on it is on its way.",
  params: shop,
  body: z.object({
    lines: z
      .array(z.object({ lotId: z.uuid(), bags: z.number().int().min(1).max(200) }))
      .min(1)
      .max(20),
    arrives: Day,
  }),
  answer: Done,
  once: true,
});
export const greenNotComing = endpoint({
  id: "greenNotComing",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/green/orders/:id",
  door: "manager",
  what: "An order that never came, or was called off.",
  params: byId,
  answer: Done,
});
export const getArrived = endpoint({
  id: "getArrived",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/arrived",
  door: "manager",
  what: "What the form “Green arrived” knows already.",
  params: shop,
  answer: ArrivedPage,
});
export const greenArrived = endpoint({
  id: "greenArrived",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/green/arrived",
  door: "manager",
  what: "Green stands in the shop. The delivery is a part of the price of each pound.",
  params: shop,
  body: z.object({
    purchaseId: z.uuid().nullable(),
    lotId: z.uuid().nullable(),
    name: Short.optional(),
    supplierId: z.uuid().nullable(),
    supplierName: z.string().trim().max(120).optional(),
    pounds: Pounds,
    centsPerLb: Money.min(1).max(100_000),
    deliveryCents: Money,
    on: Day,
    code: z.string().trim().max(60).nullable(),
    receiptId: z.uuid().nullable(),
    paid: z.boolean(),
  }),
  answer: z.object({ lotId: z.string(), centsPerLb: Cents }),
  once: true,
});
export const getGreenCount = endpoint({
  id: "getGreenCount",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/count",
  door: "member",
  what: "The shelf by the books, to count it. Staff see the names only.",
  params: shop,
  answer: CountPage,
});
export const countGreen = endpoint({
  id: "countGreen",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/green/count",
  door: "staff",
  evenOld: true,
  what: "What is really on the shelf. After this every plan is right again.",
  params: shop,
  body: z.object({
    counts: z
      .array(z.object({ lotId: z.uuid(), pounds: z.number().min(0).max(100_000) }))
      .min(1)
      .max(200),
  }),
  answer: Done,
});
export const getLot = endpoint({
  id: "getLot",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/green/lots/:id",
  door: "numbers",
  what: "One green coffee: what is there, what it cost, where it went.",
  params: byId,
  answer: LotPage,
});
export const saveLot = endpoint({
  id: "saveLot",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/green/lots/:id",
  door: "manager",
  what: "The size of its bags, the days to spare, who sells it, and “there is no more of it”.",
  params: byId,
  body: z.object({
    name: Short,
    code: z.string().trim().max(60).nullable(),
    harvest: z.string().trim().max(60).nullable(),
    bagLb: z.number().positive().max(2000),
    safetyDays: z.number().int().min(0).max(60),
    isLast: z.boolean(),
    closed: z.boolean(),
    supplier: z
      .object({
        id: z.uuid().nullable(),
        name: Short,
        contact: z.string().trim().max(80).nullable(),
        email: z.string().trim().toLowerCase().pipe(z.email().max(200)).nullable(),
        leadDays: z.number().int().min(0).max(120),
        payWhen: z.enum(["on_order", "on_arrival", "net_15", "net_30"]),
      })
      .nullable(),
  }),
  answer: Done,
});
export const getRoastLog = endpoint({
  id: "getRoastLog",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/batches",
  door: "member",
  what: "Every batch: green in, roasted out, and the one that lost too much.",
  params: shop,
  query: z.object({ coffee: z.uuid().optional() }),
  answer: LogPage,
});
export const getScale = endpoint({
  id: "getScale",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/batches/next",
  door: "staff",
  what: "What can be put on the scale today, with the number of its next batch.",
  params: shop,
  answer: WeighPage,
});
export const weighBatch = endpoint({
  id: "weighBatch",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/batches",
  door: "staff",
  evenOld: true,
  what: "Green in, roasted out. Says at once if it lost too much.",
  params: shop,
  body: z.object({
    coffeeId: z.uuid(),
    roastId: z.uuid().nullable(),
    number: z.number().int().min(1).max(500),
    greenLb: Pounds.max(5000),
    roastedLb: Pounds.max(5000),
    note: Maybe,
  }),
  answer: z.object({ id: z.string(), lossBps: z.number(), tooMuch: z.boolean() }),
});
export const noteBatch = endpoint({
  id: "noteBatch",
  method: "PATCH",
  path: "/v1/roaster/:shop/numbers/batches/:id",
  door: "staff",
  evenOld: true,
  what: "Why this batch was different.",
  params: byId,
  body: z.object({ note: z.string().trim().min(1).max(500) }),
  answer: Done,
});
