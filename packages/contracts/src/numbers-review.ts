import { z } from "zod";
import { Cents, Day, Done, Moment, Photo } from "./common";
import { endpoint } from "./endpoint";
import { byId, Id, Money, Month, shop } from "./fields";
import { CostKind, OwnPlace, StartPage, WentLine } from "./numbers";

// The owner's numbers: the review of a week, a month and a coffee, the goal, and who reads along (Web 15).

export const NoteAbout = z.enum(["weather", "price", "event", "holiday", "broken", "other"]);
export type NoteAbout = z.infer<typeof NoteAbout>;
export const SalesPlace = z.enum(["eightblocks", "website", "counter", "wholesale"]);
export type SalesPlace = z.infer<typeof SalesPlace>;
/** What a week had that the numbers do not know. */
export const WeekNote = z.object({
  id: z.string(),
  on: Day,
  about: NoteAbout,
  body: z.string(),
  everyYear: z.boolean(),
});
export type WeekNote = z.infer<typeof WeekNote>;
/** One of the three things for this week, with everything its sentence needs. */
export const NumbersStep = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("order_green"),
    supplierId: z.string().nullable(),
    supplier: z.string().nullable(),
    lots: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        bags: z.number(),
      }),
    ),
    runsOutOn: Day.nullable(),
    leadDays: z.number(),
    cents: Cents,
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    from: Day,
    until: Day,
    cents: Cents,
    gaps: z.array(z.object({ place: OwnPlace, days: z.number() })),
    kind: z.literal("sales_tax"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    from: Day,
    until: Day,
    cents: Cents,
    kind: z.literal("income_tax"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    town: z.string(),
    rateBps: z.number(),
    from: Day,
    kind: z.literal("tax_rate"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    kind: z.literal("license"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    kind: z.literal("page_date"),
    coffeeId: z.string(),
    name: z.string(),
    pageSays: Day.nullable(),
    endsOn: Day,
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    on: Day,
    cents: Cents,
    floor: Cents,
    kind: z.literal("cash_tight"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    costId: z.string(),
    name: z.string(),
    cents: Cents,
    on: Day,
    kind: z.literal("renewal"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    what: z.string(),
    on: Day,
    kind: z.literal("season"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    name: z.string(),
    coffeeId: z.string(),
    on: Day,
    lossBps: z.number(),
    usualBps: z.number(),
    kind: z.literal("batch_loss"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    problem: z.string(),
    count: z.number(),
    kind: z.literal("problem_pattern"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    count: z.number(),
    kind: z.literal("quiet_regulars"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    name: z.string(),
    coffeeId: z.string(),
    shareBps: z.number(),
    /** Of a hundred bags. */
    canLose: z.number().nullable(),
    kind: z.literal("raise_price"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    kind: z.literal("menu_order"),
    names: z.array(z.string()),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    name: z.string(),
    coffeeId: z.string(),
    hasSize: z.boolean(),
    kind: z.literal("two_pound"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    share: z.number(),
    kind: z.literal("coffee_set"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    costId: z.string(),
    name: z.string(),
    cents: Cents,
    usual: Cents,
    on: Day,
    kind: z.literal("bill_jumped"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
  z.object({
    name: z.string().nullable(),
    guess: z.enum(["shop", "loss", "mix"]),
    coffeeId: z.string().nullable(),
    kind: z.literal("make_it_exact"),
    about: z.string(),
    due: Day.nullable(),
    worthCents: Cents.nullable(),
  }),
]);
export type NumbersStep = z.infer<typeof NumbersStep>;
export const WeekPage = z.object({
  from: Day,
  until: Day,
  isLast: z.boolean(),
  older: Day.nullable(),
  newer: Day.nullable(),
  title: z.string(),
  /** Under four weeks nobody knows yet what is usual. */
  weeksSoFar: z.number(),
  kept: Cents,
  keptBps: z.number(),
  sales: Cents,
  complete: z.boolean(),
  about: z.boolean(),
  missing: z.array(
    z.object({
      place: z.enum(["website", "counter", "wholesale", "drinks"]),
      lastDay: Day.nullable(),
    }),
  ),
  bars: z.array(
    z.object({
      from: Day,
      until: Day,
      sales: Cents,
      kept: Cents,
      keptBps: z.number(),
      complete: z.boolean(),
    }),
  ),
  average: Cents.nullable(),
  changed: z
    .object({
      dollars: z.number(),
      parts: z.array(
        z.object({
          what: z.enum([
            "eightblocks",
            "website",
            "counter",
            "wholesale",
            "drinks",
            "shop",
            "not_sold",
            "one_offs",
          ]),
          /** Whole dollars. Positive: more was kept. */
          dollars: z.number(),
        }),
      ),
    })
    .nullable(),
  notes: z.array(WeekNote),
  steps: z.array(NumbersStep),
  /** Answered today: one can still take it back. */
  answered: z.array(NumbersStep),
  went: z.array(WentLine),
  bags: z.number(),
  wholesaleBags: z.number(),
  greenLb: z.number(),
  drinksSales: Cents,
  drinksCostBps: z.number(),
  oneOffs: z.array(
    z.object({
      paidTo: z.string(),
      note: z.string().nullable(),
      category: CostKind,
      cents: Cents,
    }),
  ),
  paid: z
    .object({
      /** What the bags left, added up from Monday on. */
      upTo: z.array(Cents),
      /** The shop and what was paid once in this week. */
      need: Cents,
      /** 0 is Monday. Null: this week did not pay for the shop. */
      day: z.number().nullable(),
    })
    .nullable(),
  yearBefore: Cents.nullable(),
  best: z
    .object({
      from: Day,
      until: Day,
      kept: Cents,
    })
    .nullable(),
  goal: z
    .object({
      cents: Cents,
      by: Day,
    })
    .nullable(),
  /** Only for a week that cost money. */
  loss: z
    .object({
      movedRoast: z.boolean(),
      moreBags: z.number().nullable(),
      leftPerBag: Cents.nullable(),
      moreADay: z.number().nullable(),
    })
    .nullable(),
  aside: Cents.nullable(),
  /** What the review said when it was written, if a number came in later. */
  saidBefore: z
    .object({
      kept: Cents,
      at: z.string(),
    })
    .nullable(),
});
export type WeekPage = z.infer<typeof WeekPage>;
export const HowPage = z.object({
  from: Day,
  until: Day,
  isLast: z.boolean(),
  places: z.array(
    z.object({
      place: SalesPlace,
      how: z.enum(["live", "file", "typed", "missing"]),
      cents: Cents,
      orders: z.number(),
      upTo: Day.nullable(),
    }),
  ),
  beans: Cents,
  greenLb: z.number(),
  roastedLb: z.number(),
  packaging: Cents,
  sizes: z.array(
    z.object({
      label: z.string(),
      cents: Cents,
    }),
  ),
  fees: Cents,
  rates: z.object({
    counter: z.object({
      rateBps: z.number(),
      fixedCents: Cents,
    }),
    website: z.object({
      rateBps: z.number(),
      fixedCents: Cents,
    }),
  }),
  postage: Cents,
  boxCents: Cents,
  freePostageCents: Cents,
  notSold: Cents,
  drinks: Cents,
  shop: Cents,
  oneOffs: Cents,
  kept: Cents,
  lastMonth: z
    .object({
      month: z.string(),
      boughtLb: z.number(),
      usedLb: z.number(),
    })
    .nullable(),
});
export type HowPage = z.infer<typeof HowPage>;
export const MonthPage = z.object({
  month: z.string(),
  older: z.string().nullable(),
  newer: z.string().nullable(),
  title: z.string(),
  kept: Cents,
  complete: z.boolean(),
  isBest: z.boolean(),
  bars: z.array(
    z.object({
      month: z.string(),
      sales: Cents,
      kept: Cents,
      keptBps: z.number(),
      isSame: z.boolean(),
    }),
  ),
  now: z.object({
    sales: z.number(),
    bags: z.number(),
    left: z.number(),
    shop: z.number(),
    oneOffs: z.number(),
    kept: z.number(),
  }),
  before: z
    .object({
      sales: z.number(),
      bags: z.number(),
      left: z.number(),
      shop: z.number(),
      oneOffs: z.number(),
      kept: z.number(),
    })
    .nullable(),
  best: z
    .object({
      name: z.string(),
      leftAWeek: Cents,
    })
    .nullable(),
  note: z.object({
    wentWell: z.string().nullable(),
    toChange: z.string().nullable(),
  }),
  noteBefore: z
    .object({
      month: z.string(),
      wentWell: z.string().nullable(),
      toChange: z.string().nullable(),
    })
    .nullable(),
  /** The day on which the two notes come back. */
  comesBackOn: Day,
  running: z
    .object({
      month: z.string(),
      cents: Cents,
      days: z.number(),
    })
    .nullable(),
  goal: Cents.nullable(),
  goalDays: z.number(),
});
export type MonthPage = z.infer<typeof MonthPage>;
export const SalesPage = z.object({
  from: Day,
  until: Day,
  weeks: z.union([z.literal(13), z.literal(26), z.literal(52)]),
  /** So many weeks we know. A longer time cannot be chosen yet. */
  known: z.number(),
  title: z.string(),
  rows: z.array(
    z.object({
      from: Day,
      until: Day,
      places: z.array(
        z.object({
          place: SalesPlace,
          cents: Cents,
        }),
      ),
      cents: Cents,
      before: Cents.nullable(),
      complete: z.boolean(),
    }),
  ),
  marks: z.array(WeekNote),
  places: z.array(
    z.object({
      place: SalesPlace,
      cents: Cents,
      shareBps: z.number(),
      bags: z.number(),
      left: Cents,
      leftBps: z.number(),
      before: Cents.nullable(),
      changePercent: z.number().nullable(),
    }),
  ),
  wholesaleBagLb: z.number(),
  hours: z
    .object({
      hours: z.array(z.number()),
      rows: z.array(
        z.object({
          weekday: z.number(),
          bags: z.array(z.number()),
        }),
      ),
      /** The days that carry the counter: together at least half of it. */
      strongest: z.array(z.number()),
      strongestShare: z.number(),
      twoPeople: z
        .object({
          weekday: z.number(),
          from: z.number(),
          until: z.number(),
        })
        .nullable(),
      quietest: z.number().nullable(),
    })
    .nullable(),
  coffees: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        cents: Cents,
      }),
    )
    .nullable(),
});
export type SalesPage = z.infer<typeof SalesPage>;
export const CoffeeNumbers = z.object({
  id: z.string(),
  name: z.string(),
  word: z.string(),
  photo: Photo.nullable(),
  title: z.string(),
  left: Cents,
  weeks: z.number(),
  bars: z.array(
    z.object({
      from: Day,
      until: Day,
      bags: z.number(),
    }),
  ),
  bags: z.number(),
  sales: Cents,
  lossBps: z.number(),
  lossFrom: z.enum(["typed", "usual", "weighed"]),
  taste: z
    .object({
      answers: z.number(),
      again: z.number(),
      tooLight: z.number(),
      tooSour: z.number(),
      tooBitter: z.number(),
      tooDark: z.number(),
      tastedOld: z.number(),
    })
    .nullable(),
  green: z
    .union([
      z.object({
        lotId: z.string(),
        pounds: z.number(),
        until: Day.nullable(),
      }),
      z.object({
        lotId: z.null(),
        pounds: z.number(),
        until: Day.nullable(),
      }),
    ])
    .nullable(),
  size: z
    .object({
      label: z.string(),
      price: Cents,
    })
    .nullable(),
  leaves: z.array(
    z.object({
      place: z.enum(["eightblocks", "website", "counter"]),
      left: Cents,
    }),
  ),
  tryPrice: z
    .object({
      price: Cents,
      canLose: z.number().nullable(),
    })
    .nullable(),
  tryBig: z
    .object({
      label: z.string(),
      left: Cents.nullable(),
      webOneIn: z.number().nullable(),
      here: z.number(),
    })
    .nullable(),
  /** One number a week does not say which coffees were in it, so what was sold at these places is missing here. */
  missingFrom: z.array(OwnPlace),
  wholesale: z.number(),
});
export type CoffeeNumbers = z.infer<typeof CoffeeNumbers>;
export const BagsPage = z.object({
  title: z.string(),
  coffees: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      word: z.string(),
      size: z.string(),
      ways: z.array(
        z.object({
          price: Cents,
          beans: Cents,
          packaging: Cents,
          card: Cents,
          commission: Cents,
          postage: Cents,
          left: Cents,
          leftBps: z.number(),
          way: z.enum(["website", "counter", "here_own", "here_again", "here_first"]),
        }),
      ),
      lossBps: z.number(),
      lossFrom: z.enum(["typed", "usual", "weighed"]),
      greenLb: z.number(),
      greenPerLb: Cents.nullable(),
      perPound: z.object({
        counter: Cents,
        website: Cents,
        eightblocks: Cents,
        wholesale: Cents.nullable(),
      }),
    }),
  ),
  /** Coffees of the page without a price of green. */
  unknown: z.array(z.string()),
  againBps: z.number(),
  firstBps: z.number(),
  isPartner: z.boolean(),
  wholesaleBagLb: z.number(),
  sellsWholesale: z.boolean(),
  usual: z
    .object({
      shop: Cents,
      wholesaleLeft: Cents,
      wholesaleBags: z.number(),
      toEarn: Cents,
      leftPerBag: Cents,
      bagsForShop: z.number().nullable(),
      bags: z.number(),
      weeks: z.number(),
    })
    .nullable(),
  /** The two coffees that could do more, and one that comes in one size only. */
  tips: z.object({
    ask: z
      .object({
        coffeeId: z.string(),
        name: z.string(),
        centsOfDollar: z.number(),
        canLose: z.number().nullable(),
      })
      .nullable(),
    show: z
      .object({
        names: z.array(z.string()),
        ending: z
          .object({
            name: z.string(),
            on: Day.nullable(),
          })
          .nullable(),
      })
      .nullable(),
    bigger: z
      .object({
        names: z.array(z.string()),
        example: z
          .object({
            name: z.string(),
            label: z.string(),
            left: Cents,
          })
          .nullable(),
      })
      .nullable(),
  }),
});
export type BagsPage = z.infer<typeof BagsPage>;
export const GoalPage = z.object({
  title: z.string(),
  goal: z
    .object({
      cents: Cents,
      by: Day,
    })
    .nullable(),
  now: Cents.nullable(),
  gap: Cents.nullable(),
  points: z.array(
    z.object({
      until: Day,
      kept: Cents,
    }),
  ),
  hasDecember: z.boolean(),
  leftPerBag: Cents.nullable(),
  ways: z
    .object({
      bags: z.number(),
      bagsADay: z.number(),
      openDays: z.number(),
      dollarBrings: Cents,
      bagsWithDollar: z.number(),
      cafe: z
        .object({
          name: z.string(),
          bagLb: z.number(),
          leaves: Cents,
          cafes: z.number(),
        })
        .nullable(),
    })
    .nullable(),
});
export type GoalPage = z.infer<typeof GoalPage>;
/** Everything a review can ask an owner to do. The same names as `STEPS` in core. */
export const StepKind = z.enum([
  "order_green",
  "sales_tax",
  "income_tax",
  "tax_rate",
  "license",
  "page_date",
  "cash_tight",
  "renewal",
  "season",
  "batch_loss",
  "problem_pattern",
  "quiet_regulars",
  "raise_price",
  "menu_order",
  "two_pound",
  "coffee_set",
  "bill_jumped",
  "make_it_exact",
]);
export const getWeek = endpoint({
  id: "getWeek",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/week",
  door: "numbers",
  what: "What was kept in a week, where the money went, and three things to do.",
  params: shop,
  query: z.object({ week: Day.optional() }),
  answer: z.object({ start: StartPage, page: WeekPage.nullable() }),
});
export const WeekSoFar = z.object({
  today: Day,
  /** Monday. */
  since: Day,
  /** false: they have told us nothing of their own yet. */
  isStarted: z.boolean(),
  /** Everything that we know already. */
  cents: Cents,
  /** More than in the week before, until the same minute. null: nobody can compare it. */
  more: Cents.nullable(),
  /** Their register and their website count as of then. null: none is connected. */
  asOf: Moment.nullable(),
  /** The one that does not let us in anymore, or does not answer. `sourceTrouble` in the words says what to do about it. */
  trouble: z
    .object({
      source: z.enum(["shopify", "square"]),
      why: z.enum(["silent", "signed_out", "left"]),
      since: Moment,
    })
    .nullable(),
  places: z.array(
    z.object({
      place: z.enum(["eightblocks", "website", "counter", "wholesale"]),
      /** null: it comes with the numbers of Monday. */
      cents: Cents.nullable(),
    }),
  ),
  drinks: Cents.nullable(),
  days: z.array(z.object({ on: Day, cents: Cents.nullable(), before: Cents })),
  lastWeek: z.object({ monday: Day, kept: Cents.nullable() }).nullable(),
  /** The lowest day of the bank in the weeks ahead. */
  lowest: z.object({ on: Day, cents: Cents }).nullable(),
  costs: z.object({ month: z.string(), cents: Cents }).nullable(),
  /** What a bag leaves, from the worst to the best. */
  bags: z.object({ from: Cents, until: Cents }).nullable(),
  payout: z.object({ on: Day, cents: Cents }).nullable(),
  /** Papers that wait for a yes. */
  papers: z.number(),
});
export type WeekSoFar = z.infer<typeof WeekSoFar>;
export const getWeekSoFar = endpoint({
  id: "getWeekSoFar",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/so-far",
  door: "numbers",
  what: "What was sold since Monday, place by place, and whether that is more than a week ago at the same time.",
  params: shop,
  answer: WeekSoFar,
});
export const getSharedWeek = endpoint({
  id: "getSharedWeek",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/shared-week",
  door: "member",
  what: "The last review as it was written, for somebody on the team whom the owner lets see it.",
  params: shop,
  answer: z.object({ page: WeekPage.nullable(), prepared: Day.nullable() }),
});
export const getHow = endpoint({
  id: "getHow",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/how",
  door: "numbers",
  what: "A week line by line, and where each number comes from.",
  params: shop,
  query: z.object({ week: Day.optional() }),
  answer: HowPage,
});
export const getMonth = endpoint({
  id: "getMonth",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/month",
  door: "numbers",
  what: "A month against the same one a year before.",
  params: shop,
  query: z.object({ month: Month.optional() }),
  answer: z.object({ page: MonthPage.nullable() }),
});
export const getSales = endpoint({
  id: "getSales",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/sales",
  door: "numbers",
  what: "What was sold, by place, coffee, day and hour.",
  params: shop,
  query: z.object({ weeks: z.enum(["13", "26", "52"]).optional() }),
  answer: z.object({ page: SalesPage.nullable() }),
});
export const getCoffeeNumbers = endpoint({
  id: "getCoffeeNumbers",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/coffees/:id",
  door: "numbers",
  what: "One coffee: what it leaves in a week, at which place, and what people say.",
  params: byId,
  answer: CoffeeNumbers,
});
export const getBags = endpoint({
  id: "getBags",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/bags",
  door: "numbers",
  what: "What each bag leaves, and how many pay for the shop.",
  params: shop,
  answer: BagsPage,
});
export const getGoal = endpoint({
  id: "getGoal",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/goal",
  door: "numbers",
  what: "The number to reach, and three ways to it.",
  params: shop,
  answer: GoalPage,
});
export const setGoal = endpoint({
  id: "setGoal",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/goal",
  door: "manager",
  what: "Sets the goal, or ends it.",
  params: shop,
  body: z.object({ goal: z.object({ cents: Money.min(100), by: Day }).nullable() }),
  answer: Done,
});
export const answerStep = endpoint({
  id: "answerStep",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/steps",
  door: "manager",
  what: "“I did it”, “Not now”, or taking that back.",
  params: shop,
  body: z.object({
    kind: StepKind,
    about: z.string().max(120),
    answer: z.enum(["done", "not_now"]).nullable(),
    showAgainOn: Day.nullable().optional(),
  }),
  answer: Done,
});
export const saveWeekNote = endpoint({
  id: "saveWeekNote",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/notes",
  door: "manager",
  what: "A note that explains a bump next year. With an id it is changed.",
  params: shop,
  body: z.object({
    id: z.uuid().nullable(),
    on: Day,
    about: NoteAbout,
    body: z.string().trim().min(1).max(500),
    everyYear: z.boolean(),
  }),
  answer: Id,
});
export const deleteWeekNote = endpoint({
  id: "deleteWeekNote",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/notes/:id",
  door: "manager",
  what: "Takes a note away.",
  params: byId,
  answer: Done,
});
export const saveMonthNote = endpoint({
  id: "saveMonthNote",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/month-notes/:month",
  door: "manager",
  what: "What went well in a month, and what to change. Both come back in the next one.",
  params: shop.extend({ month: Month }),
  body: z.object({
    wentWell: z.string().trim().max(1000).nullable(),
    toChange: z.string().trim().max(1000).nullable(),
  }),
  answer: Done,
});
export const listReaders = endpoint({
  id: "listReaders",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/readers",
  door: "manager",
  what: "Who else may read the numbers, to send them a link.",
  params: shop,
  answer: z.object({
    people: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        role: z.enum(["owner", "manager", "staff", "accountant"]),
      }),
    ),
  }),
});
export const shareNumbers = endpoint({
  id: "shareNumbers",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/share",
  door: "manager",
  what: "An email with a link to a week, a month or a year. It holds no amount.",
  params: shop,
  body: z.object({
    what: z.enum(["week", "month", "year"]),
    key: z.string().max(10),
    to: z.string().max(80),
  }),
  answer: Done,
  once: true,
});
