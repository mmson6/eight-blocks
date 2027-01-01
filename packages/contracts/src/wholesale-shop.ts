import { z } from "zod";
import { Cents, Day, Done, EveryWeeks, Grind, Moment } from "./common";
import { endpoint } from "./endpoint";
import { shop } from "./fields";
import { AccountNow, BusinessOrder, CertificateNow, CompanyKind, GetsThere, Pays } from "./wholesale";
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

// The roaster of a business: its accounts, its prices, the bags of a week, and its bills (Web 13.4 to 13.7).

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
