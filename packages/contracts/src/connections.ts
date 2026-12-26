import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";
import { CostKind } from "./numbers-pages";

// The shop system, the register and the bank of a roaster hand in their numbers by themselves (Web 18.6, 17.9). Changed by owner
// and manager, seen by everybody who may see the numbers.

const shop = z.object({ shop: z.string().max(80) });
const byId = shop.extend({ id: z.uuid() });
const places = z
  .array(z.enum(["counter", "website"]))
  .min(1)
  .max(2);

export const connectShopify = endpoint({
  id: "connectShopify",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/connections/shopify",
  door: "manager",
  what: "The key of an app that the shop has made in its own Shopify account. We try it, and keep it only when it opens the orders. Else `why` says what is missing there.",
  params: shop,
  body: z.object({
    /** "blue-door.myshopify.com", or how people write it. */
    store: z.string().trim().min(1).max(300),
    id: z.string().trim().min(1).max(200),
    secret: z.string().trim().min(1).max(200),
    places,
    /** Also who bought, to see who comes back. */
    people: z.boolean(),
  }),
  answer: Done,
});
export const askSquare = endpoint({
  id: "askSquare",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/connections/square",
  door: "manager",
  what: "The page at Square on which the owner lets us read their orders. Nothing is connected before they say yes there.",
  params: shop,
  body: z.object({ places }),
  answer: z.object({ url: z.string() }),
});
export const finishSquare = endpoint({
  id: "finishSquare",
  method: "POST",
  path: "/v1/me/connections/square",
  door: "signed_in",
  what: "They come back from there with an answer in the address. It counts for twenty minutes, and only for the person who asked.",
  body: z.object({
    query: z.record(z.string().max(60), z.string().max(3000)).refine((q) => Object.keys(q).length <= 20),
  }),
  answer: z.object({ shop: z.string() }),
});
export const disconnect = endpoint({
  id: "disconnect",
  method: "DELETE",
  path: "/v1/roaster/:shop/numbers/connections/:id",
  door: "manager",
  what: "We give the key back and stop reading. What came in stays.",
  params: byId,
  answer: Done,
});

export const askBank = endpoint({
  id: "askBank",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/bank/window",
  door: "manager",
  what: "What the page needs to open the window of their bank. We never see the name or the password for it.",
  params: shop,
  answer: z.object({
    browserKey: z.string(),
    scriptUrl: z.string(),
    browserSecret: z.string(),
    /** Proves later that this person has opened the window for this shop. */
    pass: z.string(),
  }),
});
export const finishBank = endpoint({
  id: "finishBank",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/bank",
  door: "manager",
  what: "The accounts that they have picked in it. None: they have closed it.",
  params: shop,
  body: z.object({ pass: z.string().max(1000) }),
  answer: z.object({ accounts: z.number() }),
});

export const BankPage = z.object({
  accounts: z.array(z.object({ id: z.string(), name: z.string(), lastAt: z.iso.datetime().nullable() })),
  payments: z.array(
    z.object({
      id: z.string(),
      on: Day,
      /** "Royal Coffee" */
      name: z.string(),
      /** "ROYAL COFFEE INC ACH DEBIT 051327" */
      description: z.string(),
      cents: Cents,
      /** What we would say. Null: we do not know. */
      guess: z.union([CostKind, z.literal("leave_out")]).nullable(),
      /** So many others of this payee wait, and get the same answer. */
      also: z.number(),
    }),
  ),
  balance: z.object({ on: Day, cents: Cents }).nullable(),
});
export type BankPage = z.infer<typeof BankPage>;
export const getBankPage = endpoint({
  id: "getBankPage",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/bank",
  door: "numbers",
  what: "Payments that left the bank, and nobody has said what they were for.",
  params: shop,
  answer: BankPage,
});
export const explainPayment = endpoint({
  id: "explainPayment",
  method: "PUT",
  path: "/v1/roaster/:shop/numbers/bank/payments/:id",
  door: "manager",
  what: "What it was for. The answer counts for the others of the same payee, too, and from now on.",
  params: byId,
  body: z.object({ as: z.union([CostKind, z.literal("leave_out")]) }),
  answer: z.object({
    also: z.number(),
    /** The cost of a machine: how many years will it last? */
    askYears: z.string().nullable(),
  }),
});

const person = z.object({ email: z.string().trim().toLowerCase().max(200) });
export const whatIsKnown = endpoint({
  id: "whatIsKnown",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/own-customers/known",
  door: "manager",
  what: "A customer of the shop's own store asks what is known about them. The address stands in the body, so it is in no list of addresses.",
  params: shop,
  body: person,
  answer: z.object({
    person: z
      .object({
        name: z.string().nullable(),
        email: z.string(),
        firstOn: Day.nullable(),
        lastOn: Day.nullable(),
        orders: z.number(),
        cents: Cents,
        bought: z.array(z.string()),
      })
      .nullable(),
  }),
});
export const forgetCustomer = endpoint({
  id: "forgetCustomer",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/own-customers/forget",
  door: "manager",
  what: "Name and address go at once. The sums stay, and nobody can say any more whose they were.",
  params: shop,
  body: person,
  answer: Done,
});
