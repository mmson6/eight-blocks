import { z } from "zod";
import { Cents, Day, Done, EveryWeeks, Grind, HowToGet, Moment } from "./common";
import { endpoint } from "./endpoint";
import { LeftOut, OrderStatus, ProblemKind, ReportStatus, TalkLine } from "./orders";

// Our own pages, the day (Web 10.1 to 10.4, 10.18, 10.20, 10.21, 10.26). `us`: whoever answers customers. `us_everything`:
// whoever may also move money and change rules.

export const StaffCan = z.enum(["everything", "answer_customers"]);
export type StaffCan = z.infer<typeof StaffCan>;

export const amIOneOfUs = endpoint({
  id: "amIOneOfUs",
  method: "GET",
  path: "/v1/admin/me",
  door: "signed_in",
  what: "Is this person one of us, and have they shown their passkey today? null: not one of us.",
  answer: z.object({
    us: z
      .object({
        name: z.string(),
        can: StaffCan,
        /** none: they make one now. asked: they have one, and show it now. shown: come in. */
        passkey: z.enum(["none", "asked", "shown"]),
      })
      .nullable(),
  }),
});

export const getOurMenu = endpoint({
  id: "getOurMenu",
  method: "GET",
  path: "/v1/admin/menu",
  door: "us",
  what: "Who I am here, and how much waits behind each line of the menu.",
  answer: z.object({
    name: z.string(),
    can: StaffCan,
    /** The city, or "All cities". */
    place: z.string(),
    /** We promise an answer in so many working hours. */
    answerHours: z.number(),
    counts: z.object({
      problems: z.number(),
      messages: z.number(),
      listings: z.number(),
      roasteries: z.number(),
      /** Invoices of ours that are two weeks late. */
      businesses: z.number(),
    }),
  }),
});
export type OurMenu = z.infer<typeof getOurMenu.answer>;

export const OurNeedKind = z.enum([
  "batch",
  "call",
  "books",
  "mistakes",
  "dispute",
  "refund_back",
  "report",
  "unpaid_invoice",
  "late_order",
  "claim",
  "opening",
  "license",
  "page_change",
  "removal",
  "suggestion",
  "concern",
  "disagreement",
  "boxes",
  "tax_towns",
  "look",
]);
/** One thing that waits for one of us. The page makes the sentence. */
export const OurNeed = z.object({
  kind: OurNeedKind,
  /** What the button opens: an id, an address name, or an order. */
  ref: z.string(),
  /** Of a shop, a listing or a person. */
  name: z.string().nullable(),
  number: z.string().nullable(),
  /** The kind of problem, the field of a page, "pickup" or "shipping". */
  what: z.string().nullable(),
  cents: Cents.nullable(),
  count: z.number().nullable(),
  since: Moment.nullable(),
  until: Moment.nullable(),
  timeZone: z.string(),
});
export type OurNeed = z.infer<typeof OurNeed>;

const Works = z.enum(["working", "silent", "off"]);
export const getOurDay = endpoint({
  id: "getOurDay",
  method: "GET",
  path: "/v1/admin/day",
  door: "us",
  what: "How the day goes, and what needs one of us.",
  answer: z.object({
    now: Moment,
    today: Day,
    timeZone: z.string(),
    orders: z.object({ today: z.number(), week: z.number() }),
    /** At list price, seven days, without test orders and what was cancelled. */
    sold: z.object({ cents: Cents, shops: z.number() }),
    commission: z.object({ cents: Cents, bps: z.number().nullable() }),
    late: z.object({ late: z.number(), of: z.number() }),
    needs: z.array(OurNeed),
    running: z.object({
      payments: Works,
      labels: Works,
      emails: z.object({ works: Works, sent: z.number(), bounced: z.number() }),
      phone: Works,
      /** What our own programs could not do, and nobody has called fixed yet. */
      mistakes: z.number(),
      payouts: z.object({ on: z.boolean(), ready: z.number(), cents: Cents, day: Day }),
    }),
  }),
});
export type OurDay = z.infer<typeof getOurDay.answer>;

/** Where a payment stands, of all its orders the one that needs us most. */
export const PaymentState = z.enum([
  "problem",
  "new",
  "roasting",
  "ready",
  "shipped",
  "done",
  "refunded",
  "cancelled",
]);
export type PaymentState = z.infer<typeof PaymentState>;

export const listPayments = endpoint({
  id: "listPayments",
  method: "GET",
  path: "/v1/admin/orders",
  door: "us",
  what: "Payments, the ones with a problem first, then the newest. Finds a number, a name, an email, the last four of a card.",
  query: z.object({
    q: z.string().trim().max(80).optional(),
    shop: z.string().max(80).optional(),
    state: PaymentState.optional(),
    from: z.coerce.number().int().min(0).max(100_000).default(0),
  }),
  answer: z.object({
    shops: z.array(z.object({ slug: z.string(), name: z.string() })),
    payments: z.array(
      z.object({
        number: z.string(),
        name: z.string(),
        shops: z.array(z.string()),
        paidCents: Cents,
        state: PaymentState,
        paidAt: Moment,
      }),
    ),
    more: z.boolean(),
  }),
});
export type Payments = z.infer<typeof listPayments.answer>;

const byNumber = z.object({ number: z.string().max(20) });

export const PaymentOrder = z.object({
  number: z.string(),
  shop: z.object({ slug: z.string(), name: z.string() }),
  status: OrderStatus,
  get: HowToGet,
  roastOn: Day.nullable(),
  pickupFrom: Moment.nullable(),
  arrives: z.object({ from: Day, until: Day }).nullable(),
  timeZone: z.string(),
  name: z.string(),
  shipTo: z.string().nullable(),
  tracking: z.string().nullable(),
  items: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      size: z.string(),
      grind: Grind.or(z.string()),
      quantity: z.number(),
      cents: Cents,
    }),
  ),
  without: z.array(LeftOut),
  coffeeCents: Cents,
  /** What we paid of it: the first-order discount and points. */
  discountCents: Cents,
  shippingCents: Cents,
  taxCents: Cents,
  paidCents: Cents,
  commissionCents: Cents,
  /** Why this commission. */
  fee: z.object({
    acquisition: z.enum(["platform", "roastery"]),
    seq: z.enum(["first", "repeat"]),
    plan: z.string(),
    bps: z.number(),
    /** Commission, less what we paid ourselves. */
    keepCents: Cents,
  }),
  newBagFor: z.string().nullable(),
  /** Somebody else drinks it (12.9). `email`: whom we asked where it goes. */
  gift: z
    .object({
      to: z.string(),
      email: z.string().nullable(),
      waits: z.boolean(),
      answeredBy: z.enum(["friend", "giver"]).nullable(),
    })
    .nullable(),
  refundedCents: Cents,
  /** What could still go back to the card. */
  leftCents: Cents,
  reports: z.array(z.object({ id: z.string(), kind: ProblemKind, status: ReportStatus })),
});
export type PaymentOrder = z.infer<typeof PaymentOrder>;

export const getPayment = endpoint({
  id: "getPayment",
  method: "GET",
  path: "/v1/admin/orders/:number",
  door: "us",
  what: "One payment with all its orders, who paid it, and what happened. Also by the number of one of its orders.",
  params: byNumber,
  answer: z.object({
    number: z.string(),
    paidAt: Moment,
    timeZone: z.string(),
    today: Day,
    card: z.string().nullable(),
    totalCents: Cents,
    orders: z.array(PaymentOrder),
    customer: z.object({
      id: z.string(),
      name: z.string(),
      email: z.string().nullable(),
      hasAccount: z.boolean(),
      orders: z.number(),
      firstOn: Day.nullable(),
      reports: z.number(),
      refunded: z.number(),
      isStopped: z.boolean(),
      emailFails: z.boolean(),
    }),
    /** Oldest first. `what` is a step of an order, "paid", "refund" or "email". */
    history: z.array(
      z.object({
        at: Moment,
        what: z.string(),
        order: z.string().nullable(),
        by: z.string().nullable(),
        /** The template of an email, a reason, a note. */
        detail: z.string().nullable(),
        cents: Cents.nullable(),
      }),
    ),
    talks: z.array(z.object({ id: z.string(), status: z.enum(["open", "answered", "closed"]) })),
    dispute: z
      .object({ id: z.string(), status: z.enum(["open", "sent", "won", "lost", "accepted"]) })
      .nullable(),
    /** Refunds whose card is closed. The customer still has a right to them, and nobody has paid them yet. */
    cameBack: z.array(z.object({ id: z.string(), order: z.string(), cents: Cents, at: Moment })),
  }),
});
export type Payment = z.infer<typeof getPayment.answer>;

export const refundOtherWay = endpoint({
  id: "refundOtherWay",
  method: "POST",
  path: "/v1/admin/refunds/:id/paid",
  door: "us",
  what: "A refund came back because the card is closed, and one of us has paid it another way. The customer reads how.",
  once: true,
  params: z.object({ id: z.uuid() }),
  body: z.object({ how: z.string().trim().min(3).max(200) }),
  answer: Done,
});

export const HandRefundWhy = z.enum(["shop_mistake", "carrier", "cancelled", "taste", "other"]);
export type HandRefundWhy = z.infer<typeof HandRefundWhy>;
const HandRefund = z.object({
  why: HandRefundWhy,
  /** Bags of each line. Without it everything that has not gone back yet. */
  bags: z
    .array(z.object({ item: z.uuid(), bags: z.number().int().min(1).max(99) }))
    .max(30)
    .nullish(),
});

export const lookAtHandRefund = endpoint({
  id: "lookAtHandRefund",
  method: "POST",
  path: "/v1/admin/orders/:number/refund/look",
  door: "us",
  what: "What would go back, and who pays which part. Changes nothing.",
  params: byNumber,
  body: HandRefund,
  answer: z.object({
    amountCents: Cents,
    coffeeCents: Cents,
    taxCents: Cents,
    shippingCents: Cents,
    /** Who pays. Together they are the amount. */
    payoutCents: Cents,
    commissionBackCents: Cents,
    cardFeeCents: Cents,
    oursCents: Cents,
    discountBackCents: Cents,
  }),
});
export type HandRefundLook = z.infer<typeof lookAtHandRefund.answer>;

export const refundByHand = endpoint({
  id: "refundByHand",
  method: "POST",
  path: "/v1/admin/orders/:number/refund",
  door: "us",
  what: "The money goes back. The customer gets an email, and the log keeps who did it and why.",
  once: true,
  params: byNumber,
  body: HandRefund.extend({
    /** What the page showed. If it is another sum by now, nothing happens. */
    amountCents: Cents,
    note: z.string().trim().max(500).nullish(),
  }),
  answer: Done,
});

// ---- Customers --------------------------------------------------------------------------------------

export const findCustomers = endpoint({
  id: "findCustomers",
  method: "GET",
  path: "/v1/admin/customers",
  door: "us",
  what: "People by name, email or order. Without a word the ones who bought last.",
  query: z.object({ q: z.string().trim().max(80).optional() }),
  answer: z.object({
    today: Day,
    people: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        email: z.string(),
        hasAccount: z.boolean(),
        orders: z.number(),
        lastOn: Day.nullable(),
      }),
    ),
  }),
});
export type FoundCustomers = z.infer<typeof findCustomers.answer>;

/** An account, or "guest-" and the id of a payment: whoever paid that one. */
const byCustomer = z.object({ id: z.string().max(80) });

export const getCustomer = endpoint({
  id: "getCustomer",
  method: "GET",
  path: "/v1/admin/customers/:id",
  door: "us",
  what: "One person: what we know, what they bought, and what we may do.",
  params: byCustomer,
  answer: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    hasAccount: z.boolean(),
    since: Day.nullable(),
    today: Day,
    timeZone: z.string(),
    signsInWith: z.array(z.enum(["code", "google", "apple", "passkey"])),
    points: z.object({ now: z.number(), coming: z.number() }).nullable(),
    reports: z.object({ last90: z.number(), refunded: z.number() }),
    broughtBy: z.array(z.object({ shop: z.string(), by: z.enum(["platform", "roastery"]) })),
    spentCents: Cents,
    emailFails: z.boolean(),
    stop: z.object({ at: Moment, by: z.string(), because: z.string() }).nullable(),
    worksAt: z.array(z.object({ slug: z.string(), name: z.string(), role: z.string() })),
    orders: z.array(
      z.object({
        number: z.string(),
        shops: z.array(z.string()),
        paidCents: Cents,
        state: PaymentState,
        paidAt: Moment,
      }),
    ),
    ordersInAll: z.number(),
    /** What comes again and again, as long as it is not stopped. */
    regular: z.array(
      z.object({
        id: z.string(),
        coffee: z.string(),
        shop: z.string(),
        quantity: z.number(),
        everyWeeks: EveryWeeks,
        paused: z.boolean(),
      }),
    ),
  }),
});
export type Customer = z.infer<typeof getCustomer.answer>;

const Because = z.string().trim().min(3).max(500);
export const doForCustomer = endpoint({
  id: "doForCustomer",
  method: "POST",
  path: "/v1/admin/customers/:id/do",
  door: "us",
  what: "Sign out everywhere, a copy of the data by email, stop or resume. The log keeps why.",
  params: byCustomer,
  body: z.object({ what: z.enum(["sign_out", "send_data", "stop", "resume"]), because: Because }),
  answer: Done,
});
export const deleteCustomer = endpoint({
  id: "deleteCustomer",
  method: "POST",
  path: "/v1/admin/customers/:id/delete",
  door: "us_everything",
  what: "Deletes the account for them, the way they could do it themselves.",
  params: byCustomer,
  body: z.object({ because: Because }),
  answer: Done,
});
export const joinCustomers = endpoint({
  id: "joinCustomers",
  method: "POST",
  path: "/v1/admin/customers/:id/join",
  door: "us_everything",
  what: "The other account becomes part of this one: its orders, shelf, points, follows and addresses. It cannot be undone.",
  params: byCustomer,
  body: z.object({ email: z.email().max(200), because: Because }),
  answer: Done,
});
export const changePoints = endpoint({
  id: "changePoints",
  method: "POST",
  path: "/v1/admin/customers/:id/points",
  door: "us",
  what: "Adds or takes points by hand.",
  once: true,
  params: byCustomer,
  body: z.object({
    points: z
      .number()
      .int()
      .min(-100_000)
      .max(100_000)
      .refine((n) => n !== 0),
    because: Because,
  }),
  answer: z.object({ now: z.number() }),
});
export const writeToPerson = endpoint({
  id: "writeToPerson",
  method: "POST",
  path: "/v1/admin/customers/:id/write",
  door: "us",
  what: "A line from us. It starts a conversation, and they get it by email.",
  once: true,
  params: byCustomer,
  body: z.object({ body: z.string().trim().min(1).max(4000), number: z.string().max(20).nullish() }),
  answer: z.object({ talkId: z.string() }),
});

// ---- Messages ---------------------------------------------------------------------------------------

const Letter = z.object({
  /** A conversation, a report about a page, a concern about a shop. */
  kind: z.enum(["talk", "listing", "concern"]),
  id: z.string(),
  name: z.string(),
  /** Their last line. */
  says: z.string(),
  number: z.string().nullable(),
  at: Moment,
  status: z.enum(["open", "answered", "closed"]),
  /** One of us answers until then. */
  answerBy: Moment.nullable(),
});
export type Letter = z.infer<typeof Letter>;

export const listLetters = endpoint({
  id: "listLetters",
  method: "GET",
  path: "/v1/admin/letters",
  door: "us",
  what: "What people wrote to us, the one that waits longest first. `done`: what is answered, the newest first.",
  query: z.object({ done: z.enum(["1"]).optional() }),
  answer: z.object({
    now: Moment,
    today: Day,
    timeZone: z.string(),
    open: z.number(),
    letters: z.array(Letter),
  }),
});
export type Letters = z.infer<typeof listLetters.answer>;

const Knows = z.object({
  number: z.string(),
  coffee: z.string(),
  shop: z.string(),
  status: OrderStatus,
  get: HowToGet,
  roastOn: Day.nullable(),
  pickupFrom: Moment.nullable(),
  holdUntil: Day.nullable(),
  arrives: z.object({ from: Day, until: Day }).nullable(),
  /** 0 to 6, Sunday first. */
  closedOn: z.array(z.number()),
});
export const getLetter = endpoint({
  id: "getLetter",
  method: "GET",
  path: "/v1/admin/letters/:kind/:id",
  door: "us",
  what: "One letter: every line, what we need to know to answer it, and answers that could fit.",
  params: z.object({ kind: z.enum(["talk", "listing", "concern"]), id: z.uuid() }),
  answer: Letter.extend({
    today: Day,
    timeZone: z.string(),
    customerId: z.string().nullable(),
    email: z.string().nullable(),
    /** What kind of report or concern. */
    about: z.string().nullable(),
    listing: z.object({ slug: z.string(), name: z.string() }).nullable(),
    shop: z.object({ slug: z.string(), name: z.string() }).nullable(),
    lines: z.array(TalkLine),
    knows: z.array(Knows),
    answers: z.array(z.object({ id: z.string(), about: z.string(), body: z.string() })),
  }),
});
export type OpenLetter = z.infer<typeof getLetter.answer>;

export const answerLetter = endpoint({
  id: "answerLetter",
  method: "POST",
  path: "/v1/admin/letters/talk/:id/answer",
  door: "us",
  what: "Our answer. They get it by email, too. `close`: nothing is left to say.",
  once: true,
  params: z.object({ id: z.uuid() }),
  body: z.object({
    body: z.string().trim().min(1).max(4000),
    close: z.boolean().default(false),
    /** The ready answer it was made from. */
    from: z.uuid().nullish(),
  }),
  answer: Done,
});
export const finishLetter = endpoint({
  id: "finishLetter",
  method: "POST",
  path: "/v1/admin/letters/:kind/:id/done",
  door: "us",
  what: "A report about a page or a concern is settled. `answer` goes to whoever left an email.",
  params: z.object({ kind: z.enum(["listing", "concern"]), id: z.uuid() }),
  body: z.object({
    outcome: z.string().trim().min(2).max(500),
    answer: z.string().trim().max(4000).nullish(),
  }),
  answer: Done,
});

export const SavedAnswer = z.object({
  id: z.string(),
  about: z.string(),
  body: z.string(),
  used: z.number(),
});
export type SavedAnswer = z.infer<typeof SavedAnswer>;
export const listAnswers = endpoint({
  id: "listAnswers",
  method: "GET",
  path: "/v1/admin/answers",
  door: "us",
  what: "Answers that are ready to send, the most used one first.",
  answer: z.object({ answers: z.array(SavedAnswer) }),
});
export const saveAnswer = endpoint({
  id: "saveAnswer",
  method: "PUT",
  path: "/v1/admin/answers",
  door: "us",
  what: "A new one, or another text for one that exists.",
  body: z.object({
    id: z.uuid().nullish(),
    about: z.string().trim().min(2).max(120),
    body: z.string().trim().min(2).max(4000),
  }),
  answer: z.object({ id: z.string() }),
});
export const deleteAnswer = endpoint({
  id: "deleteAnswer",
  method: "DELETE",
  path: "/v1/admin/answers/:id",
  door: "us",
  what: "Nobody needs it anymore.",
  params: z.object({ id: z.uuid() }),
  answer: Done,
});
