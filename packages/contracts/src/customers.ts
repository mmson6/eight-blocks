import { z } from "zod";
import { Day, Done, EveryWeeks, Moment, Photo } from "./common";
import { endpoint } from "./endpoint";

// Who buys at a shop, a few words to its followers, and how well it keeps its promises (Web 13.1 to 13.3). Between the shop and us.

const shop = z.object({ shop: z.string() });

// ---- Customers (13.1) ----------------------------------------------------------------------------

export const CustomersToShow = z.enum(["all", "regulars", "away", "yours", "ours"]);
export type CustomersToShow = z.infer<typeof CustomersToShow>;
/** Who brought them: the shop's code by the register, its own link, a list of its customers, or we. */
export const CameFrom = z.enum(["qr", "link", "list", "hereabouts"]);
const Customer = z.object({
  /** "Hana Lindqvist". The page shows the first name and a letter. */
  name: z.string(),
  cameFrom: CameFrom,
  orders: z.number(),
  lastOn: Day,
  usually: z.string().nullable(),
  /** Only of people the shop brought itself. */
  email: z.string().nullable(),
  /** The last order. A message through us is about an order. */
  lastOrder: z.string(),
  /** It comes by itself every so many weeks. */
  everyWeeks: EveryWeeks.nullable(),
});

export const listCustomers = endpoint({
  id: "listCustomers",
  method: "GET",
  path: "/v1/roaster/:shop/customers",
  door: "manager",
  what: "Who bought here, whoever bought most often first. An email only of people the shop brought.",
  params: shop,
  query: z.object({
    show: CustomersToShow.default("all"),
    from: z.coerce.number().int().min(0).max(100_000).default(0),
  }),
  answer: z.object({
    today: Day,
    counts: z.record(CustomersToShow, z.number()),
    /** "Not seen in 45 days" */
    awayDays: z.number(),
    /** From so many purchases on somebody is a regular. */
    regularFrom: z.number(),
    customers: z.array(Customer),
    /** Where the next page begins. */
    next: z.number().nullable(),
  }),
});
export type CustomersOfShop = z.infer<typeof listCustomers.answer>;
export type CustomerOfShop = CustomersOfShop["customers"][number];

export const takeCustomers = endpoint({
  id: "takeCustomers",
  method: "GET",
  path: "/v1/roaster/:shop/customers/yours",
  door: "manager",
  what: "Everybody the shop brought itself, for its own file.",
  params: shop,
  answer: z.object({ customers: z.array(Customer) }),
});

// ---- News to followers (13.2) --------------------------------------------------------------------

export const NewsAbout = z.enum(["new_coffee", "just_roasted", "closed_days"]);
export type NewsAbout = z.infer<typeof NewsAbout>;
export const NewsWish = z.object({
  about: NewsAbout,
  coffeeId: z.uuid().nullable(),
  body: z.string().trim().min(1).max(400),
});

export const getNews = endpoint({
  id: "getNews",
  method: "GET",
  path: "/v1/roaster/:shop/news",
  door: "manager",
  what: "How many would read it, from when on the shop may write again, and what it wrote before.",
  params: shop,
  answer: z.object({
    today: Day,
    timeZone: z.string(),
    /** Followers who want news and have not stopped them. */
    readers: z.number(),
    coffees: z.array(z.object({ id: z.string(), name: z.string(), photo: Photo.nullable() })),
    /** The morning on which it would go out, at eight. */
    goesOutOn: Day,
    /** Two in thirty days are the most. Null: now. */
    mayWriteAt: Moment.nullable(),
    news: z.array(
      z.object({
        id: z.string(),
        about: NewsAbout,
        coffee: z.string().nullable(),
        body: z.string(),
        goesOutOn: Day,
        /** Nobody has it yet, so it can be taken back. */
        waits: z.boolean(),
        people: z.number(),
      }),
    ),
  }),
});
export type NewsPage = z.infer<typeof getNews.answer>;

export const sendNews = endpoint({
  id: "sendNews",
  method: "POST",
  path: "/v1/roaster/:shop/news",
  door: "manager",
  what: "It goes out at eight the next morning, with everything else of that morning.",
  params: shop,
  body: NewsWish,
  answer: Done,
});
export const testNews = endpoint({
  id: "testNews",
  method: "POST",
  path: "/v1/roaster/:shop/news/test",
  door: "manager",
  what: "The same email, now, only to whoever writes it.",
  params: shop,
  body: NewsWish,
  answer: Done,
  limit: { most: 10, per: "hour" },
});
export const takeNewsBack = endpoint({
  id: "takeNewsBack",
  method: "DELETE",
  path: "/v1/roaster/:shop/news/:id",
  door: "manager",
  what: "As long as nobody has read it.",
  params: shop.extend({ id: z.uuid() }),
  answer: Done,
});

// ---- The scorecard (13.3) ------------------------------------------------------------------------

export const Standing = z.enum(["too_new", "good", "warned", "behind", "hidden"]);
export type Standing = z.infer<typeof Standing>;
/** What the lists of coffees do with it. */
export const Stands = z.enum(["with_others", "behind", "hidden"]);
/** Parts of ten thousand. `share` null: there was nothing to count. */
const Goal = z.object({ goal: z.number(), share: z.number().nullable(), met: z.boolean() });

export const getScorecard = endpoint({
  id: "getScorecard",
  method: "GET",
  path: "/v1/roaster/:shop/scorecard",
  door: "manager",
  what: "Four numbers of the last thirty days against their goals. Nobody else sees them.",
  params: shop,
  answer: z.object({
    today: Day,
    from: Day,
    until: Day,
    orders: z.number(),
    /** Fewer orders say nothing, and nothing counts. */
    countsFrom: z.number(),
    counts: z.boolean(),
    standing: Standing,
    stands: Stands,
    /** One of the first shops of its city: we call, and nothing happens by itself. */
    isEarly: z.boolean(),
    onTime: Goal.extend({ late: z.array(z.string()) }),
    cancelled: Goal.extend({ orders: z.array(z.string()) }),
    mistakes: Goal.extend({ what: z.array(z.object({ order: z.string(), kind: z.string() })) }),
    answers: Goal.extend({
      asked: z.number(),
      withinHours: z.number(),
      /** The middle one. */
      minutes: z.number().nullable(),
    }),
  }),
});
export type Scorecard = z.infer<typeof getScorecard.answer>;
