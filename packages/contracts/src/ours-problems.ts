import { z } from "zod";
import { Cents, Day, Done, HowToGet, Moment, Photo } from "./common";
import { Standing, Stands } from "./customers";
import { endpoint } from "./endpoint";
import { ProblemKind, ReportStatus, StopReason } from "./orders";

// Our own pages, problems (Web 10.5, 10.6, 10.24, 10.25, 10.27): what the rule left to a person, the banks, a roast that
// nobody should drink, and boxes that the mail lost.

const Payer = z.enum(["roastery", "platform", "carrier", "customer", "nobody"]);

/** Whose turn it is, or how it ended. */
export const ProblemStand = z.enum([
  "call",
  "decide",
  "second_look",
  "disagreed",
  "waits_for_shop",
  "waits_for_customer",
  "solved",
  "no",
  "closed",
]);
export type ProblemStand = z.infer<typeof ProblemStand>;

const ProblemLine = z.object({
  id: z.string(),
  kind: ProblemKind,
  number: z.string(),
  shop: z.object({ slug: z.string(), name: z.string() }),
  name: z.string(),
  at: Moment,
  /** The second one of this kind from this customer: 2. */
  nth: z.number(),
  wants: z.enum(["new_bag", "refund", "ship_again", "more_days", "answer"]),
  cents: Cents,
  stand: ProblemStand,
  pays: Payer.nullable(),
});
export type OurProblemLine = z.infer<typeof ProblemLine>;

export const listOurProblems = endpoint({
  id: "listOurProblems",
  method: "GET",
  path: "/v1/admin/problems",
  door: "us",
  what: "Problems that are open, the ones that wait for us first, or the closed ones, the newest first.",
  query: z.object({
    show: z.enum(["open", "closed"]).default("open"),
    from: z.coerce.number().int().min(0).max(100_000).default(0),
  }),
  answer: z.object({
    now: Moment,
    today: Day,
    timeZone: z.string(),
    open: z.number(),
    disputes: z.number(),
    /** Boxes that can be claimed from the mail now. */
    boxes: z.number(),
    rules: z.object({ autoUpToCents: Cents, personFromReports: z.number() }),
    problems: z.array(ProblemLine),
    more: z.boolean(),
    /** Roasts that were stopped and are not closed yet. */
    stops: z.array(
      z.object({
        id: z.string(),
        kind: z.enum(["quality", "safety"]),
        coffee: z.string(),
        shop: z.string(),
        roastedOn: Day,
        at: Moment,
        people: z.number(),
        isTold: z.boolean(),
      }),
    ),
  }),
});
export type OurProblems = z.infer<typeof listOurProblems.answer>;

const byId = z.object({ id: z.uuid() });
const Said = z.object({ note: z.string().nullable(), photos: z.array(z.string()), at: Moment });

export const getOurProblem = endpoint({
  id: "getOurProblem",
  method: "GET",
  path: "/v1/admin/problems/:id",
  door: "us",
  what: "One problem: what was said, what could happen and what it would cost, and what this customer had before.",
  params: byId,
  answer: z.object({
    id: z.string(),
    kind: ProblemKind,
    status: ReportStatus,
    stand: ProblemStand,
    now: Moment,
    today: Day,
    timeZone: z.string(),
    number: z.string(),
    get: HowToGet,
    shop: z.object({ slug: z.string(), name: z.string(), phone: z.string().nullable() }),
    coffee: z
      .object({
        name: z.string(),
        size: z.string(),
        grind: z.string(),
        roastedOn: Day.nullable(),
        photo: Photo.nullable(),
      })
      .nullable(),
    bags: z.number(),
    wants: z.enum(["new_bag", "refund", "ship_again", "more_days", "answer"]),
    first: Said,
    second: Said.nullable(),
    /** What we asked on the way: "off", "tip", "ill". */
    answers: z.record(z.string(), z.string()),
    /** Only while somebody has to be called. */
    phone: z.string().nullable(),
    /** Why the rule left it to us. */
    why: z.enum([
      "safety",
      "above_limit",
      "many_reports",
      "second_bag",
      "asked_again",
      "shop_says_no",
      "other",
    ]),
    customer: z.object({
      id: z.string(),
      name: z.string(),
      email: z.string().nullable(),
      orders: z.number(),
      spentCents: Cents,
      last90: z.number(),
    }),
    /** Their other problems, the newest first. */
    earlier: z.array(
      z.object({
        id: z.string(),
        kind: ProblemKind,
        on: Day,
        with: z.enum(["new_bag", "refund", "nothing"]),
      }),
    ),
    shopAnswer: z
      .object({ answer: z.string(), note: z.string().nullable(), at: Moment.nullable() })
      .nullable(),
    /** What one of us can choose. null: it cannot be had. */
    could: z.object({
      refundCents: Cents.nullable(),
      newBag: z
        .object({
          roastOn: Day,
          pickupFrom: Moment.nullable(),
          arrives: z.object({ from: Day, until: Day }).nullable(),
        })
        .nullable(),
      /** So much went back when they told us, before anybody of us had read it. */
      givenCents: Cents,
      /** Who pays by the rule. */
      pays: z.enum(["roastery", "platform"]),
      /** For taste and cards it is always us. */
      canBeShop: z.boolean(),
    }),
    decided: z
      .object({
        /** "rule", "customer", or one of us. */
        by: z.string(),
        at: Moment,
        answer: z.string().nullable(),
        pays: Payer.nullable(),
        with: z.enum(["new_bag", "refund", "nothing"]),
        cents: Cents,
        newBag: z.string().nullable(),
      })
      .nullable(),
    disagreement: Said.extend({
      settled: z
        .object({ shopWasRight: z.boolean(), text: z.string(), at: Moment, backCents: Cents })
        .nullable(),
    }).nullable(),
    /** The roast of this bag is stopped. A set holds several coffees, and each of them is stopped by itself. */
    stops: z.array(z.object({ id: z.string(), coffee: z.string() })),
  }),
});
export type OurProblem = z.infer<typeof getOurProblem.answer>;

export const decideReport = endpoint({
  id: "decideReport",
  method: "POST",
  path: "/v1/admin/problems/:id/decide",
  door: "us",
  what: "One of us decides. The customer reads the answer in the same email as the new bag or the refund.",
  once: true,
  params: byId,
  body: z.object({
    does: z.enum(["new_bag", "refund", "no", "answered"]),
    pays: z.enum(["roastery", "platform"]),
    /** A no needs words. */
    answer: z.string().trim().max(2000).nullish(),
  }),
  answer: Done,
});

export const settleDisagreement = endpoint({
  id: "settleDisagreement",
  method: "POST",
  path: "/v1/admin/problems/:id/settle",
  door: "us",
  what: "One of us read both sides. If the shop was right, what it had paid comes back with the next payout.",
  once: true,
  params: byId,
  body: z.object({ shopWasRight: z.boolean(), text: z.string().trim().min(3).max(1000) }),
  answer: z.object({ backCents: Cents }),
});

// ---- Banks --------------------------------------------------------------------------------------------

const DisputeOrder = z.object({
  number: z.string(),
  shop: z.string(),
  timeZone: z.string(),
  get: HowToGet,
  bags: z.array(z.string()),
  paidCents: Cents,
  refundedCents: Cents,
  pickupAt: z.string().nullable(),
  handedOver: z
    .object({ at: Moment, by: z.string().nullable(), how: z.enum(["code", "qr", "name"]).nullable() })
    .nullable(),
  toldAt: Moment.nullable(),
  saidNotMe: z.boolean(),
  shipped: z
    .object({
      to: z.string(),
      carrier: z.string(),
      trackingNumber: z.string(),
      at: Moment.nullable(),
      deliveredAt: Moment.nullable(),
    })
    .nullable(),
  openReport: z.boolean(),
});
export const OurDispute = z.object({
  id: z.string(),
  number: z.string(),
  /** Of the bank: "product_not_received". */
  reason: z.string(),
  status: z.enum(["open", "sent", "won", "lost", "accepted"]),
  cents: Cents,
  at: Moment,
  /** null: this bank takes no answer. */
  respondBy: Moment.nullable(),
  paidAt: Moment,
  card: z.string().nullable(),
  customer: z.object({ name: z.string().nullable(), email: z.string().nullable() }),
  orders: z.array(DisputeOrder),
  strength: z.enum(["strong", "fair", "weak"]),
  costs: z.object({ accept: Cents, win: Cents, lose: Cents, worthItFrom: z.number() }),
  answered: z.object({ by: z.string(), at: Moment, text: z.string().nullable() }).nullable(),
  /** After a lost one: who carries it. */
  costOn: z.enum(["roastery", "platform"]).nullable(),
});
export type OurDispute = z.infer<typeof OurDispute>;

export const listDisputes = endpoint({
  id: "listDisputes",
  method: "GET",
  path: "/v1/admin/disputes",
  door: "us",
  what: "Payments that a customer took to the bank, the one that has to be answered first at the top.",
  answer: z.object({ now: Moment, today: Day, timeZone: z.string(), disputes: z.array(OurDispute) }),
});
export type OurDisputes = z.infer<typeof listDisputes.answer>;

export const answerDispute = endpoint({
  id: "answerDispute",
  method: "POST",
  path: "/v1/admin/disputes/:id/answer",
  door: "us",
  what: "Our one answer to the bank, in the words that one of us has read.",
  once: true,
  params: byId,
  body: z.object({ text: z.string().trim().min(20).max(18_000) }),
  answer: Done,
});
export const acceptDispute = endpoint({
  id: "acceptDispute",
  method: "POST",
  path: "/v1/admin/disputes/:id/accept",
  door: "us",
  what: "The customer keeps the money, and there is no second fee.",
  once: true,
  params: byId,
  answer: Done,
});
export const putDisputeOn = endpoint({
  id: "putDisputeOn",
  method: "POST",
  path: "/v1/admin/disputes/:id/cost",
  door: "us",
  what: "Who carries a lost one. The shop: the sale of this order is undone in its next payout.",
  once: true,
  params: byId,
  body: z.discriminatedUnion("on", [
    z.object({ on: z.literal("platform") }),
    z.object({
      on: z.literal("roastery"),
      order: z.string().max(20),
      because: z.string().trim().min(3).max(500),
    }),
  ]),
  answer: Done,
});

// ---- The whole picture --------------------------------------------------------------------------------

const ExcusedBecause = z.enum(["storm", "outage"]);
const excusedDay = z.object({ city: z.string(), day: Day });
export const excuseDay = endpoint({
  id: "excuseDay",
  method: "PUT",
  path: "/v1/admin/quality/excused/:city/:day",
  door: "us",
  what: "A storm, or our servers were down: what was promised for this day counts for no shop of the city.",
  params: excusedDay,
  body: z.object({ why: ExcusedBecause, because: z.string().trim().min(3).max(500) }),
  answer: Done,
});
export const countDayAgain = endpoint({
  id: "countDayAgain",
  method: "DELETE",
  path: "/v1/admin/quality/excused/:city/:day",
  door: "us",
  what: "This day counts after all.",
  params: excusedDay,
  answer: Done,
});

export const getOurQuality = endpoint({
  id: "getOurQuality",
  method: "GET",
  path: "/v1/admin/quality",
  door: "us",
  what: "How often something goes wrong, what, who paid for it, and at which roastery.",
  answer: z.object({
    from: Day,
    until: Day,
    orders: z.number(),
    problems: z.number(),
    byItself: z.number(),
    /** Minutes to our first answer, for the ones that a person looked at. */
    firstAnswerMinutes: z.number().nullable(),
    /** Since the first order: what customers got back, at list price. */
    paid: z.object({
      since: Day.nullable(),
      problems: z.number(),
      us: Cents,
      shops: Cents,
      carrier: Cents,
      /** Of the coffee sold in that time. */
      bpsOfSales: z.number().nullable(),
      /** What our own plan allows. */
      planBps: z.number(),
      usMostly: z.array(ProblemKind),
      shopsMostly: z.array(ProblemKind),
    }),
    kinds: z.array(z.object({ kind: ProblemKind, count: z.number() })),
    shops: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        orders: z.number(),
        problems: z.number(),
        mostly: ProblemKind.nullable(),
        tasteRefunds: z.number(),
        /** Its scorecard, as of last night (13.3). Null: it was never counted. */
        standing: Standing.nullable(),
        since: Day.nullable(),
        stands: Stands.nullable(),
      }),
    ),
    cities: z.array(z.object({ slug: z.string(), name: z.string() })),
    /** Days that count for no scorecard. */
    excused: z.array(z.object({ city: z.string(), day: Day, why: ExcusedBecause })),
    /** Under this many orders a rate says nothing. */
    rateFrom: z.number(),
  }),
});
export type OurQuality = z.infer<typeof getOurQuality.answer>;

// ---- A roast that nobody should drink -------------------------------------------------------------------

export const getOurStop = endpoint({
  id: "getOurStop",
  method: "GET",
  path: "/v1/admin/batches/:id",
  door: "us",
  what: "A stopped roast: who found what, who has a bag, what is done and what is left to do.",
  params: byId,
  answer: z.object({
    id: z.string(),
    kind: z.enum(["quality", "safety"]),
    now: Moment,
    today: Day,
    timeZone: z.string(),
    shop: z.object({
      slug: z.string(),
      name: z.string(),
      phone: z.string().nullable(),
      owner: z.string().nullable(),
    }),
    coffee: z.string(),
    coffeeSlug: z.string(),
    roastedOn: Day,
    stoppedBy: z.enum(["roastery", "us", "rule"]),
    stoppedAt: Moment,
    /** What people were told. Null: nobody has written to them yet, and `reason` says why it was stopped. */
    message: z.string().nullable(),
    reason: StopReason.nullable(),
    toldAt: Moment.nullable(),
    chooseBy: Day.nullable(),
    reopenedAt: Moment.nullable(),
    closed: z.object({ at: Moment, cause: z.string() }).nullable(),
    authorityToldAt: Moment.nullable(),
    /** Who told us. */
    reports: z.array(
      z.object({
        id: z.string(),
        kind: ProblemKind,
        name: z.string(),
        phone: z.string().nullable(),
        note: z.string().nullable(),
        photos: z.array(z.string()),
        at: Moment,
        number: z.string(),
        isOpen: z.boolean(),
      }),
    ),
    /** Calls and other steps that one of us noted. */
    done: z.array(z.object({ what: z.string(), who: z.string().nullable(), by: z.string(), at: Moment })),
    /** What the team of the shop ticked off. */
    shopDid: z.array(z.object({ step: z.string(), note: z.string().nullable(), at: Moment })),
    people: z.number(),
    bags: z.number(),
    /** `settled`: they had their money, or a new bag, before the roast was stopped. */
    chose: z.object({ newBag: z.number(), refund: z.number(), settled: z.number(), open: z.number() }),
    refundCents: Cents,
  }),
});
export type OurStop = z.infer<typeof getOurStop.answer>;

const Line = z.string().trim().min(3).max(500);
export const tellAboutStop = endpoint({
  id: "tellAboutStop",
  method: "POST",
  path: "/v1/admin/batches/:id/tell",
  door: "us",
  what: "Everybody who has a bag gets the email, and the warning stands on the page of the shop.",
  once: true,
  params: byId,
  body: z.object({ message: z.string().trim().min(3).max(1000) }),
  answer: Done,
});
export const reopenOurStop = endpoint({
  id: "reopenOurStop",
  method: "POST",
  path: "/v1/admin/batches/:id/reopen",
  door: "us",
  what: "It was a mistake. The coffee can be sold again.",
  params: byId,
  body: z.object({ because: Line }),
  answer: Done,
});
export const closeOurStop = endpoint({
  id: "closeOurStop",
  method: "POST",
  path: "/v1/admin/batches/:id/close",
  door: "us",
  what: "The cause is found.",
  params: byId,
  body: z.object({ cause: Line }),
  answer: Done,
});
export const noteCall = endpoint({
  id: "noteCall",
  method: "POST",
  path: "/v1/admin/batches/:id/called",
  door: "us",
  what: "One of us called who found it, or the shop. Or the shop told the health department.",
  params: byId,
  body: z.object({ who: z.enum(["customer", "shop", "authority"]), report: z.uuid().nullish() }),
  answer: Done,
});
export const stopForReport = endpoint({
  id: "stopForReport",
  method: "POST",
  path: "/v1/admin/problems/:id/stop",
  door: "us",
  what: "The roast of this bag is taken off sale, and everybody who has one hears it.",
  once: true,
  params: byId,
  body: z.object({ kind: z.enum(["quality", "safety"]), message: z.string().trim().min(3).max(1000) }),
  answer: z.object({ stopId: z.string() }),
});

// ---- Boxes the mail lost ------------------------------------------------------------------------------

export const listLostBoxes = endpoint({
  id: "listLostBoxes",
  method: "GET",
  path: "/v1/admin/boxes",
  door: "us",
  what: "Boxes that the mail lost or crushed: what can be claimed now, until when, and what they answered.",
  answer: z.object({
    today: Day,
    timeZone: z.string(),
    toGetBackCents: Cents,
    boxes: z.array(
      z.object({
        id: z.string(),
        number: z.string(),
        kind: z.enum(["lost", "damaged"]),
        trackingNumber: z.string().nullable(),
        sentOn: Day.nullable(),
        lastSeenOn: Day.nullable(),
        worthCents: Cents,
        from: Day,
        until: Day,
        /** For the form of the mail. */
        proof: z.object({
          to: z.string(),
          bags: z.array(z.string()),
          paidCents: Cents,
          photos: z.array(z.string()),
        }),
        claimed: z.object({ at: Moment, by: z.string().nullable() }).nullable(),
        answer: z.object({ paidCents: Cents.nullable(), at: Moment }).nullable(),
      }),
    ),
  }),
});
export type LostBoxes = z.infer<typeof listLostBoxes.answer>;
export const boxClaimSent = endpoint({
  id: "boxClaimSent",
  method: "POST",
  path: "/v1/admin/boxes/:id/sent",
  door: "us",
  what: "One of us filed the claim on the website of the mail.",
  params: byId,
  answer: Done,
});
export const boxClaimAnswered = endpoint({
  id: "boxClaimAnswered",
  method: "POST",
  path: "/v1/admin/boxes/:id/answer",
  door: "us",
  what: "What the mail paid, or null for a no.",
  params: byId,
  body: z.object({ paidCents: Cents.min(1).max(1_000_00).nullable() }),
  answer: Done,
});
