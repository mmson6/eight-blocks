import type {
  AccountNow as AccountInCore,
  CertificateNow as CertificateInCore,
  InvoiceNow as InvoiceInCore,
  BusinessOrderNow as OrderInCore,
  BusinessRegularNow as RegularInCore,
} from "@eightblocks/core/live";
import { z } from "zod";
import { AddressInput, DeclineReason } from "./buying";
import { Cents, Day, Done, EveryWeeks, Grind, Moment } from "./common";
import { endpoint } from "./endpoint";

// Businesses that buy 5 lb bags (Web 13.8 to 13.14), and the roasters who supply them (13.4 to 13.7). The rules are in
// docs/WHOLESALE.md. Whoever is in no company of this name gets "not found", as if it did not exist.

export const CompanyKind = z.enum(["office", "cafe", "shop", "restaurant"]);
export type CompanyKind = z.infer<typeof CompanyKind>;
export const GetsThere = z.enum(["delivery", "shipping", "pickup"]);
export type GetsThere = z.infer<typeof GetsThere>;
export const Pays = z.enum(["here", "month", "delivery"]);
export type Pays = z.infer<typeof Pays>;
const OrderKind = z.enum(["order", "regular", "event", "sample"]);

// How each of these stands, as the server has decided it. The situations and their facts are explained in `packages/core/src/wholesale` and in
// `shared/certificate.ts` beside it. The compiler compares the two.

export const AccountNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("asked") }),
  z.object({ is: z.literal("open"), pays: Pays, payDays: z.number().nullable() }),
  z.object({ is: z.literal("declined") }),
  z.object({ is: z.literal("closed") }),
]) satisfies z.ZodType<AccountInCore>;
export type AccountNow = z.infer<typeof AccountNow>;

export const CertificateNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("waits") }),
  z.object({ is: z.literal("counts"), until: Day }),
  z.object({ is: z.literal("ends_soon"), until: Day }),
  z.object({ is: z.literal("ran_out"), until: Day }),
]) satisfies z.ZodType<CertificateInCore>;
export type CertificateNow = z.infer<typeof CertificateNow>;

export const BusinessOrderNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("asked"), withAccount: z.boolean() }),
  z.object({ is: z.literal("without_roast") }),
  z.object({
    is: z.literal("goes_out"),
    on: Day,
    isToday: z.boolean(),
    roast: z.enum(["open", "closed", "today", "over"]),
  }),
  z.object({ is: z.literal("was_due"), on: Day }),
  z.object({ is: z.literal("stays_in_shop") }),
  z.object({ is: z.literal("went_out"), at: Moment, undoUntil: Moment.nullable() }),
  z.object({ is: z.literal("declined"), because: z.string().nullable() }),
  z.object({ is: z.literal("no_answer") }),
  z.object({
    is: z.literal("called_off"),
    by: z.enum(["company", "roastery", "clock"]),
    because: z.string().nullable(),
  }),
]) satisfies z.ZodType<OrderInCore<string>>;
export type BusinessOrderNow = z.infer<typeof BusinessOrderNow>;

export const BusinessRegularNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("paused"), until: Day.nullable() }),
  z.object({ is: z.literal("coffee_is_over") }),
  z.object({
    is: z.literal("next_is_planned"),
    number: z.string(),
    roastOn: Day,
    goesOutOn: Day,
    getsThere: GetsThere,
    changeUntil: Moment.nullable(),
  }),
  z.object({ is: z.literal("looks_for_a_roast") }),
  z.object({ is: z.literal("shop_leaves") }),
]) satisfies z.ZodType<RegularInCore<string>>;
export type BusinessRegularNow = z.infer<typeof BusinessRegularNow>;

export const InvoiceNow = z.discriminatedUnion("is", [
  z.object({ is: z.literal("grows") }),
  z.object({ is: z.literal("due") }),
  z.object({ is: z.literal("late"), days: z.number(), stopsOrders: z.boolean() }),
  z.object({ is: z.literal("on_its_way") }),
  z.object({ is: z.literal("paid"), at: Moment, with: z.enum(["card", "bank", "outside"]) }),
  z.object({ is: z.literal("nothing_left") }),
]) satisfies z.ZodType<InvoiceInCore<string>>;
export type InvoiceNow = z.infer<typeof InvoiceNow>;

const Bags = z.number().int().min(0).max(200);
const Wanted = z.object({ rowId: z.uuid(), bags: Bags });
const Lines = z.array(Wanted).max(60);
const CompanyAddress = AddressInput.omit({ recipient: true });

const Shop = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  market: z.string(),
  timeZone: z.string(),
});
const BagLine = z.object({
  rowId: z.string(),
  name: z.string(),
  bags: z.number(),
  grams: z.number(),
  priceCents: Cents,
});

/** One order: one roaster and one roast. */
export const BusinessOrder = z.object({
  number: z.string(),
  kind: OrderKind,
  state: BusinessOrderNow,
  lines: z.array(BagLine),
  coffeeCents: Cents,
  taxCents: Cents,
  roastOn: Day.nullable(),
  goesOutOn: Day.nullable(),
  getsThere: GetsThere,
  /** Until then the company can change it. Null: it has no roast. */
  openUntil: Moment.nullable(),
  timeZone: z.string(),
  grind: Grind,
  event: z.object({ on: Day, people: z.number().nullable() }).nullable(),
  words: z.string().nullable(),
  tracking: z.string().nullable(),
  createdAt: Moment,
});
export type BusinessOrder = z.infer<typeof BusinessOrder>;
const ForCompany = BusinessOrder.extend({ shop: Shop });
export type BusinessOrderOfShop = z.infer<typeof ForCompany>;

const OnList = z.object({
  rowId: z.string(),
  name: z.string(),
  /** Made for this company alone. */
  isTheirs: z.boolean(),
  priceCents: Cents,
  /** The next roasts it is in. */
  roasts: z.array(z.object({ id: z.string(), on: Day, orderBy: Moment })),
});

const CompanyInput = z.object({
  name: z.string().trim().min(1).max(100),
  kind: CompanyKind,
  drinkers: z.number().int().min(1).max(5000).nullable(),
  sellsItOn: z.boolean(),
  address: CompanyAddress,
  /** They read what the mail says about the address, and it is right. */
  overruled: z.boolean().default(false),
  deliverNote: z.string().trim().max(300).nullable().default(null),
  email: z.email().max(200),
  phone: z.string().trim().max(30).nullable().default(null),
  grind: Grind.default("whole_bean"),
});
export type CompanyInput = z.input<typeof CompanyInput>;

const one = z.object({ company: z.string().min(1).max(80) });
const oneOrder = one.extend({ number: z.string().min(3).max(20) });

// ---- the company ----------------------------------------------------------------------------------

export const listCompanies = endpoint({
  id: "listCompanies",
  method: "GET",
  path: "/v1/wholesale/companies",
  door: "signed_in",
  what: "The businesses that somebody orders for.",
  answer: z.object({ companies: z.array(z.object({ slug: z.string(), name: z.string() })) }),
});

export const lookAtStart = endpoint({
  id: "lookAtStart",
  method: "GET",
  path: "/v1/wholesale/start",
  door: "everybody",
  what: "How much coffee so many people need, the lowest price for five pounds, and how many roasters bring it there.",
  query: z.object({
    market: z.string().min(1).max(60),
    people: z.coerce.number().int().min(1).max(5000),
    zip: z
      .string()
      .regex(/^\d{5}$/)
      .optional(),
  }),
  answer: z.object({
    bags: z.number(),
    everyWeeks: EveryWeeks,
    cups: z.number(),
    fromCents: Cents.nullable(),
    roasters: z.number(),
    /** What the state calls the paper of whoever sells the coffee on. */
    resale: z.object({ region: z.string(), form: z.string() }).nullable(),
  }),
});
export type StartLook = z.infer<typeof lookAtStart.answer>;

export const openCompany = endpoint({
  id: "openCompany",
  method: "POST",
  path: "/v1/wholesale/companies",
  door: "signed_in",
  what: "Opens a business account (Web 13.9). `with`: the roaster whose own link they came through.",
  once: true,
  body: CompanyInput.extend({
    market: z.string().min(1).max(60),
    with: z.string().max(80).nullable().default(null),
  }),
  answer: z.object({ slug: z.string() }),
});

export const getCompany = endpoint({
  id: "getCompany",
  method: "GET",
  path: "/v1/wholesale/:company",
  door: "signed_in",
  what: "Business details: the company, its people, and the roasters it has an account with.",
  params: one,
  answer: z.object({
    slug: z.string(),
    today: Day,
    details: CompanyInput.omit({ overruled: true }),
    certificate: z.object({ sentAt: Moment }).nullable(),
    /** What the state of its address calls that paper. */
    resaleForm: z.string().nullable(),
    people: z.array(
      z.object({ id: z.string(), email: z.string(), name: z.string().nullable(), isYou: z.boolean() }),
    ),
    invitations: z.array(z.object({ id: z.string(), email: z.string() })),
    accounts: z.array(
      z.object({
        shop: Shop,
        state: AccountNow,
        /** The one that lies with this roaster. */
        certificate: CertificateNow,
      }),
    ),
    /** The number of a bill of ours that is late by two weeks: nothing new until it is paid. */
    unpaid: z.string().nullable(),
  }),
});
export type CompanyPage = z.infer<typeof getCompany.answer>;

export const changeCompany = endpoint({
  id: "changeCompany",
  method: "PUT",
  path: "/v1/wholesale/:company",
  door: "signed_in",
  what: "Business details, all at once. An order that can still be changed goes to the new address.",
  params: one,
  body: CompanyInput,
  answer: Done,
});

export const sendCertificate = endpoint({
  id: "sendCertificate",
  method: "POST",
  path: "/v1/wholesale/:company/certificate",
  door: "signed_in",
  what: "The resale certificate as a photo or a PDF, 10 MB at most. Each roaster of the company looks at it.",
  params: one,
  limit: { most: 20, per: "day" },
  answer: Done,
});

export const inviteColleague = endpoint({
  id: "inviteColleague",
  method: "POST",
  path: "/v1/wholesale/:company/people",
  door: "signed_in",
  what: "Asks a colleague by email to order for this company, too.",
  params: one,
  limit: { most: 20, per: "day" },
  body: z.object({ email: z.email().max(200) }),
  answer: Done,
});
export const removeColleague = endpoint({
  id: "removeColleague",
  method: "DELETE",
  path: "/v1/wholesale/:company/people/:id",
  door: "signed_in",
  what: "Takes somebody out, or an invitation back. Somebody always has to be left.",
  params: one.extend({ id: z.string().min(1).max(80) }),
  query: z.object({ what: z.enum(["person", "invitation"]) }),
  answer: Done,
});
export const lookAtCompanyInvite = endpoint({
  id: "lookAtCompanyInvite",
  method: "GET",
  path: "/v1/wholesale/invitations/:token",
  door: "everybody",
  what: "Who asks somebody to order for a business, behind the link in the email.",
  params: z.object({ token: z.string().min(10).max(300) }),
  answer: z.object({
    company: z.string(),
    slug: z.string(),
    email: z.string(),
    /** The roaster that asks, or the colleague. */
    shop: z.string().nullable(),
    person: z.string().nullable(),
    state: z.object({ is: z.enum(["open", "accepted"]) }),
  }),
});
export const acceptCompanyInvite = endpoint({
  id: "acceptCompanyInvite",
  method: "POST",
  path: "/v1/wholesale/invitations/:token",
  door: "signed_in",
  what: "Whoever holds the link and is signed in orders for this company from now on. The link works once. `into`: it is the same business as one they order for already, so both become one.",
  params: z.object({ token: z.string().min(10).max(300) }),
  body: z.object({ into: z.string().min(1).max(80).nullable().default(null) }),
  answer: z.object({ slug: z.string() }),
});

// ---- ordering --------------------------------------------------------------------------------------

export const listSuppliers = endpoint({
  id: "listSuppliers",
  method: "GET",
  path: "/v1/wholesale/:company/roasters",
  door: "signed_in",
  what: "Roasters who supply businesses (Web 13.10), those with an account first, then the closest.",
  params: one,
  answer: z.object({
    roasters: z.array(
      z.object({
        shop: Shop,
        fromCents: Cents.nullable(),
        weekdays: z.array(z.number()),
        /** Orders close so many days before the roast, at so many minutes after midnight. */
        closes: z.object({ daysBefore: z.number(), minutes: z.number() }).nullable(),
        next: z.object({ roastOn: Day, orderBy: Moment, goesOutOn: Day }).nullable(),
        way: GetsThere.nullable(),
        deliversMiles: z.number().nullable(),
        miles: z.number().nullable(),
        /** null: they have never asked there. */
        state: AccountNow.nullable(),
        samples: z.boolean(),
        coffees: z.array(z.object({ rowId: z.string(), name: z.string(), priceCents: Cents })),
      }),
    ),
  }),
});
export type Suppliers = z.infer<typeof listSuppliers.answer>;

export const getOrderSheet = endpoint({
  id: "getOrderSheet",
  method: "GET",
  path: "/v1/wholesale/:company/sheet",
  door: "signed_in",
  what: "The order sheet (Web 13.11): every coffee with its price, what they usually buy, the last order, and what is on its way.",
  params: one,
  answer: z.object({
    today: Day,
    timeZone: z.string(),
    coffees: z.array(OnList.extend({ shop: Shop, usual: z.boolean(), way: GetsThere })),
    last: z.array(z.object({ rowId: z.string(), bags: z.number() })),
    running: z.array(ForCompany),
    unpaid: z.string().nullable(),
  }),
});
export type OrderSheet = z.infer<typeof getOrderSheet.answer>;

const PricedSheet = z.object({
  orders: z.array(
    z.object({
      shop: Shop,
      roastOn: Day,
      orderBy: Moment,
      goesOutOn: Day,
      way: GetsThere,
      coffeeCents: Cents,
      taxCents: Cents,
      /** The roaster has to say yes to a new business first. */
      asks: z.boolean(),
    }),
  ),
  taxCents: Cents,
  totalCents: Cents,
});
export type PricedSheet = z.infer<typeof PricedSheet>;
export const priceSheet = endpoint({
  id: "priceSheet",
  method: "POST",
  path: "/v1/wholesale/:company/price",
  door: "signed_in",
  what: "What these bags cost with sales tax, and when they leave. Changes nothing.",
  params: one,
  body: z.object({ lines: Lines }),
  answer: PricedSheet,
});

export const placeBusinessOrder = endpoint({
  id: "placeBusinessOrder",
  method: "POST",
  path: "/v1/wholesale/:company/orders",
  door: "signed_in",
  what: "Places the order: one for each roaster and roast. `totalCents` is the amount on the button.",
  once: true,
  params: one,
  body: z.object({
    lines: Lines.min(1),
    totalCents: Cents,
    words: z.string().trim().max(500).nullable().default(null),
  }),
  answer: z.object({ orders: z.array(z.object({ number: z.string(), asks: z.boolean() })) }),
});

/** A roast that was stopped, and this order has bags of it. */
const StoppedInOrder = z.object({
  coffee: z.string(),
  roastedOn: Day,
  kind: z.enum(["quality", "safety"]),
  /** Null: nobody has been told yet. */
  message: z.string().nullable(),
});

/** Its roast was stopped before it left, so it is not in this order anymore. */
const TakenOut = z.object({
  coffee: z.string(),
  bags: z.number(),
  roastedOn: Day,
  kind: z.enum(["quality", "safety"]),
});

export const getBusinessOrder = endpoint({
  id: "getBusinessOrder",
  method: "GET",
  path: "/v1/wholesale/:company/orders/:number",
  door: "signed_in",
  what: "One order of a business.",
  params: oneOrder,
  answer: ForCompany.extend({
    today: Day,
    bill: z.string().nullable(),
    credits: z.array(z.object({ coffeeCents: Cents, taxCents: Cents, because: z.string() })),
    /** It has left, and nobody should serve these bags. */
    stopped: z.array(StoppedInOrder),
    takenOut: z.array(TakenOut),
    mayCancel: z.boolean(),
    mayChange: z.boolean(),
    /** What can be in the same roast. */
    list: z.array(OnList),
    shipTo: CompanyAddress.extend({ recipient: z.string() }),
  }),
});
export type BusinessOrderPage = z.infer<typeof getBusinessOrder.answer>;

export const changeBusinessOrder = endpoint({
  id: "changeBusinessOrder",
  method: "PUT",
  path: "/v1/wholesale/:company/orders/:number",
  door: "signed_in",
  what: "Other bags in the same roast, until orders for it close.",
  params: oneOrder,
  body: z.object({ lines: Lines.min(1) }),
  answer: Done,
});
export const cancelBusinessOrder = endpoint({
  id: "cancelBusinessOrder",
  method: "DELETE",
  path: "/v1/wholesale/:company/orders/:number",
  door: "signed_in",
  what: "Takes an order back until orders for its roast close. For a regular one this is “Skip next”.",
  params: oneOrder,
  answer: Done,
});

export const askForSample = endpoint({
  id: "askForSample",
  method: "POST",
  path: "/v1/wholesale/:company/samples",
  door: "signed_in",
  what: "“Free sample”: one bag of one coffee, once from each roaster that offers it.",
  once: true,
  params: one,
  body: z.object({ shopId: z.uuid(), rowId: z.uuid() }),
  answer: z.object({ number: z.string() }),
});

export const suggestForEvent = endpoint({
  id: "suggestForEvent",
  method: "GET",
  path: "/v1/wholesale/:company/event",
  door: "signed_in",
  what: "How much coffee an event needs, from which roast, until when the roaster has to be asked, and what it costs.",
  params: one,
  query: z.object({
    on: Day.optional(),
    people: z.coerce.number().int().min(1).max(20_000).optional(),
    shopId: z.uuid().optional(),
  }),
  answer: z.object({
    today: Day,
    roasters: z.array(Shop),
    shopId: z.string().nullable(),
    bags: z.number(),
    /** Null: no roast fits before this day. */
    plan: z
      .object({
        lines: z.array(BagLine),
        roastOn: Day,
        askBy: Day,
        goesOutOn: Day,
        way: GetsThere,
        coffeeCents: Cents,
        taxCents: Cents,
        isLate: z.boolean(),
      })
      .nullable(),
    /** Their roasts are known four weeks ahead: from this day on they can be asked. */
    askFrom: Day.nullable(),
  }),
});
export type EventLook = z.infer<typeof suggestForEvent.answer>;
export const askForEvent = endpoint({
  id: "askForEvent",
  method: "POST",
  path: "/v1/wholesale/:company/event",
  door: "signed_in",
  what: "Asks a roaster for coffee for an event. Nothing is owed before it says yes.",
  once: true,
  params: one,
  body: z.object({
    on: Day,
    people: z.number().int().min(1).max(20_000),
    shopId: z.uuid(),
    words: z.string().trim().max(1000).default(""),
  }),
  answer: z.object({ number: z.string() }),
});

// ---- regular orders --------------------------------------------------------------------------------

const RegularLine = z.object({
  rowId: z.string(),
  name: z.string(),
  bags: z.number(),
  /** `sold_out`: it comes back by itself. `over`: it does not. */
  state: z.object({ is: z.enum(["here", "sold_out", "over"]) }),
});
const RegularBusiness = z.object({
  id: z.string(),
  shop: Shop,
  everyWeeks: EveryWeeks,
  /** The day of the week of its rhythm. */
  weekday: z.number(),
  lines: z.array(RegularLine),
  state: BusinessRegularNow,
  /** Orders for this roast have closed, so its bags come, also if somebody pauses or stops it now. */
  stillComes: Day.nullable(),
  /** The roaster stops selling here after this day, and the regular order ends with it. */
  sellsUntil: Day.nullable(),
});
export type RegularBusiness = z.infer<typeof RegularBusiness>;
export const listBusinessRegulars = endpoint({
  id: "listBusinessRegulars",
  method: "GET",
  path: "/v1/wholesale/:company/regular",
  door: "signed_in",
  what: "Regular orders (Web 13.12), and what a new one can have in it.",
  params: one,
  answer: z.object({
    today: Day,
    regular: z.array(RegularBusiness),
    roasters: z.array(z.object({ shop: Shop, coffees: z.array(OnList) })),
    unpaid: z.string().nullable(),
  }),
});
export type BusinessRegularsPage = z.infer<typeof listBusinessRegulars.answer>;

const RegularInput = z.object({
  lines: Lines.min(1),
  everyWeeks: EveryWeeks,
  /** The roast day it begins with. */
  firstOn: Day,
});
export const beginBusinessRegular = endpoint({
  id: "beginBusinessRegular",
  method: "POST",
  path: "/v1/wholesale/:company/regular",
  door: "signed_in",
  what: "A new regular order at one roaster that has said yes to this company.",
  once: true,
  params: one,
  body: RegularInput.extend({ shopId: z.uuid() }),
  answer: z.object({ id: z.string() }),
});
const oneRegular = one.extend({ id: z.uuid() });
export const changeBusinessRegular = endpoint({
  id: "changeBusinessRegular",
  method: "PUT",
  path: "/v1/wholesale/:company/regular/:id",
  door: "signed_in",
  what: "Other bags, another rhythm or another day, from the next turn on that can still be changed.",
  params: oneRegular,
  body: RegularInput,
  answer: Done,
});
export const setBusinessRegular = endpoint({
  id: "setBusinessRegular",
  method: "POST",
  path: "/v1/wholesale/:company/regular/:id",
  door: "signed_in",
  what: "Pauses it, lets it go on, or stops it.",
  params: oneRegular,
  body: z.discriminatedUnion("to", [
    z.object({ to: z.literal("pause"), until: Day.nullable().default(null) }),
    z.object({ to: z.literal("go_on") }),
    z.object({ to: z.literal("stop") }),
  ]),
  answer: Done,
});

// ---- bills -----------------------------------------------------------------------------------------

const BillLine = z.object({
  number: z.string(),
  /** "2027-04": the month it collects. Null: one delivery. */
  month: z.string().nullable(),
  state: InvoiceNow,
  issuedOn: Day.nullable(),
  dueOn: Day,
  coffeeCents: Cents,
  taxCents: Cents,
  totalCents: Cents,
});
const BillItem = z.object({
  order: z.string(),
  outAt: Moment.nullable(),
  shop: z.string(),
  lines: z.array(BagLine),
  coffeeCents: Cents,
  taxCents: Cents,
});
const BillCredit = z.object({
  order: z.string(),
  shop: z.string(),
  coffeeCents: Cents,
  taxCents: Cents,
  because: z.string(),
});
const BankFee = z.object({ rateBps: z.number(), mostCents: Cents });
export const listBusinessBills = endpoint({
  id: "listBusinessBills",
  method: "GET",
  path: "/v1/wholesale/:company/invoices",
  door: "signed_in",
  what: "Everything that was billed (Web 13.14), the last one first.",
  params: one,
  answer: z.object({
    bills: z.array(
      BillLine.extend({
        /** Whose coffee it is. */
        shops: z.array(z.string()),
        /** False: it is paid to the roaster. */
        payHere: z.boolean(),
        mayPay: z.boolean(),
      }),
    ),
    bank: BankFee,
  }),
});

export const getBusinessBill = endpoint({
  id: "getBusinessBill",
  method: "GET",
  path: "/v1/wholesale/:company/invoices/:number",
  door: "signed_in",
  what: "One bill with everything on it, and how to pay it.",
  params: oneOrder,
  answer: BillLine.extend({
    company: z.object({ name: z.string(), address: CompanyAddress, email: z.string() }),
    shops: z.array(Shop.extend({ address: z.string().nullable(), phone: z.string().nullable() })),
    items: z.array(BillItem),
    credits: z.array(BillCredit),
    payHere: z.boolean(),
    /** The roaster's own words. */
    howToPay: z.string().nullable(),
    /** null: nothing on it can be paid here now. */
    payment: z.object({ browserKey: z.string(), scriptUrl: z.string() }).nullable(),
    bank: BankFee,
    timeZone: z.string(),
  }),
});
export type BusinessBillPage = z.infer<typeof getBusinessBill.answer>;

export const payBusinessBill = endpoint({
  id: "payBusinessBill",
  method: "POST",
  path: "/v1/wholesale/:company/invoices/:number/pay",
  door: "signed_in",
  what: "Pays a bill of ours by card, or by a bank transfer that takes some days.",
  once: true,
  params: oneOrder,
  body: z.object({ cardToken: z.string().min(1).max(200), totalCents: Cents }),
  answer: z.discriminatedUnion("status", [
    z.object({ status: z.literal("paid") }),
    z.object({ status: z.literal("on_its_way") }),
    z.object({ status: z.literal("bank_asks"), browserSecret: z.string() }),
    z.object({ status: z.literal("declined"), because: DeclineReason }),
  ]),
});
export const saidBillSent = endpoint({
  id: "saidBillSent",
  method: "POST",
  path: "/v1/wholesale/:company/invoices/:number/sent",
  door: "signed_in",
  what: "They have paid the roaster directly. The roaster looks at its bank and says when it is there.",
  params: oneOrder,
  answer: Done,
});

// ---- the roaster -----------------------------------------------------------------------------------

const shop = z.object({ shop: z.string().min(1).max(80) });
const ofShop = shop.extend({ id: z.uuid() });
const oneAtShop = shop.extend({ number: z.string().min(3).max(20) });
const Company = z.object({
  name: z.string(),
  kind: CompanyKind,
  drinkers: z.number().nullable(),
  sellsItOn: z.boolean(),
});
const Usual = z.array(z.object({ pounds: z.number(), everyWeeks: EveryWeeks }));
const Rates = z.object({ firstBps: z.number(), laterBps: z.number(), firstMonths: z.number() });
const ShopOrder = BusinessOrder.extend({ company: Company.extend({ accountId: z.string() }) });
export type ShopBusinessOrder = z.infer<typeof ShopOrder>;
const Offer = z.object({
  takesNew: z.boolean(),
  deliversMiles: z.number().int().min(1).max(50).nullable(),
  ships: z.boolean(),
  pickup: z.boolean(),
  samples: z.boolean(),
  howToPay: z.string().trim().max(500).nullable(),
});

export const listBusinessAccounts = endpoint({
  id: "listBusinessAccounts",
  method: "GET",
  path: "/v1/roaster/:shop/wholesale",
  door: "manager",
  what: "The businesses of a roaster (Web 13.4), and how it supplies them. `offer` null: it has not begun.",
  params: shop,
  answer: z.object({
    today: Day,
    offer: Offer.extend({ rates: Rates }).nullable(),
    /** What we take of accounts that find it here, for the yes at the start. */
    ratesNow: Rates,
    accounts: z.array(
      Company.extend({
        id: z.string(),
        state: AccountNow,
        broughtBy: z.enum(["roastery", "eightblocks"]),
        usual: Usual,
        owesCents: Cents,
        /** They sent a certificate that nobody here has looked at. */
        newCertificate: z.boolean(),
      }),
    ),
    asks: z.array(ShopOrder),
  }),
});
export type BusinessAccounts = z.infer<typeof listBusinessAccounts.answer>;

export const saveWholesaleOffer = endpoint({
  id: "saveWholesaleOffer",
  method: "PUT",
  path: "/v1/roaster/:shop/wholesale",
  door: "manager",
  what: "How the shop supplies businesses. The first time it says yes to our rates, and names the ones it saw.",
  params: shop,
  body: Offer.extend({ agreesTo: Rates.nullable().default(null) }),
  answer: Done,
});

const Terms = z.object({ pays: Pays, payDays: z.number().int().min(1).max(90).nullable().default(null) });
export const addBusinessAccount = endpoint({
  id: "addBusinessAccount",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/accounts",
  door: "manager",
  what: "“Add an account”: a business that buys there already. It costs the shop nothing, and gets an invitation by email.",
  once: true,
  params: shop,
  limit: { most: 60, per: "day" },
  body: CompanyInput.omit({ overruled: true })
    .extend(Terms.shape)
    .extend({
      certificateFrom: Day.nullable().default(null),
      note: z.string().trim().max(1000).nullable().default(null),
    }),
  answer: z.object({ id: z.string() }),
});

export const getBusinessAccount = endpoint({
  id: "getBusinessAccount",
  method: "GET",
  path: "/v1/roaster/:shop/wholesale/accounts/:id",
  door: "manager",
  what: "One account: who it is, how it pays, its certificate, prices, orders and bills.",
  params: ofShop,
  answer: z.object({
    id: z.string(),
    today: Day,
    state: AccountNow,
    broughtBy: z.enum(["roastery", "eightblocks"]),
    /** What we take of its coffee today, and from this day on. */
    rate: z.object({
      nowBps: z.number(),
      later: z.object({ from: Day, bps: z.number() }).nullable(),
    }),
    company: Company.extend({
      address: CompanyAddress,
      deliverNote: z.string().nullable(),
      email: z.string(),
      phone: z.string().nullable(),
      grind: Grind,
      /** Somebody of the company has an account here. False: they get everything by email. */
      joined: z.boolean(),
    }),
    way: GetsThere.nullable(),
    miles: z.number().nullable(),
    askedWords: z.string().nullable(),
    askedAt: Moment,
    certificate: z.object({
      from: Day.nullable(),
      state: CertificateNow,
      /** They have sent one that nobody here has looked at. */
      isNew: z.boolean(),
      /** Opens for a short while. */
      url: z.string().nullable(),
    }),
    note: z.string().nullable(),
    usual: Usual,
    regular: z.array(
      z.object({
        everyWeeks: EveryWeeks,
        paused: z.boolean(),
        lines: z.array(RegularLine.omit({ state: true })),
      }),
    ),
    list: z.array(OnList),
    orders: z.array(BusinessOrder),
    bills: z.array(BillLine.extend({ payHere: z.boolean() })),
    timeZone: z.string(),
  }),
});
export type BusinessAccountPage = z.infer<typeof getBusinessAccount.answer>;

export const answerBusinessAccount = endpoint({
  id: "answerBusinessAccount",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/accounts/:id/answer",
  door: "manager",
  what: "“Approve” with how they pay, or no with a reason.",
  params: ofShop,
  body: z.discriminatedUnion("say", [
    Terms.extend({ say: z.literal("yes") }),
    z.object({ say: z.literal("no"), words: z.string().trim().max(500).nullable().default(null) }),
  ]),
  answer: Done,
});
export const changeBusinessAccount = endpoint({
  id: "changeBusinessAccount",
  method: "PUT",
  path: "/v1/roaster/:shop/wholesale/accounts/:id",
  door: "manager",
  what: "How they pay from the next bill on, the certificate that the shop holds, and a note only for the shop.",
  params: ofShop,
  body: Terms.extend({
    certificateFrom: Day.nullable(),
    note: z.string().trim().max(1000).nullable(),
  }),
  answer: Done,
});
export const closeBusinessAccount = endpoint({
  id: "closeBusinessAccount",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/accounts/:id/state",
  door: "manager",
  what: "Closes an account, or opens it again. What is owed stays owed.",
  params: ofShop,
  body: z.object({ to: z.enum(["closed", "open"]) }),
  answer: Done,
});

const WholesaleRow = z.object({
  id: z.string(),
  name: z.string(),
  /** Null: only one account gets it. */
  priceCents: Cents.nullable(),
  onlyFor: z.string().nullable(),
  /** The coffee is sold out or off the shelf, so nobody can order it. */
  isGone: z.boolean(),
  notes: z.array(z.string()),
  roastLevel: z.string().nullable(),
  decaf: z.boolean(),
});
export const getWholesalePrices = endpoint({
  id: "getWholesalePrices",
  method: "GET",
  path: "/v1/roaster/:shop/wholesale/prices",
  door: "manager",
  what: "The price list for five pounds, with a price of its own for each account (Web 13.5).",
  params: shop,
  answer: z.object({
    today: Day,
    /** For the list on paper. */
    contact: z.object({ address: z.string().nullable(), phone: z.string().nullable() }),
    offer: Offer.nullable(),
    rows: z.array(WholesaleRow),
    accounts: z.array(z.object({ id: z.string(), name: z.string() })),
    own: z.array(z.object({ accountId: z.string(), rowId: z.string(), priceCents: Cents })),
    /** Coffees that are not on the list. */
    more: z.array(z.object({ id: z.string(), name: z.string() })),
  }),
});
export type WholesalePrices = z.infer<typeof getWholesalePrices.answer>;
export const saveWholesalePrices = endpoint({
  id: "saveWholesalePrices",
  method: "PUT",
  path: "/v1/roaster/:shop/wholesale/prices",
  door: "manager",
  what: "List prices, and prices of one account. Null for an account is the list price again.",
  params: shop,
  body: z.object({
    prices: z
      .array(
        z.object({
          rowId: z.uuid(),
          accountId: z.uuid().nullable(),
          priceCents: z.number().int().min(100).max(100_000).nullable(),
        }),
      )
      .min(1)
      .max(500),
  }),
  answer: Done,
});
export const addWholesaleCoffee = endpoint({
  id: "addWholesaleCoffee",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/coffees",
  door: "manager",
  what: "Puts a coffee of the shop on the list, or a blend that only one account gets.",
  params: shop,
  body: z.discriminatedUnion("what", [
    z.object({
      what: z.literal("coffee"),
      coffeeId: z.uuid(),
      priceCents: z.number().int().min(100).max(100_000),
    }),
    z.object({
      what: z.literal("blend"),
      name: z.string().trim().min(1).max(100),
      accountId: z.uuid(),
      priceCents: z.number().int().min(100).max(100_000),
    }),
  ]),
  answer: z.object({ id: z.string() }),
});
export const removeWholesaleCoffee = endpoint({
  id: "removeWholesaleCoffee",
  method: "DELETE",
  path: "/v1/roaster/:shop/wholesale/coffees/:id",
  door: "manager",
  what: "Takes a coffee off the list. Orders that are placed keep it.",
  params: ofShop,
  answer: Done,
});

export const getWholesaleWeek = endpoint({
  id: "getWholesaleWeek",
  method: "GET",
  path: "/v1/roaster/:shop/wholesale/week",
  door: "staff",
  what: "Everything for businesses in the roasts of one week (Web 13.6), and what waits for an answer.",
  params: shop,
  query: z.object({ from: Day.optional() }),
  answer: z.object({
    today: Day,
    monday: Day,
    orders: z.array(ShopOrder),
    asks: z.array(ShopOrder),
    timeZone: z.string(),
  }),
});
export type WholesaleWeek = z.infer<typeof getWholesaleWeek.answer>;

export const getWholesaleOrder = endpoint({
  id: "getWholesaleOrder",
  method: "GET",
  path: "/v1/roaster/:shop/wholesale/orders/:number",
  door: "staff",
  what: "One order of a business, for the shop.",
  params: oneAtShop,
  answer: ShopOrder.extend({
    today: Day,
    shipTo: CompanyAddress.extend({ recipient: z.string() }),
    deliverNote: z.string().nullable(),
    email: z.string(),
    phone: z.string().nullable(),
    /** Nobody of the company ordered it here: the shop typed it. */
    typed: z.boolean(),
    bill: z.string().nullable(),
    credits: z.array(z.object({ coffeeCents: Cents, taxCents: Cents, because: z.string() })),
    /** Bags in it from a stopped roast. As long as it is here, all of it stays. */
    stopped: z.array(StoppedInOrder),
    takenOut: z.array(TakenOut),
    /** They are new here, and a yes to what they ask for opens an account for them. */
    opensAccount: z.boolean(),
    list: z.array(OnList),
  }),
});
export type WholesaleOrderPage = z.infer<typeof getWholesaleOrder.answer>;
export const typeWholesaleOrder = endpoint({
  id: "typeWholesaleOrder",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/accounts/:id/orders",
  door: "staff",
  what: "An order that came by phone or as a text.",
  once: true,
  params: ofShop,
  body: z.object({ lines: Lines.min(1) }),
  answer: z.object({ numbers: z.array(z.string()) }),
});
export const answerWholesaleOrder = endpoint({
  id: "answerWholesaleOrder",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/orders/:number/answer",
  door: "manager",
  what: "Yes or no to an event or a sample. A yes can change the bags.",
  params: oneAtShop,
  body: z.object({
    yes: z.boolean(),
    bags: Lines.optional(),
    words: z.string().trim().max(500).nullable().default(null),
  }),
  answer: Done,
});
export const wholesaleWentOut = endpoint({
  id: "wholesaleWentOut",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/out",
  door: "staff",
  what: "“It went out”: these orders stand on a bill now, and each company hears it ten minutes later.",
  params: shop,
  body: z.object({
    numbers: z.array(z.string().min(3).max(20)).min(1).max(100),
    tracking: z.string().trim().max(60).nullable().default(null),
  }),
  answer: Done,
});
export const wholesaleNotOut = endpoint({
  id: "wholesaleNotOut",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/orders/:number/not-out",
  door: "staff",
  what: "“Take it back”, within ten minutes.",
  params: oneAtShop,
  answer: Done,
});
export const callOffWholesaleOrder = endpoint({
  id: "callOffWholesaleOrder",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/orders/:number/call-off",
  door: "manager",
  what: "The shop cannot make it. The company reads why.",
  params: oneAtShop,
  body: z.object({ words: z.string().trim().min(3).max(500) }),
  answer: Done,
});
export const takeOffWholesale = endpoint({
  id: "takeOffWholesale",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/orders/:number/take-off",
  door: "manager",
  what: "Something was wrong with a delivery: so much of the coffee comes off its bill, or off the next one.",
  once: true,
  params: oneAtShop,
  body: z.object({ coffeeCents: z.number().int().min(1), words: z.string().trim().min(3).max(300) }),
  answer: Done,
});

const ShopBill = BillLine.extend({
  company: z.string(),
  /** False: it is paid to the shop. */
  payHere: z.boolean(),
  mayRemind: z.boolean(),
  remindedAt: Moment.nullable(),
});
export const listWholesaleBills = endpoint({
  id: "listWholesaleBills",
  method: "GET",
  path: "/v1/roaster/:shop/wholesale/invoices",
  door: "numbers",
  what: "The bills of a shop, and its part of ours (Web 13.7).",
  params: shop,
  answer: z.object({ today: Day, bills: z.array(ShopBill) }),
});
export type WholesaleBills = z.infer<typeof listWholesaleBills.answer>;
export const getWholesaleBill = endpoint({
  id: "getWholesaleBill",
  method: "GET",
  path: "/v1/roaster/:shop/wholesale/invoices/:number",
  door: "numbers",
  what: "One bill as the shop sees it: only its own coffee, and what it gets of it.",
  params: oneAtShop,
  answer: ShopBill.extend({
    today: Day,
    timeZone: z.string(),
    shop: z.object({ name: z.string(), address: z.string().nullable(), phone: z.string().nullable() }),
    address: CompanyAddress,
    email: z.string(),
    howToPay: z.string().nullable(),
    items: z.array(BillItem),
    credits: z.array(BillCredit),
    /** Null until it is paid here: our part and the fee of the card or the transfer. */
    gets: z.object({ feeCents: Cents, cardFeeCents: Cents, amountCents: Cents }).nullable(),
  }),
});
export type WholesaleBillPage = z.infer<typeof getWholesaleBill.answer>;
export const setWholesaleBill = endpoint({
  id: "setWholesaleBill",
  method: "POST",
  path: "/v1/roaster/:shop/wholesale/invoices/:number",
  door: "manager",
  what: "“It arrived”, “It did not arrive”, or “Send a reminder”, for a bill that is paid to the shop.",
  params: oneAtShop,
  body: z.object({ what: z.enum(["arrived", "not_arrived", "remind"]) }),
  answer: Done,
});
