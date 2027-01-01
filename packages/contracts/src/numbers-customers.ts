import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";
import { shop } from "./fields";

// The owner's numbers: who buys, who comes back, and who came from us (Web 15.6, 15.7).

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
export const getRegulars = endpoint({
  id: "getRegulars",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/customers",
  door: "numbers",
  what: "Who comes back. An accountant reads no names.",
  params: shop,
  answer: CustomersPage,
});
export const listOwnCustomers = endpoint({
  id: "listOwnCustomers",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/own-customers",
  door: "manager",
  what: "Everybody from the shop’s own files, for its own list. Nobody whom we brought is in it.",
  params: shop,
  answer: z.object({
    people: z.array(
      z.object({
        name: z.string().nullable(),
        email: z.string(),
        mayWrite: z.boolean(),
        firstOn: Day.nullable(),
        lastOn: Day.nullable(),
        orders: z.number(),
        cents: Cents,
      }),
    ),
  }),
});
export const getRegular = endpoint({
  id: "getRegular",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/customers/:person",
  door: "manager",
  what: "One regular who has gone quiet, before somebody writes to them.",
  params: shop.extend({ person: z.string().max(80) }),
  answer: RegularLook,
});
export const writeToRegular = endpoint({
  id: "writeToRegular",
  method: "POST",
  path: "/v1/roaster/:shop/numbers/customers/:person/message",
  door: "manager",
  what: "One message to a regular who allowed it. At most one in 90 days.",
  params: shop.extend({ person: z.string().max(80) }),
  body: z.object({ body: z.string().trim().min(1).max(1000), withUsual: z.boolean() }),
  answer: Done,
  once: true,
});
export const getHere = endpoint({
  id: "getHere",
  method: "GET",
  path: "/v1/roaster/:shop/numbers/eightblocks",
  door: "numbers",
  what: "What Eight Blocks brought in four weeks, and what it cost.",
  params: shop,
  answer: HerePage,
});
