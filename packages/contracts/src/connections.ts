import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";
import { CostKind } from "./numbers-pages";

// The shop system, the register and the bank of a roaster hand in their numbers by themselves (Web 18.6, 17.9). Changed by owner
// and manager, seen by everybody who may see the numbers.

const shop = z.object({ shop: z.string().max(80) });
const byId = shop.extend({ id: z.uuid() });
export const StoreSource = z.enum(["shopify", "square"]);
export type StoreSource = z.infer<typeof StoreSource>;

export const askToConnect = endpoint({
  id: "askToConnect",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/connections",
  door: "manager",
  what: "The page at Shopify or Square on which the owner lets us read their orders. Nothing is connected before they say yes there.",
  params: shop,
  body: z.object({
    source: StoreSource,
    /** "blue-door.myshopify.com", or how people write it. Only Shopify asks for it. */
    store: z.string().trim().max(300).nullable(),
    places: z
      .array(z.enum(["counter", "website"]))
      .min(1)
      .max(2),
    /** Also who bought, to see who comes back. */
    people: z.boolean(),
  }),
  answer: z.object({ url: z.string() }),
});
export const finishConnecting = endpoint({
  id: "finishConnecting",
  method: "POST",
  path: "/v1/me/connections/:source",
  door: "signed_in",
  what: "They come back from there with an answer in the address. It counts for twenty minutes, and only for the person who asked.",
  params: z.object({ source: StoreSource }),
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

export const storeNews = endpoint({
  id: "storeNews",
  method: "POST",
  path: "/v1/shop/webhooks/shopify",
  door: "machine",
  what: "What Shopify has to pass on about the customers of a connected store: one asks what is known, or everything goes.",
  answer: z.object({ received: z.literal(true) }),
});
