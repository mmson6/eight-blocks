import { z } from "zod";
import { Cents, Day, Photo } from "./common";

// What each page of the owner's numbers says (Web 15 to 18 and 9.3). The API checks every answer with these, so nothing
// leaves that is not named here. The amounts come from `packages/core/src/business`; no page works one out.

/** What a payment is for. The same list as in core, and in the database. */
export const CostKind = z.enum([
  "sales_tax",
  "income_tax",
  "license",
  "other",
  "green",
  "bags_labels",
  "postage",
  "rent",
  "wages",
  "power_gas",
  "repairs",
  "software",
  "phone_internet",
  "cleaning",
  "accountant",
  "insurance",
  "equipment",
  "marketing",
  "loan_interest",
  "loan_payback",
  "owner_pay",
]);
export type CostKind = z.infer<typeof CostKind>;

/** The same, with what nobody types: card fees and commission, and postage that the shop paid itself. */
export const PaidFor = z.enum([...CostKind.options, "fees", "postage_own"]);
export type PaidFor = z.infer<typeof PaidFor>;

export const NoteAbout = z.enum(["weather", "price", "event", "holiday", "broken", "other"]);
export type NoteAbout = z.infer<typeof NoteAbout>;

export const SalesSource = z.enum(["shopify", "square", "squarespace", "wix", "woocommerce", "csv"]);
export type SalesSource = z.infer<typeof SalesSource>;

/** Their own places. */
export const OwnPlace = z.enum(["website", "counter", "wholesale"]);
export type OwnPlace = z.infer<typeof OwnPlace>;

export const SalesPlace = z.enum(["eightblocks", "website", "counter", "wholesale"]);
export type SalesPlace = z.infer<typeof SalesPlace>;

/** What a coffee usually loses in the roaster, in basis points. */
export const LossRange = z.object({
  lowBps: z.number(),
  highBps: z.number(),
  usualBps: z.number(),
});
export type LossRange = z.infer<typeof LossRange>;

/** What a week had that the numbers do not know. */
export const WeekNote = z.object({
  id: z.string(),
  on: Day,
  about: NoteAbout,
  body: z.string(),
  everyYear: z.boolean(),
});
export type WeekNote = z.infer<typeof WeekNote>;

/** Where the money of a week went. */
export const WentLine = z.object({
  what: z.enum([
    "drinks",
    "shop",
    "postage",
    "not_sold",
    "one_offs",
    "sales",
    "beans",
    "packaging",
    "fees",
    "kept",
  ]),
  /** Whole dollars, never below zero, except for what was kept. */
  dollars: z.number(),
});
export type WentLine = z.infer<typeof WentLine>;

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
    gaps: z.number(),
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

export const GreenOrderLine = z.object({
  lotId: z.string(),
  word: z.string(),
  name: z.string(),
  bags: z.number(),
  bagLb: z.number(),
  pounds: z.number(),
  cents: Cents,
});
export type GreenOrderLine = z.infer<typeof GreenOrderLine>;

/** What goes together to one importer. */
export const GreenOrder = z.object({
  by: Day,
  arrives: Day,
  supplierId: z.string().nullable(),
  supplier: z.string().nullable(),
  lines: z.array(GreenOrderLine),
  cents: Cents,
});
export type GreenOrder = z.infer<typeof GreenOrder>;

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

/** Cents of each dollar of a month. */
export const OfADollar = z.object({
  month: z.string(),
  kept: z.number(),
  beans: z.number(),
  bag: z.number(),
  shop: z.number(),
  oneOffs: Cents,
  shopCents: Cents,
});
export type OfADollar = z.infer<typeof OfADollar>;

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

export const CustomersPage = z.object({
  title: z.string(),
  hasFile: z.boolean(),
  known: z.number(),
  inYear: z.number(),
  inEightWeeks: z.number(),
  newInEightWeeks: z.number(),
  newFromEightBlocks: z.number(),
  spentInYear: Cents.nullable(),
  weeks: z.array(z.number()),
  curves: z.array(
    z.object({
      by: z.enum(["eightblocks", "website", "card"]),
      people: z.number(),
      points: z.array(z.number().nullable()),
    }),
  ),
  keeps: z.array(
    z.object({
      by: z.enum(["two_coffees", "big_bag_first", "follows", "one_coffee"]),
      percent: z.number(),
      people: z.number(),
    }),
  ),
  /** All of them. The list below holds the twelve who bought the most. */
  quietCount: z.number(),
  quiet: z.array(
    z.object({
      person: z.string(),
      name: z.string(),
      mayWrite: z.boolean(),
      everyWeeks: z.number(),
      lastOn: Day,
      coffee: z.string().nullable(),
      size: z.string().nullable(),
      quantity: z.number(),
      bags: z.number(),
    }),
  ),
});
export type CustomersPage = z.infer<typeof CustomersPage>;

export const HerePage = z.object({
  from: Day,
  until: Day,
  title: z.string(),
  sales: Cents,
  orders: z.number(),
  commission: Cents,
  commissionBps: z.number(),
  left: Cents,
  hasCosts: z.boolean(),
  newPeople: z.number(),
  cameAgain: z.number(),
  byKind: z.object({
    own: z.number(),
    first: z.number(),
    again: z.number(),
  }),
  /** What these new people may bring in a year, if they buy as often as the others. Null: too few to say. */
  inYear: Cents.nullable(),
  coffees: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      bags: z.number(),
      cents: Cents,
      taste: z
        .object({
          again: z.number(),
          answers: z.number(),
        })
        .nullable(),
    }),
  ),
});
export type HerePage = z.infer<typeof HerePage>;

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

export const FirstAnswer = z.object({
  title: z.string(),
  from: Day,
  until: Day,
  went: z.array(WentLine),
  kept: Cents,
  keptBps: z.number(),
  withinPercent: z.number(),
  guesses: z.number(),
  bag: z
    .object({
      name: z.string(),
      label: z.string(),
      left: Cents,
    })
    .nullable(),
  bagsForShop: z.number().nullable(),
  hasWholesale: z.boolean(),
  weigh: z
    .object({
      id: z.string(),
      name: z.string(),
      lossBps: z.number(),
      pointCents: Cents,
    })
    .nullable(),
  counted: z.boolean(),
  power: z
    .object({
      cents: Cents,
    })
    .nullable(),
});
export type FirstAnswer = z.infer<typeof FirstAnswer>;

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

export const CostsPage = z.object({
  month: z.string(),
  isOver: z.boolean(),
  older: z.string().nullable(),
  newer: z.string().nullable(),
  total: Cents,
  usual: Cents.nullable(),
  usualSoFar: Cents.nullable().describe(
    "While the month goes on: the average of earlier months until the same day.",
  ),
  stands: z.array(
    z.object({
      category: PaidFor,
      cents: Cents,
    }),
  ),
  kinds: z.array(
    z.object({
      category: PaidFor,
      cents: Cents,
      usual: Cents.nullable(),
    }),
  ),
  dollar: z
    .object({
      now: OfADollar,
      before: OfADollar.nullable(),
    })
    .nullable(),
  /** What a tenth more for green would take from a week. */
  greenUp: Cents.nullable(),
  payments: z.array(
    z.object({
      id: z.string(),
      on: Day,
      paidTo: z.string(),
      note: z.string().nullable(),
      category: CostKind,
      cents: Cents,
      receiptId: z.string().nullable(),
    }),
  ),
  withoutReceipt: z.number(),
  /** Payments from the bank that nobody has explained yet. */
  bankWaits: z.number(),
  waiting: z.array(
    z.object({
      id: z.string(),
      from: z.string().nullable(),
      cents: Cents.nullable(),
      on: Day,
      cameBy: z.enum(["photo", "email", "upload"]),
    }),
  ),
  planned: z.array(
    z.object({
      id: z.string(),
      on: Day,
      paidTo: z.string(),
      category: CostKind,
      cents: Cents,
    }),
  ),
  greenOnShelf: Day.nullable(),
  oneOff: z.string().nullable(),
});
export type CostsPage = z.infer<typeof CostsPage>;

export const ExpensePage = z.object({
  id: z.string(),
  paidOn: Day,
  paidTo: z.string(),
  category: CostKind,
  cents: Cents,
  note: z.string().nullable(),
  lastsYears: z.number().nullable(),
  regularId: z.string().nullable(),
  receiptId: z.string().nullable(),
});
export type ExpensePage = z.infer<typeof ExpensePage>;

/** The same cost with a new amount, from that day on. */
const CostAfter = z
  .object({
    id: z.string(),
    from: Day,
    cents: Cents,
  })
  .nullable();

export const RegularPage = z.object({
  title: z.string(),
  weekCents: Cents,
  rows: z.array(
    z.object({
      /** Another amount is on its way. */
      followedBy: CostAfter,
      week: z.number(),
      id: z.string(),
      name: z.string(),
      category: CostKind,
      cents: Cents,
      typed: Cents,
      /** Worked out from so many bills. */
      bills: z.number(),
      every: z.enum(["month", "quarter", "year", "week"]),
      nextOn: Day.nullable(),
    }),
  ),
  lasting: z.array(
    z.object({
      week: z.number(),
      id: z.string(),
      name: z.string(),
      cents: Cents,
      years: z.number(),
      since: Day,
    }),
  ),
  /** Their own pay and a loan: not a cost of the shop, and in the plan for the bank all the same. */
  own: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: CostKind,
      cents: Cents,
      every: z.enum(["month", "quarter", "year", "week"]),
      nextOn: Day.nullable(),
      followedBy: CostAfter,
    }),
  ),
  /** Costs that begin later and replace nothing. */
  later: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      category: CostKind,
      cents: Cents,
      every: z.enum(["month", "quarter", "year", "week"]),
      from: Day,
    }),
  ),
  look: z.array(
    z.discriminatedUnion("kind", [
      z.object({
        kind: z.literal("bill_jumped"),
        about: z.string(),
        name: z.string(),
        cents: Cents,
        usual: Cents,
        on: Day,
        percent: z.number(),
      }),
      z.object({
        remindOn: Day.optional(),
        kind: z.literal("renewal"),
        about: z.string(),
        name: z.string(),
        cents: Cents,
        usual: Cents,
        on: Day,
        percent: z.number(),
      }),
    ]),
  ),
  perDay: Cents,
});
export type RegularPage = z.infer<typeof RegularPage>;

export const RegularRow = z.object({
  id: z.string(),
  name: z.string(),
  category: CostKind,
  cents: Cents,
  every: z.enum(["month", "quarter", "year", "week"]),
  nextOn: Day,
  startsOn: Day.nullable(),
  endedOn: Day.nullable(),
});
export type RegularRow = z.infer<typeof RegularRow>;

export const SalesTaxPage = z.discriminatedUnion("ready", [
  z.object({
    ready: z.literal(false),
  }),
  z.object({
    ready: z.literal(true),
    title: z.string(),
    from: Day,
    until: Day,
    isOver: z.boolean(),
    dueOn: Day,
    every: z.enum(["month", "quarter", "year"]),
    everyIsKnown: z.boolean(),
    filed: z
      .object({
        on: Day,
        paid: Cents.nullable(),
        confirmation: z.string().nullable(),
      })
      .nullable(),
    form: z.object({
      name: z.string(),
      site: z.string(),
      url: z.string(),
      resale: z.string(),
      lines: z.record(z.string(), z.string()),
    }),
    state: z.string(),
    town: z.string(),
    sheet: z.object({
      /** (1) Everything that came in, the tax included. */
      tookIn: Cents,
      /** (2) What comes off: sales for resale, and the tax itself. */
      comesOff: Cents,
      /** (3) What is taxed. */
      taxed: Cents,
      /** (4a, 4b) */
      general: Cents,
      generalTax: Cents,
      /** (5c, 5d) */
      groceries: Cents,
      groceriesTax: Cents,
      /** (10) For filing on time. */
      discount: Cents,
      /** (25) */
      toPay: Cents,
    }),
    resale: Cents,
    drinkers: Cents,
    groceryRates: z.array(z.number()),
    /** The rate changed in the middle: from this day on it was the last one. */
    changedOn: Day.nullable(),
    generalRateBps: z.number(),
    discountBps: z.number(),
    onTime: z.boolean(),
    gaps: z.array(Day),
    buyers: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        email: z.string().nullable(),
        sellsItOn: z.boolean(),
        certificate: z.enum(["missing", "asked", "have"]),
        certificateFrom: Day.nullable(),
        endsOn: Day.nullable(),
        hasPaper: z.boolean(),
        bought: Cents.nullable(),
      }),
    ),
    /** Cafés and offices that order here (13.4): nobody has to type them. Whoever was taxed and not, stands here twice. */
    business: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        sellsItOn: z.boolean(),
        endsOn: Day.nullable(),
        bought: Cents,
      }),
    ),
    sellsWholesale: z.boolean(),
    townNote: z.string().nullable(),
    here: z.object({
      coffee: Cents,
      tax: Cents,
    }),
    filedBy: z.enum(["eightblocks", "roastery"]),
    marketplaceFrom: Cents,
    payout: z
      .object({
        on: Day,
        cents: Cents,
        kind: z.enum(["sales_tax", "sales"]),
      })
      .nullable(),
    running: z
      .object({
        since: Day,
        cents: Cents,
      })
      .nullable(),
    next: z.object({
      from: Day,
      until: Day,
      dueOn: Day,
    }),
    aMonth: Cents,
    earlier: z.array(
      z.object({
        from: Day,
        until: Day,
        taxed: Cents,
        paid: Cents.nullable(),
        filedOn: Day.nullable(),
        confirmation: z.string().nullable(),
      }),
    ),
  }),
]);
export type SalesTaxPage = z.infer<typeof SalesTaxPage>;

export const IncomeTaxPage = z.object({
  title: z.string(),
  today: Day,
  bps: z.number().nullable(),
  kept: Cents.nullable(),
  aside: Cents.nullable(),
  /** Already moved for this week. */
  movedOn: Day.nullable(),
  next: z
    .object({
      from: Day,
      dueOn: Day,
      needed: Cents,
      aside: Cents,
    })
    .nullable(),
  parts: z.array(
    z.object({
      from: Day,
      until: Day,
      dueOn: Day,
      cents: Cents.nullable(),
      paidOn: Day.nullable(),
      isNext: z.boolean(),
    }),
  ),
});
export type IncomeTaxPage = z.infer<typeof IncomeTaxPage>;

export const YearPage = z.object({
  year: z.number(),
  years: z.array(z.number()),
  isOver: z.boolean(),
  months: z.number(),
  places: z.boolean(),
  payments: z.number(),
  withoutReceipt: z.number(),
  filings: z.number(),
  withoutNumber: z.number(),
  greenLb: z.number(),
  greenCents: Cents,
  shelfBags: z.number().nullable(),
  miles: z.number().nullable(),
  homeOffice: z.number().nullable(),
  soldHere: z.boolean(),
});
export type YearPage = z.infer<typeof YearPage>;

/** A table for a file. `money` stands in cents, `cost` is a kind of cost, `place` a place they sell at. */
export const FolderTable = z.object({
  file: z.string(),
  columns: z.array(z.object({ name: z.string(), as: z.enum(["text", "number", "money", "cost", "place"]) })),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))),
});
export type FolderTable = z.infer<typeof FolderTable>;

export const StartPage = z.object({
  started: z.boolean(),
  done: z.boolean(),
  coffees: z.number(),
  beans: z.boolean(),
  shop: z.boolean(),
  sales: z.boolean(),
});
export type StartPage = z.infer<typeof StartPage>;

export const BeansPage = z.object({
  coffees: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      roast: z.enum(["light", "medium", "dark"]).nullable(),
      lossBps: z.number(),
      lossFrom: z.enum(["typed", "usual", "weighed"]),
      /** What their own batches say, beside a number that somebody typed. Null under six of them. */
      weighedBps: z.number().nullable(),
      /** Pounds of green for one small bag: a price times this is what its beans cost. */
      greenLb: z.number().nullable(),
      size: z.string().nullable(),
      beans: z.number().nullable(),
      /** Empty: nobody has said yet what it is made of. Then it is one coffee, with its own name. */
      parts: z.array(
        z.object({
          lotId: z.string(),
          name: z.string(),
          word: z.string(),
          percent: z.number(),
          centsPerLb: Cents.nullable(),
        }),
      ),
    }),
  ),
  sizes: z.array(
    z.object({
      grams: z.number(),
      label: z.string(),
      cents: Cents,
      isUsual: z.boolean(),
    }),
  ),
  lots: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
    }),
  ),
});
export type BeansPage = z.infer<typeof BeansPage>;

export const ShopCostsPage = z.object({
  rows: z.array(
    z.object({
      category: z.enum([
        "other",
        "rent",
        "wages",
        "power_gas",
        "software",
        "phone_internet",
        "accountant",
        "insurance",
      ]),
      every: z.enum(["month", "quarter", "year", "week"]),
      cents: Cents.nullable(),
      /** Two bills of one kind are changed one by one, in the list of regular costs. */
      several: z.boolean(),
    }),
  ),
  /** What a week of the other regular costs takes. The page adds what is typed to it. */
  othersAWeek: Cents,
});
export type ShopCostsPage = z.infer<typeof ShopCostsPage>;

/** What hands in the numbers of a place by itself, and the orders in it that wait for a word. */
const HandedIn = {
  connected: z.enum(["shopify", "square"]).nullable(),
  waits: z.object({ fileId: z.string(), count: z.number() }).nullable(),
};
export const WeekToType = z.object({
  from: Day,
  until: Day,
  isLast: z.boolean(),
  places: z.array(
    z.object({
      place: OwnPlace,
      sells: z.boolean(),
      /** Null: nobody has told us yet. */
      cents: Cents.nullable(),
      /** The file says it, so there is nothing to type. */
      fromFile: z.boolean(),
      before: Cents.nullable(),
      usual: Cents.nullable(),
      sendsFiles: z.boolean(),
      ...HandedIn,
    }),
  ),
  here: Cents,
  balance: z
    .object({
      on: Day,
      cents: Cents,
    })
    .nullable(),
  typedToday: z.boolean(),
  note: z.string().nullable(),
  noteId: z.string().nullable(),
  drinks: Cents.nullable(),
  goods: Cents.nullable(),
  /** What the files say about them. Then there is nothing to type, or only what is not in a file. */
  drinksFromFile: Cents.nullable(),
  goodsFromFile: Cents.nullable(),
  sellsDrinks: z.boolean(),
  drinksCostBps: z.number(),
  /** Coffee that nobody paid for, written down for this week so far. */
  notSoldLb: z.number(),
  /** What the coffee left, and what the shop took: the page about drinks puts its own line between them. */
  afterBags: Cents,
  shop: Cents,
});
export type WeekToType = z.infer<typeof WeekToType>;

/** A shop system, a register or a bank that hands in its numbers by itself. */
export const SourceNow = z.object({
  id: z.string(),
  source: z.enum(["shopify", "square", "bank"]),
  name: z.string(),
  places: z.array(z.enum(["counter", "website"])),
  startsOn: Day,
  /** When it answered last. Null: the first reading is not through yet. */
  lastAt: z.iso.datetime().nullable(),
  /** It was connected, or connected again, and what is missing has not come in yet. */
  isReading: z.boolean(),
  trouble: z.object({ why: z.enum(["silent", "signed_out", "left"]), since: z.iso.datetime() }).nullable(),
  /** Orders or payments that need a word of the owner. A bank has no place and no file. */
  waits: z.array(
    z.object({
      place: z.enum(["counter", "website"]).nullable(),
      fileId: z.string().nullable(),
      count: z.number(),
    }),
  ),
});
export type SourceNow = z.infer<typeof SourceNow>;

export const ConnectPage = z.object({
  places: z.array(
    z.object({
      place: OwnPlace,
      how: z.enum(["file", "typed", "none"]),
      /** The day we heard about it, and the last day it covers. */
      on: Day.nullable(),
      until: Day.nullable(),
      ...HandedIn,
    }),
  ),
  connected: z.array(SourceNow),
  sellsHere: z.boolean(),
  costs: z.object({
    on: Day.nullable(),
    withoutReceipt: z.number(),
    waiting: z.number(),
  }),
  green: z.object({
    on: Day.nullable(),
    lots: z.number(),
  }),
  rates: z.object({
    counter: z.object({
      rateBps: z.number(),
      fixed: Cents,
    }),
    website: z.object({
      rateBps: z.number(),
      fixed: Cents,
    }),
    box: Cents,
    freePostage: Cents,
  }),
  wholesale: z.object({
    centsPerLb: Cents.nullable(),
    bagLb: z.number(),
    bagCents: Cents.nullable(),
    sells: z.boolean(),
  }),
  wants: z.array(z.string()),
  letInUntil: z.iso.datetime().nullable(),
});
export type ConnectPage = z.infer<typeof ConnectPage>;

export const AlertsAbout = z.object({
  /** Whoever may read the review and has not switched it off. */
  review: z.array(z.string()),
  floor: Cents,
  hasBalance: z.boolean(),
});
export type AlertsAbout = z.infer<typeof AlertsAbout>;

/** It came from a connected store, by itself. `isFirst`: then the owner looks once at how we read it. */
const FromStore = z.object({ isFirst: z.boolean() }).nullable();
export const FilePage = z.union([
  z.object({
    look: z.null(),
    id: z.string(),
    kind: z.enum(["sales", "roast_log"]),
    place: OwnPlace.nullable(),
    source: SalesSource,
    name: z.string(),
    on: Day,
    done: z.boolean(),
    brought: z.number(),
    connected: FromStore,
  }),
  z.object({
    look: z.object({
      columns: z.array(
        z.object({
          title: z.string(),
          means: z.string(),
          example: z.string(),
        }),
      ),
      titles: z.array(z.string()),
      meanings: z.array(z.string()),
      missing: z.array(z.string()),
      found: z.number(),
      fresh: z.number(),
      skipped: z.number(),
      unread: z.array(z.string()),
      from: Day.nullable(),
      until: Day.nullable(),
      cents: Cents,
      open: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          times: z.number(),
          cents: Cents,
          grams: z.number().nullable(),
        }),
      ),
      /** What we took each name for. An owner sees a wrong one at once. */
      names: z.array(
        z.object({
          key: z.string(),
          name: z.string(),
          means: z.union([
            z.object({
              as: z.literal("coffee"),
              coffeeId: z.string().nullable(),
              grams: z.number().nullable(),
            }),
            z.object({
              as: z.enum(["drinks_and_food", "goods"]),
            }),
            z.object({
              as: z.literal("leave_out"),
            }),
          ]),
        }),
      ),
      coffees: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          sizes: z.array(
            z.object({
              grams: z.number(),
              label: z.string(),
            }),
          ),
        }),
      ),
      hasPeople: z.boolean(),
      hasTimes: z.boolean(),
      replacesTyped: z.boolean(),
    }),
    id: z.string(),
    kind: z.enum(["sales", "roast_log"]),
    place: OwnPlace.nullable(),
    source: SalesSource,
    name: z.string(),
    on: Day,
    done: z.boolean(),
    brought: z.number(),
    connected: FromStore,
  }),
]);
export type FilePage = z.infer<typeof FilePage>;

export const RegularLook = z.object({
  person: z.string(),
  name: z.string(),
  mayWrite: z.boolean(),
  everyWeeks: z.number(),
  lastOn: Day,
  coffee: z.string().nullable(),
  quantity: z.number(),
  nextRoast: Day.nullable(),
  me: z.string(),
  /** A button that puts the usual order in the bag needs a coffee that we sell. */
  canOrder: z.boolean(),
});
export type RegularLook = z.infer<typeof RegularLook>;

const PaymentBrief = z.object({ id: z.string(), paidTo: z.string(), on: Day, cents: Cents });

export const ReceiptPage = z.object({
  id: z.string(),
  key: z.string(),
  isPdf: z.boolean(),
  cameBy: z.enum(["photo", "email", "upload"]),
  from: z.string().nullable(),
  on: Day,
  state: z.discriminatedUnion("is", [
    z.object({ is: z.literal("waiting") }),
    /** `of`: the payment it is attached to. */
    z.object({ is: z.literal("used"), of: PaymentBrief.nullable() }),
    z.object({ is: z.literal("not_a_cost") }),
  ]),
  isReceipt: z.boolean(),
  wasRead: z.boolean(),
  paidTo: z.string().nullable(),
  paidOn: Day.nullable(),
  cents: Cents.nullable(),
  orCents: Cents.nullable(),
  /** The paper is not in dollars. Then `cents` is empty, and the owner types how many dollars left the bank. */
  foreign: z.object({ currency: z.string(), amount: Cents.nullable() }).nullable(),
  category: CostKind.nullable(),
  green: z.array(
    z.object({
      name: z.string(),
      pounds: z.number(),
      /** Empty, if the paper is not in dollars. */
      centsPerLb: Cents.nullable(),
      lotId: z.string().nullable(),
    }),
  ),
  /** A payment that looks like it and has no receipt. */
  match: PaymentBrief.nullable(),
});
export type ReceiptPage = z.infer<typeof ReceiptPage>;
