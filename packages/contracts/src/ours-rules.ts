import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";

// The rules that we set ourselves (Web 10.13 to 10.17, 10.22). Whoever answers customers reads all of it. Only somebody who may
// do everything changes it, and each change stands in the log.

const Because = z.string().trim().min(3).max(500);

// ---- 10.13 Fees and the agreement -------------------------------------------------------------------------------------

/** Basis points of the price of the coffee: 2500 is 25%. */
const Bps = z.number().int().min(0).max(5000);
export const Rates = z.object({
  /** A first order at a shop by somebody we brought. */
  first: Bps,
  repeat: Bps,
  /** An order by one of the shop's own customers. */
  own: Bps,
});
export type Rates = z.infer<typeof Rates>;
const Family = z.object({ family: z.string().max(60) });

export const getOurFees = endpoint({
  id: "getOurFees",
  method: "GET",
  path: "/v1/admin/fees",
  door: "us",
  what: "The fee plans with what is coming, the places for early partners, and who has signed the agreement.",
  answer: z.object({
    today: Day,
    /** The first day of a higher fee or a new agreement, if our letters leave today. */
    firstDay: Day,
    plans: z.array(
      Rates.extend({
        family: z.string(),
        name: z.string(),
        shops: z.number(),
        /** A shop has it. Other rates are a new version with a first day. */
        keepsRates: z.boolean(),
        coming: Rates.extend({ on: Day }).nullable(),
      }),
    ),
    partners: z.array(
      z.object({ market: z.string(), places: z.number(), months: z.number(), taken: z.number() }),
    ),
    agreement: z
      .object({
        version: z.string(),
        startsOn: Day,
        url: z.string(),
        changes: z.array(z.string()),
        /** It has been announced, and the one before counts until then. */
        isComing: z.boolean(),
        before: z.object({ startsOn: Day }).nullable(),
        shops: z.number(),
        signed: z.number(),
        missing: z.array(z.object({ slug: z.string(), name: z.string() })),
      })
      .nullable(),
    /** Our terms and our privacy page: what we have told everybody with an account. */
    terms: z.object({
      since: Day.nullable(),
      coming: z.object({ on: Day, changes: z.array(z.string()) }).nullable(),
      accounts: z.number(),
    }),
    /** To try an order with. */
    shops: z.array(z.object({ slug: z.string(), name: z.string() })),
  }),
});
export type OurFeesPage = z.infer<typeof getOurFees.answer>;

export const addFeePlan = endpoint({
  id: "addFeePlan",
  method: "POST",
  path: "/v1/admin/fee-plans",
  door: "us_everything",
  what: "A plan with a name of its own. A shop gets it on its own page.",
  body: z.object({ name: z.string().trim().min(2).max(60), rates: Rates }),
  answer: z.object({ family: z.string() }),
});

export const changeFeePlan = endpoint({
  id: "changeFeePlan",
  method: "PUT",
  path: "/v1/admin/fee-plans/:family",
  door: "us_everything",
  what: "Another name, or other rates. Lower ones count at once, higher ones 30 days after our letter to every shop that has the plan.",
  params: Family,
  body: z.object({
    name: z.string().trim().min(2).max(60),
    rates: Rates,
    /** For a higher rate. null: as early as possible. */
    from: Day.nullable(),
  }),
  answer: z.object({ from: Day.nullable(), told: z.number() }),
});

export const takeFeeBack = endpoint({
  id: "takeFeeBack",
  method: "POST",
  path: "/v1/admin/fee-plans/:family/take-back",
  door: "us_everything",
  what: "A higher fee that we have announced does not come. Every shop that heard of it hears that, too.",
  params: Family,
  body: z.object({ because: Because }),
  answer: z.object({ told: z.number() }),
});

export const deleteFeePlan = endpoint({
  id: "deleteFeePlan",
  method: "DELETE",
  path: "/v1/admin/fee-plans/:family",
  door: "us_everything",
  what: "Only one that no shop ever had.",
  params: Family,
  answer: Done,
});

export const tryOrder = endpoint({
  id: "tryOrder",
  method: "GET",
  path: "/v1/admin/fees/try",
  door: "us",
  what: "One order as this shop would sell it on that day: what it gets, and what stays with us.",
  query: z.object({
    shop: z.string().max(80),
    who: z.enum(["first", "repeat", "own"]),
    cents: z.coerce.number().int().min(100).max(100_000),
    on: Day.optional(),
  }),
  answer: z.object({
    plan: z.object({ family: z.string(), name: z.string() }),
    rateBps: z.number(),
    commissionCents: Cents,
    cardFeeCents: Cents,
    shopGetsCents: Cents,
    discountCents: Cents,
    oursCents: Cents,
  }),
});
export type TriedOrder = z.infer<typeof tryOrder.answer>;

export const sendAgreementText = endpoint({
  id: "sendAgreementText",
  method: "POST",
  path: "/v1/admin/agreements/text",
  door: "us_everything",
  what: "The full text as a PDF. The file itself is the body. It counts when a version names it.",
  answer: z.object({ key: z.string() }),
});

export const addAgreement = endpoint({
  id: "addAgreement",
  method: "POST",
  path: "/v1/admin/agreements",
  door: "us_everything",
  what: "A new version of the agreement. Every shop hears 30 days before what is different, reads it and signs again.",
  body: z.object({
    startsOn: Day,
    /** What is different, in plain words. Only the very first version has none. */
    changes: z.array(z.string().trim().min(3).max(400)).max(12),
    key: z.string().max(120),
  }),
  answer: z.object({ told: z.number() }),
});

export const takeAgreementBack = endpoint({
  id: "takeAgreementBack",
  method: "POST",
  path: "/v1/admin/agreements/:version/take-back",
  door: "us_everything",
  what: "A mistake in the new text: before its first day, and before anybody has signed it.",
  params: z.object({ version: z.string().max(20) }),
  body: z.object({ because: Because }),
  answer: Done,
});

// ---- 10.14 The discount on a first order ------------------------------------------------------------------------------

const Discount = z.object({
  amountCents: Cents,
  /** Not on a shop's own customers, because we earn nothing there. */
  onlyOurCustomers: z.boolean(),
  /** Never more than our commission on that order. */
  atMostOurFee: z.boolean(),
});

export const getOurDiscount = endpoint({
  id: "getOurDiscount",
  method: "GET",
  path: "/v1/admin/discount",
  door: "us",
  what: "The discount on a first order at a roaster: what counts now, what comes, and what it cost us in 30 days.",
  answer: z.object({
    today: Day,
    now: Discount.extend({ from: Day, until: Day.nullable() }).nullable(),
    next: Discount.extend({ from: Day, until: Day.nullable() }).nullable(),
    /** Off for a bad day (10.22), whatever stands here. */
    isSwitchedOff: z.boolean(),
    last30: z.object({
      used: z.number(),
      costCents: Cents,
      commissionCents: Cents,
      /** Somebody with a new account, whose card or address has bought there before. */
      blocked: z.number(),
    }),
  }),
});
export type OurDiscountPage = z.infer<typeof getOurDiscount.answer>;

export const setOurDiscount = endpoint({
  id: "setOurDiscount",
  method: "PUT",
  path: "/v1/admin/discount",
  door: "us_everything",
  what: "On, at this amount, from this day until this one. Orders from before keep what they got.",
  body: Discount.extend({
    amountCents: Cents.min(1).max(2000),
    /** null: from now on. */
    from: Day.nullable(),
    /** The last day. null: until we say so. */
    until: Day.nullable(),
  }),
  answer: Done,
});

export const stopOurDiscount = endpoint({
  id: "stopOurDiscount",
  method: "POST",
  path: "/v1/admin/discount/stop",
  door: "us_everything",
  what: "Off from now on. A checkout that is open keeps what stood there.",
  answer: Done,
});

// ---- 10.14 Points ---------------------------------------------------------------------------------------------------------

const PointsRules = z.object({
  perDollar: z.number().int().min(0).max(10),
  /** So many are worth a dollar. Only these, so that one point is always whole cents. */
  forADollar: z.union([z.literal(100), z.literal(50), z.literal(25), z.literal(20), z.literal(10)]),
  /** They end after so many months without an order. */
  months: z.number().int().min(6).max(60),
  alsoWithoutFee: z.boolean(),
  alsoWithDiscount: z.boolean(),
  /** For each of the two when somebody brings a friend (12.10). 0: nobody can. */
  forAFriend: z.number().int().min(0).max(1000),
});
export type PointsRules = z.infer<typeof PointsRules>;

export const getOurPoints = endpoint({
  id: "getOurPoints",
  method: "GET",
  path: "/v1/admin/points",
  door: "us",
  what: "The rules for points, what comes, how many are out there, and what 30 days cost us.",
  answer: z.object({
    today: Day,
    /** Rules that take something away from people begin on this day at the earliest. */
    firstDay: Day,
    now: PointsRules.extend({ from: Day }),
    next: PointsRules.extend({ from: Day }).nullable(),
    out: z.object({ points: z.number(), worthCents: Cents, people: z.number() }),
    last30: z.object({ given: z.number(), used: z.number(), usedCents: Cents, ended: z.number() }),
  }),
});
export type OurPointsPage = z.infer<typeof getOurPoints.answer>;

export const setOurPoints = endpoint({
  id: "setOurPoints",
  method: "PUT",
  path: "/v1/admin/points",
  door: "us_everything",
  what: "Other rules from a day on. When somebody loses by them, everybody who has points gets our letter 30 days before.",
  body: PointsRules.extend({
    /** null: as soon as it may be. */
    from: Day.nullable(),
  }),
  answer: z.object({ startsOn: Day, told: z.number() }),
});

export const takeBackOurPoints = endpoint({
  id: "takeBackOurPoints",
  method: "POST",
  path: "/v1/admin/points/stay",
  door: "us_everything",
  what: "The rules that were announced do not come. Whoever had our letter hears it.",
  body: z.object({ because: z.string().trim().min(3).max(500) }),
  answer: z.object({ told: z.number() }),
});
