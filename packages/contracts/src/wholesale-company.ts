import type { BusinessRegularNow as RegularInCore } from "@eightblocks/core/live";
import { z } from "zod";
import { DeclineReason } from "./buying";
import { Cents, Day, Done, EveryWeeks, Moment } from "./common";
import { endpoint } from "./endpoint";
import { AccountNow, BusinessLine, BusinessOrder, CertificateNow, GetsThere } from "./wholesale";
import {
  BillCredit,
  BillItem,
  BillLine,
  CompanyAddress,
  CompanyInput,
  Lines,
  OnList,
  RegularLine,
  StoppedInOrder,
  TakenOut,
} from "./wholesale-parts";

// A business that buys 5 lb bags: itself, its orders, its regular orders and its bills (Web 13.8 to 13.14).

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
const Shop = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  market: z.string(),
  timeZone: z.string(),
});
const ForCompany = BusinessOrder.extend({ shop: Shop });
export type BusinessOrderOfShop = z.infer<typeof ForCompany>;
const one = z.object({ company: z.string().min(1).max(80) });
const oneOrder = one.extend({ number: z.string().min(3).max(20) });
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
        lines: z.array(BusinessLine),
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
