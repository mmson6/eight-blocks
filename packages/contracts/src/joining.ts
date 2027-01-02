import { z } from "zod";
import { Cents, Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import { PaperNow } from "./shop-now";

// From a public page to a shop that takes orders (Web group 6). docs/OWNERS.md, parts 1 to 3.

const Name = z.string().trim().min(1).max(80);
const Email = z.string().trim().toLowerCase().pipe(z.email().max(200));

/** `nextClaimStep` in core decides it, and every page of a claim only shows it. */
export const ClaimStep = z.enum([
  "wait_for_proof",
  "person_checks",
  "ask_owner",
  "wait_for_owner",
  "yours",
  "on_the_team",
  "refused",
]);

export const ClaimSeen = z.object({
  id: z.string(),
  step: ClaimStep,
  /** The shop they can open now. */
  shop: z.string().nullable(),
});
export type ClaimSeen = z.infer<typeof ClaimSeen>;

export const findRoastery = endpoint({
  id: "findRoastery",
  method: "GET",
  path: "/v1/shop/claims/search",
  door: "everybody",
  what: "Find my roastery, also one that has an owner already.",
  query: z.object({ q: z.string().trim().max(80).default("") }),
  answer: z.object({
    found: z.array(
      z.object({
        slug: z.string(),
        market: z.string(),
        name: z.string(),
        address: z.string().nullable(),
        website: z.string().nullable(),
        hasOwner: z.boolean(),
      }),
    ),
  }),
});

export const lookAtFees = endpoint({
  id: "lookAtFees",
  method: "GET",
  path: "/v1/shop/fees",
  door: "everybody",
  what: "What a shop pays here, and what it would keep in a month with its own numbers.",
  query: z.object({
    market: z.string().max(60),
    /** The price of a bag. */
    price: z.coerce.number().int().min(100).max(100_000).default(2200),
    orders: z.coerce.number().int().min(0).max(100_000).default(80),
    /** Percent of the orders that come from their own customers. */
    own: z.coerce.number().int().min(0).max(100).default(50),
  }),
  answer: z.object({
    card: z.object({ bps: z.number(), fixedCents: Cents }),
    rates: z.object({ ownBps: z.number(), firstBps: z.number(), repeatBps: z.number() }),
    /** The first shops of a city pay less for a while. Null: all places are taken. */
    partner: z
      .object({ firstBps: z.number(), months: z.number(), places: z.number(), left: z.number() })
      .nullable(),
    /** What is left of one bag at this price. */
    bag: z.object({ ownCents: Cents, repeatCents: Cents, firstCents: Cents }),
    month: z.object({
      own: z.number(),
      repeat: z.number(),
      first: z.number(),
      salesCents: Cents,
      commissionCents: Cents,
      commissionBps: z.number(),
      toBankCents: Cents,
    }),
    /** Of ten orders by people we bring, so many are assumed to be the first one. */
    firstOfTen: z.number(),
  }),
});
export type Fees = z.infer<typeof lookAtFees.answer>;

export const Claim = z.object({
  id: z.string(),
  step: ClaimStep,
  says: z.enum(["owner", "works_there"]),
  method: z
    .enum(["email_code", "phone_code", "email_link", "in_person", "website_word", "instagram", "license"])
    .nullable(),
  startedAt: Moment,
  proofHeldAt: Moment.nullable(),
  /** A code is on its way or was read out, and works until then. */
  codeUntil: Moment.nullable(),
  callAt: Moment.nullable(),
  /** "eightblocks-4719" */
  word: z.string(),
  /** Until when one of us has looked. */
  checkedBy: Moment.nullable(),
  answerBy: Moment.nullable(),
  /** Whoever has the page said no, or nothing. Only the license settles it now. */
  needsLicense: z.boolean(),
  /** Why it did not work, in our words. */
  note: z.string().nullable(),
});
export type Claim = z.infer<typeof Claim>;

export const getClaim = endpoint({
  id: "getClaim",
  method: "GET",
  path: "/v1/shop/claims/:listing",
  door: "everybody",
  what: "A page that somebody may claim, the ways to prove it, and where their own claim stands.",
  params: z.object({ listing: z.string().max(80) }),
  answer: z.object({
    listing: z.object({
      slug: z.string(),
      market: z.string(),
      name: z.string(),
      address: z.string().nullable(),
    }),
    owner: z.object({ since: Day }).nullable(),
    /** Public addresses, with most of each hidden. Null: we know none. */
    ways: z.object({
      email: z.string().nullable(),
      phone: z.string().nullable(),
      website: z.string().nullable(),
      instagram: z.string().nullable(),
      /** The first moment at which the shop opens again, if it is closed now. */
      opensAt: Moment.nullable(),
    }),
    mine: Claim.nullable(),
    /** They are on the team already. */
    shop: z.string().nullable(),
    /** Moments at which one of us can come by. */
    visits: z.array(Moment),
    /** Days in which a new name, address or phone waits for our look. */
    protectedDays: z.number(),
    ownerDays: z.number(),
    timeZone: z.string(),
    now: Moment,
  }),
});

export const startClaim = endpoint({
  id: "startClaim",
  method: "POST",
  path: "/v1/me/claims",
  door: "signed_in",
  what: "This page is mine, or I work there.",
  body: z.object({ listing: z.string().max(80), name: Name, says: z.enum(["owner", "works_there"]) }),
  answer: ClaimSeen,
});

const byClaim = z.object({ id: z.uuid() });
export const sendClaimCode = endpoint({
  id: "sendClaimCode",
  method: "POST",
  path: "/v1/me/claims/:id/email",
  door: "signed_in",
  what: "Six numbers to the address on their website. Never to one that somebody typed.",
  params: byClaim,
  answer: Done,
});
export const callForClaim = endpoint({
  id: "callForClaim",
  method: "POST",
  path: "/v1/me/claims/:id/call",
  door: "signed_in",
  what: "A voice reads six numbers to the public phone, now or when the shop opens.",
  params: byClaim,
  body: z.object({ at: Moment.nullish() }),
  answer: Done,
});
export const typeClaimCode = endpoint({
  id: "typeClaimCode",
  method: "POST",
  path: "/v1/me/claims/:id/code",
  door: "signed_in",
  what: "The six numbers. Five tries, fifteen minutes.",
  params: byClaim,
  body: z.object({ code: z.string().max(20) }),
  answer: ClaimSeen,
});
export const lookForWord = endpoint({
  id: "lookForWord",
  method: "POST",
  path: "/v1/me/claims/:id/word",
  door: "signed_in",
  what: "Looks for our word on their website, right now.",
  params: byClaim,
  answer: ClaimSeen,
});
export const claimForPerson = endpoint({
  id: "claimForPerson",
  method: "POST",
  path: "/v1/me/claims/:id/person",
  door: "signed_in",
  what: "Instagram, a visit, or the license. One of us looks.",
  params: byClaim,
  body: z.discriminatedUnion("method", [
    z.object({ method: z.literal("instagram") }),
    z.object({ method: z.literal("in_person"), at: Moment.nullish() }),
    z.object({
      method: z.literal("license"),
      number: z.string().trim().min(2).max(60),
      upload: z.string().max(80),
    }),
  ]),
  answer: ClaimSeen,
});
export const sendClaimPaper = endpoint({
  id: "sendClaimPaper",
  method: "POST",
  path: "/v1/me/claims/papers",
  door: "signed_in",
  what: "A photo or a PDF of the license. The file itself is the body.",
  answer: z.object({ id: z.string() }),
});

export const suggestRoastery = endpoint({
  id: "suggestRoastery",
  method: "POST",
  path: "/v1/shop/claims/suggestions",
  door: "everybody",
  limit: { most: 10, per: "day" },
  what: "A roastery that is not in the list. One of us looks within a day.",
  body: z.object({
    name: z.string().trim().min(2).max(80),
    address: z.string().trim().min(5).max(200),
    web: z.string().trim().max(200).nullish(),
    personName: Name,
    email: Email,
  }),
  answer: Done,
});

// ---- Getting ready ----------------------------------------------------------------------------------

export const NotReady = z.enum([
  "license",
  "tax_account",
  "tax_rate",
  "phone",
  "agreement",
  "coffee",
  "pickup_or_shipping",
  "our_look",
]);
export type NotReady = z.infer<typeof NotReady>;

export const FoodPaper = z.enum(["retail_food", "wholesale_food", "renewal_receipt"]);

export const getSetup = endpoint({
  id: "getSetup",
  method: "GET",
  path: "/v1/roaster/:shop/setup",
  door: "manager",
  weType: true,
  what: "The seven steps, what is still missing, and the day it opens.",
  params: z.object({ shop: z.string().max(80) }),
  answer: z.object({
    business: z.object({
      legalName: z.string().nullable(),
      address: z.string().nullable(),
      taxAccount: z.string().nullable(),
      /** The state's name for the page: "Illinois tax account". */
      region: z.string(),
      needsTaxAccount: z.boolean(),
      phone: z.string().nullable(),
    }),
    papers: z.array(
      z.object({
        kind: FoodPaper,
        number: z.string(),
        state: PaperNow,
        sentOn: Day,
        url: z.string(),
        isPdf: z.boolean(),
      }),
    ),
    coffees: z.object({ onSale: z.number(), drafts: z.number() }),
    roastDays: z.array(
      z.object({ weekday: z.number(), closes: z.object({ daysBefore: z.number(), at: z.number() }) }),
    ),
    place: z.object({ pickup: z.boolean(), ships: z.boolean(), hours: z.boolean() }),
    page: z.object({ photos: z.number(), story: z.boolean() }),
    agreement: z.object({ signedOn: Day, by: z.string() }).nullable(),
    bank: z.object({
      ready: z.boolean(),
      started: z.boolean(),
      last4: z.string().nullable(),
      /** So many days after the first order it has to be there. */
      days: z.number(),
    }),
    /** Steps that are still theirs to do. The email about a set-up that stopped names the same ones. */
    left: z.array(z.enum(["business", "coffees", "roast_days", "ways", "page", "agreement", "bank"])),
    /** Empty: it can open. `our_look` and `tax_rate` are ours to do. */
    missing: z.array(NotReady),
    opening: z
      .object({
        on: Day,
        sentAt: Moment,
        answer: z.enum(["yes", "change"]).nullable(),
        whatToChange: z.string().nullable(),
        /** By then we have looked. */
        lookedBy: Moment,
      })
      .nullable(),
    daysToChoose: z.array(Day),
    /** One of us typed it in after a visit, and the owner has not said yes to it yet (Web 6.20). */
    typedBy: z.object({ name: z.string(), on: Day }).nullable(),
    /** So many people asked to hear from it. */
    asked: z.number(),
    firstRoast: z.object({ on: Day, orderBy: Moment }).nullable(),
    /** The next ones, so the page can say which is the first after a chosen day. */
    roasts: z.array(z.object({ on: Day, orderBy: Moment })),
  }),
});

export const saveBusiness = endpoint({
  id: "saveBusiness",
  method: "PUT",
  path: "/v1/roaster/:shop/setup/business",
  door: "manager",
  weType: true,
  what: "Who the business is, and its account at the tax office.",
  params: z.object({ shop: z.string().max(80) }),
  body: z.object({
    legalName: z.string().trim().min(2).max(120).optional(),
    address: z.string().trim().min(5).max(200).optional(),
    taxAccount: z.string().trim().max(40).nullish(),
  }),
  answer: Done,
});

export const sendShopPaper = endpoint({
  id: "sendShopPaper",
  method: "POST",
  path: "/v1/roaster/:shop/papers",
  door: "manager",
  weType: true,
  what: "A photo or a PDF of a license. The file itself is the body.",
  params: z.object({ shop: z.string().max(80) }),
  answer: z.object({ id: z.string() }),
});
export const sendLicense = endpoint({
  id: "sendLicense",
  method: "POST",
  path: "/v1/roaster/:shop/setup/license",
  door: "manager",
  weType: true,
  what: "A license, or the receipt of its renewal. We look within one working day.",
  params: z.object({ shop: z.string().max(80) }),
  body: z.object({
    kind: z.enum(["retail_food", "wholesale_food", "renewal_receipt", "organic"]),
    number: z.string().trim().min(2).max(60),
    upload: z.string().max(80),
    until: Day.nullish(),
  }),
  answer: Done,
});

/** Basis points: a first order that we bring, every one after it, and an order of their own customer. */
const Rates = z.object({ firstBps: z.number(), repeatBps: z.number(), ownBps: z.number() });

export const getAgreement = endpoint({
  id: "getAgreement",
  method: "GET",
  path: "/v1/roaster/:shop/agreement",
  door: "manager",
  what: "The newest version, what is different in it, the fees this shop is offered, and those that an open shop pays.",
  params: z.object({ shop: z.string().max(80) }),
  answer: z.object({
    version: z.string(),
    startsOn: Day,
    changes: z.array(z.string()),
    url: z.string(),
    legalName: z.string().nullable(),
    /** What a new owner of an open shop has to type before they can sign. */
    missing: z.array(z.enum(["legal_name", "tax_account"])),
    offer: z.object({
      plan: z.string(),
      /** Basis points. */
      ownBps: z.number(),
      firstBps: z.number(),
      repeatBps: z.number(),
      /** An early partner: so many months, and what a first order costs afterwards. */
      months: z.number().nullable(),
      /** The shop was an early partner before it was theirs, and is one until this day. */
      until: Day.nullable(),
      laterFirstBps: z.number().nullable(),
      partnerPlaces: z.number(),
    }),
    /** What an open shop pays today, and what changes next. null: it does not sell yet. */
    fees: z.object({ now: Rates, next: Rates.extend({ on: Day }).nullable() }).nullable(),
    /** So many days a customer has to report a problem, and so many a shop has to disagree with a refund. */
    reportDays: z.number(),
    disagreeDays: z.number(),
    signed: z.object({ version: z.string(), on: Day, name: z.string(), title: z.string() }).nullable(),
  }),
});
export const signAgreement = endpoint({
  id: "signAgreement",
  method: "POST",
  path: "/v1/roaster/:shop/agreement",
  door: "owner",
  what: "The owner types their name. It keeps the version and the fees that stood on the page.",
  params: z.object({ shop: z.string().max(80) }),
  body: z.object({
    version: z.string().max(20),
    plan: z.string().max(60),
    name: Name,
    title: z.string().trim().min(1).max(60),
    agrees: z.literal(true),
  }),
  answer: Done,
});

export const getBank = endpoint({
  id: "getBank",
  method: "GET",
  path: "/v1/roaster/:shop/bank",
  door: "owner",
  what: "Whether money can go to the shop's bank, and what waits.",
  params: z.object({ shop: z.string().max(80) }),
  answer: z.object({
    ready: z.boolean(),
    /** Somebody else says that this roastery is theirs. Until that is settled nobody changes the bank. */
    isDisputed: z.boolean(),
    last4: z.string().nullable(),
    waitingCents: Cents,
    /** Connected by then, it arrives on that Friday. */
    next: z.object({ by: Day, arrives: Day }),
    /** So many days after the first order new orders pause without a bank. */
    days: z.number(),
    /** That day. Null: nobody has ordered yet. */
    pausesOn: Day.nullable(),
    browserKey: z.string(),
    scriptUrl: z.string(),
  }),
});
export const openBankForm = endpoint({
  id: "openBankForm",
  method: "POST",
  path: "/v1/roaster/:shop/bank/form",
  door: "owner",
  what: "A secret for Stripe's own form in the browser. It works once.",
  params: z.object({ shop: z.string().max(80) }),
  answer: z.object({ secret: z.string() }),
});

export const askToOpen = endpoint({
  id: "askToOpen",
  method: "POST",
  path: "/v1/roaster/:shop/opening",
  door: "manager",
  what: "Everything is there: the shop should open on this day. We look once before.",
  params: z.object({ shop: z.string().max(80) }),
  body: z.object({ on: Day }),
  answer: z.object({ opensAt: Moment }),
});
