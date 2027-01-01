import { z } from "zod";
import { Cents, Day, Done, Moment, Photo } from "./common";
import { endpoint } from "./endpoint";
import { byId, shop } from "./fields";
import { ProblemKind, StopReason } from "./orders";
import { ReportAtShop } from "./problem-now";
import { LineItem, WhyItStays } from "./work";

// What went wrong with an order of a roastery, and a batch that it stops (Web 14).

export const OwnProblemKind = z.enum([
  "wrong_grind",
  "wrong_coffee",
  "torn_bag",
  "burnt_or_stale",
  "late",
  "other",
]);
export const ShopProblem = z.object({
  id: z.string(),
  /** From here, or typed in by the shop. */
  place: z.enum(["eightblocks", "counter", "website", "wholesale"]),
  on: Day,
  kind: z.string(),
  name: z.string().nullable(),
  coffee: z.string().nullable(),
  color: z.string().nullable().describe("The color of that coffee."),
  roastedOn: Day.nullable(),
  /** What the shop did about one that it has typed in. */
  solvedWith: z.string().nullable(),
  /** What it cost the shop. null for staff. */
  costCents: Cents.nullable(),
  /** We paid for it. */
  onUs: z.boolean(),
  state: ReportAtShop,
});
export type ShopProblem = z.infer<typeof ShopProblem>;
export const listShopProblems = endpoint({
  id: "listShopProblems",
  method: "GET",
  path: "/v1/roaster/:shop/problems",
  door: "staff",
  what: "Everything that went wrong in six months, from here and from their own counter.",
  params: shop,
  answer: z.object({
    questions: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        kind: ProblemKind,
        handedOverAt: Moment.nullable(),
        answerBy: Moment,
      }),
    ),
    since: Day,
    /** Orders in this time, from here. */
    orders: z.number(),
    shopPaidCents: Cents.nullable(),
    wePaidCents: Cents,
    problems: z.array(ShopProblem),
    /** Stopped batches that are not over. */
    stops: z.array(
      z.object({ id: z.string(), coffee: z.string(), roastedOn: Day, kind: z.enum(["quality", "safety"]) }),
    ),
  }),
});
export const getShopProblem = endpoint({
  id: "getShopProblem",
  method: "GET",
  path: "/v1/roaster/:shop/problems/:id",
  door: "staff",
  what: "One report, as the shop sees it: what was said, what we did, and what it costs.",
  params: byId,
  answer: z.object({
    id: z.string(),
    kind: ProblemKind,
    state: ReportAtShop,
    number: z.string(),
    name: z.string(),
    at: Moment,
    note: z.string().nullable(),
    photos: z.array(z.string()),
    items: z
      .array(LineItem)
      .describe("The bags that it is about. All of the order when they did not say which."),
    coffee: z.string().nullable(),
    photo: Photo.nullable(),
    bags: z.number(),
    newBag: z
      .object({
        number: z.string(),
        roastOn: Day.nullable(),
        /** "I have one on the shelf" */
        mayTakeFromShelf: z.boolean(),
      })
      .nullable(),
    refundCents: Cents.nullable(),
    pays: z.enum(["roastery", "platform", "carrier", "customer", "nobody"]).nullable(),
    /** Not for staff. */
    costCents: Cents.nullable(),
    labelCents: Cents.nullable(),
    commissionBackCents: Cents.nullable(),
    paidOn: Day.nullable(),
    /** It costs the shop something, and the shop has not said yet whether that is right. */
    mayAnswer: z.boolean(),
    /** Until then it can say that it was different. null: not anymore. */
    disagreeBy: Day.nullable(),
    agreedAt: Moment.nullable(),
    disagreedNote: z.string().nullable(),
    /** What one of us wrote after reading both sides. */
    settledText: z.string().nullable(),
    /** Nobody at the shop answered our question until then, so we believed the customer. */
    silentUntil: Moment.nullable(),
    /** What helps whoever answers our question. */
    question: z
      .object({
        handedOver: z
          .object({
            at: Moment,
            by: z.string().nullable(),
            proof: z.enum(["name", "code", "qr", "count"]).nullable(),
          })
          .nullable(),
        /** Others who picked up on that day, with that first name (`isSame`) or with one that somebody could take for it. */
        sameName: z.array(z.object({ name: z.string(), at: Moment, isSame: z.boolean() })),
        nextRoast: Day.nullable(),
      })
      .nullable(),
  }),
});
export const agreeWithProblem = endpoint({
  id: "agreeWithProblem",
  method: "POST",
  path: "/v1/roaster/:shop/problems/:id/agree",
  door: "staff",
  what: "That is right.",
  params: byId,
  answer: Done,
});
export const disagreeWithProblem = endpoint({
  id: "disagreeWithProblem",
  method: "POST",
  path: "/v1/roaster/:shop/problems/:id/disagree",
  door: "manager",
  what: "A person reads both sides again. The customer keeps the new bag either way.",
  params: byId,
  body: z.object({
    note: z.string().trim().min(3).max(2000),
    photos: z.array(z.uuid()).max(6).default([]),
  }),
  answer: Done,
});
export const answerShopQuestion = endpoint({
  id: "answerShopQuestion",
  method: "POST",
  path: "/v1/roaster/:shop/problems/:id/answer",
  door: "staff",
  what: "Who picked it up? Is it still there? One tap within 24 hours.",
  params: byId,
  body: z.object({
    answer: z.enum(["mixed_up", "still_here", "was_here"]),
    note: z.string().trim().max(1000).nullish(),
  }),
  answer: Done,
});
export const sendShopPhoto = endpoint({
  id: "sendShopPhoto",
  method: "POST",
  path: "/v1/roaster/:shop/photos",
  door: "staff",
  what: "A picture of the shop for a report. The file itself is the body.",
  params: shop,
  answer: z.object({ id: z.string(), url: z.string() }),
});
export const addOwnProblem = endpoint({
  id: "addOwnProblem",
  method: "POST",
  path: "/v1/roaster/:shop/problems",
  door: "staff",
  what: "Something went wrong at their own counter, on their website or at a café.",
  params: shop,
  body: z.object({
    place: z.enum(["counter", "website", "wholesale"]),
    on: Day,
    kind: OwnProblemKind,
    product: z.uuid().nullish(),
    roastedOn: Day.nullish(),
    solvedWith: z.enum(["new_bag", "money_back", "sorry"]),
    costCents: Cents.min(0).max(1_000_000).default(0),
    note: z.string().trim().max(500).nullish(),
  }),
  answer: z.object({ id: z.string() }),
});
export const getQuality = endpoint({
  id: "getQuality",
  method: "GET",
  path: "/v1/roaster/:shop/quality",
  door: "staff",
  what: "What the pattern says: kinds of problems, problems in 100 orders, and what people taste.",
  params: shop,
  answer: z.object({
    since: Day,
    kinds: z.array(z.object({ kind: z.string(), count: z.number() })),
    months: z.array(z.object({ month: Day, problems: z.number(), orders: z.number() })),
    /** Only coffees with five answers or more carry numbers. */
    tastes: z.array(
      z.object({
        coffee: z.string(),
        answers: z.number(),
        again: z.number().nullable(),
        why: z
          .object({
            too_sour: z.number(),
            too_bitter: z.number(),
            too_light: z.number(),
            too_dark: z.number(),
            tasted_old: z.number(),
          })
          .nullable(),
      }),
    ),
  }),
});
export const lookAtBatch = endpoint({
  id: "lookAtBatch",
  method: "GET",
  path: "/v1/roaster/:shop/batches",
  door: "staff",
  what: "Where the bags of one roast are, before it is stopped.",
  params: shop,
  query: z.object({ product: z.uuid().optional(), roasted: Day.optional() }),
  answer: z.object({
    /** What was roasted lately. */
    roasts: z.array(z.object({ product: z.string(), coffee: z.string(), roastedOn: Day, bags: z.number() })),
    chosen: z
      .object({
        product: z.string(),
        coffee: z.string(),
        roastedOn: Day,
        shelf: z.number(),
        bags: z.number(),
        people: z.number(),
        /** What people paid for them. */
        cents: Cents.nullable(),
        website: z.number(),
        wholesale: z.number(),
        counter: z.number(),
        /** Cafés and offices that ordered it here. They hear it from us. */
        businesses: z.array(z.string()),
        /** Those of them that have it already. For the others it stays in the shop. */
        cafesHave: z.array(z.string()),
        /** So much comes off the invoices of those. */
        cafesCents: Cents.nullable(),
      })
      .nullable(),
  }),
});
export const stopBatch = endpoint({
  id: "stopBatch",
  method: "POST",
  path: "/v1/roaster/:shop/batch-stops",
  door: "staff",
  evenOld: true,
  what: "Takes one roast off sale and tells everybody who bought it here.",
  person: true,
  once: true,
  params: shop,
  body: z.object({
    product: z.uuid(),
    roastedOn: Day,
    kind: z.enum(["quality", "safety"]),
    message: z.string().trim().min(3).max(1000),
  }),
  answer: z.object({ stopId: z.string(), people: z.number() }),
});
export const getShopStop = endpoint({
  id: "getShopStop",
  method: "GET",
  path: "/v1/roaster/:shop/batch-stops/:id",
  door: "staff",
  what: "A stopped batch: who has read it, what they chose, what is left to do.",
  params: byId,
  answer: z.object({
    id: z.string(),
    kind: z.enum(["quality", "safety"]),
    coffee: z.string(),
    roastedOn: Day,
    /** What people were told. Null: nobody has written to them yet, and `reason` says why it was stopped. */
    message: z.string().nullable(),
    reason: StopReason.nullable(),
    stoppedAt: Moment,
    stoppedBy: z.enum(["roastery", "us", "rule"]),
    toldAt: Moment.nullable(),
    chooseBy: Day.nullable(),
    reopenedAt: Moment.nullable(),
    people: z.number(),
    read: z.number(),
    newBags: z.number(),
    refunds: z.number(),
    refundCents: Cents.nullable(),
    undecided: z.number(),
    /** They have a label already, and one of its bags may be in there. */
    boxes: z.array(z.object({ number: z.string(), name: z.string(), why: WhyItStays })),
    /** Cafés and offices that got some of it here. Somebody calls them first. */
    cafes: z.array(z.object({ number: z.string(), company: z.string(), phone: z.string().nullable() })),
    reportsBefore: z.number(),
    steps: z.array(
      z.object({
        step: z.enum(["shelf", "cafes", "own_website", "counter_sign", "written_down"]),
        done: z.boolean(),
        by: z.string().nullable(),
        at: Moment.nullable(),
        note: z.string().nullable(),
      }),
    ),
  }),
});
export const reopenBatch = endpoint({
  id: "reopenBatch",
  method: "POST",
  path: "/v1/roaster/:shop/batch-stops/:id/reopen",
  door: "staff",
  what: "This coffee is fine again. Only we can open what nobody should drink.",
  // Whoever takes back what a person has said says who they are.
  person: true,
  params: byId,
  answer: Done,
});
export const tickStopStep = endpoint({
  id: "tickStopStep",
  method: "PUT",
  path: "/v1/roaster/:shop/batch-stops/:id/steps/:step",
  door: "staff",
  evenOld: true,
  what: "One thing after a stopped batch is done.",
  params: byId.extend({ step: z.enum(["shelf", "cafes", "own_website", "counter_sign", "written_down"]) }),
  body: z.object({ done: z.boolean(), note: z.string().trim().max(1000).nullish() }),
  answer: Done,
});
