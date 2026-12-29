import { z } from "zod";
import { Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import { listShopDevices } from "./floor";
import { NotReady } from "./joining";
import { HeldBecause } from "./work";

// Our own pages, the shops (Web 10.7, 10.8): how each of them does, and what we decide about one.

/** Where a shop stands. waiting: one of us has to look at something. */
export const ShopState = z.enum([
  "prepared",
  "waiting",
  "open",
  "held",
  "paused",
  "leaving",
  "setting_up",
  "page_only",
  "left",
]);
export type ShopState = z.infer<typeof ShopState>;
export const ShopsShown = z.enum(["all", "waiting", "open", "paused", "setting_up", "left"]);
export type ShopsShown = z.infer<typeof ShopsShown>;
const slug = z.object({ slug: z.string().max(100) });
const text = (most: number) => z.string().trim().min(3).max(most);

export const listOurShops = endpoint({
  id: "listOurShops",
  method: "GET",
  path: "/v1/admin/roasteries",
  door: "us",
  what: "Every shop with its plan, its orders of thirty days, how many were on time, and its problems.",
  query: z.object({ show: ShopsShown.default("all") }),
  answer: z.object({
    today: Day,
    counts: z.object({
      all: z.number(),
      waiting: z.number(),
      open: z.number(),
      paused: z.number(),
      setting_up: z.number(),
      left: z.number(),
    }),
    shops: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        state: ShopState,
        heldBecause: HeldBecause.nullable(),
        leavesOn: Day.nullable(),
        /** What it pays, or what it signed for the day on which it opens. null: it has signed nothing. */
        plan: z.object({ code: z.string(), name: z.string() }).nullable(),
        orders: z.number(),
        /** Ready or shipped by the promised date. null: nothing was due. */
        onTimeBps: z.number().nullable(),
        problems: z.number(),
        bank: z.enum(["connected", "begun", "none"]),
      }),
    ),
  }),
});
export type OurShopList = z.infer<typeof listOurShops.answer>;

const Paper = z.object({
  id: z.string(),
  kind: z.enum(["retail_food", "wholesale_food", "renewal_receipt", "organic"]),
  number: z.string(),
  status: z.enum(["pending", "approved", "rejected"]),
  until: Day.nullable(),
  note: z.string().nullable(),
  sentOn: Day,
  url: z.string(),
  isPdf: z.boolean(),
});
/** What one of us did, as the log keeps it. The page makes the sentence. */
export const LogLineRead = z.object({
  id: z.string(),
  by: z.string(),
  what: z.string(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  because: z.string().nullable(),
  at: Moment,
});
export type LogLineRead = z.infer<typeof LogLineRead>;

export const getOurShop = endpoint({
  id: "getOurShop",
  method: "GET",
  path: "/v1/admin/roasteries/:slug",
  door: "us",
  what: "One shop: what it sent us, what is missing, its fees, its notice, and what we did before.",
  params: slug,
  answer: z.object({
    now: Moment,
    today: Day,
    timeZone: z.string(),
    slug: z.string(),
    name: z.string(),
    market: z.object({ slug: z.string(), name: z.string() }),
    state: ShopState,
    status: z.enum(["page_only", "onboarding", "active", "paused", "offboarded"]),
    takesOrders: z.boolean(),
    /** It has never sold anything, so its page can be nobody's again. */
    canBeFreed: z.boolean(),
    isListed: z.boolean(),
    held: z
      .object({
        because: HeldBecause,
        note: z.string().nullable(),
        by: z.string().nullable(),
        at: Moment.nullable(),
      })
      .nullable(),
    paused: z.object({ at: Moment, note: z.string().nullable(), until: Day.nullable() }).nullable(),
    leftOn: Day.nullable(),
    opening: z
      .object({
        on: Day,
        sentAt: Moment,
        by: z.string().nullable(),
        answer: z.enum(["yes", "change"]).nullable(),
        whatToChange: z.string().nullable(),
      })
      .nullable(),
    /** Before it opens. Empty: only our yes is missing. */
    missing: z.array(NotReady),
    business: z.object({
      legalName: z.string().nullable(),
      legalAddress: z.string().nullable(),
      address: z.string().nullable(),
      phone: z.string().nullable(),
      taxAccount: z.string().nullable(),
      needsTaxAccount: z.boolean(),
      region: z.string(),
    }),
    /** What its town takes. null: nobody has looked it up. */
    tax: z.object({
      town: z.string().nullable(),
      coffeeBps: z.number().nullable(),
      otherBps: z.number().nullable(),
      checkedOn: Day.nullable(),
    }),
    papers: z.array(Paper),
    license: z.object({ approved: z.boolean(), validUntil: Day.nullable() }),
    hints: z.array(z.object({ place: z.string(), paper: z.string() })),
    coffees: z.object({
      published: z.number(),
      drafts: z.number(),
      withoutTaste: z.number(),
      withoutPrice: z.number(),
    }),
    roastDays: z.array(
      z.object({
        weekday: z.number(),
        everyWeeks: z.number(),
        closes: z.object({ daysBefore: z.number(), at: z.number() }),
      }),
    ),
    ways: z.object({ pickup: z.boolean(), ships: z.boolean(), shipsTo: z.array(z.string()) }),
    page: z.object({ photos: z.number(), story: z.boolean() }),
    agreement: z
      .object({
        version: z.string(),
        on: Day,
        name: z.string(),
        title: z.string(),
        isNewest: z.boolean(),
      })
      .nullable(),
    bank: z.object({
      connected: z.boolean(),
      begun: z.boolean(),
      last4: z.string().nullable(),
      /** So many days after the first order it may be without one. */
      days: z.number(),
      firstOrderOn: Day.nullable(),
    }),
    details: z.object({ askedOn: Day, answeredOn: Day.nullable() }).nullable(),
    /** Its tablets and phones, so that we see why one of them does not ring when somebody calls. */
    devices: listShopDevices.answer.shape.devices,
    team: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        email: z.string(),
        role: z.enum(["owner", "manager", "staff", "accountant"]),
      }),
    ),
    month: z.object({ orders: z.number(), onTimeBps: z.number().nullable(), problems: z.number() }),
    /** Paid, and not finished yet. */
    openOrders: z.number(),
    /** What it pays now, or from the day it opens. null: it has signed nothing. */
    plan: z
      .object({
        code: z.string(),
        name: z.string(),
        from: Day.nullable(),
        until: Day.nullable(),
        next: z.object({ on: Day, name: z.string() }).nullable(),
      })
      .nullable(),
    /** Something cheaper that we gave it before it opens. */
    given: z.object({ name: z.string(), from: Day, until: Day.nullable() }).nullable(),
    plans: z.array(
      z.object({
        code: z.string(),
        name: z.string(),
        first: z.number(),
        repeat: z.number(),
        own: z.number(),
        /** The first day on which this shop could have it. */
        firstDay: Day,
      }),
    ),
    notice: z
      .object({
        byUs: z.boolean(),
        because: z.string().nullable(),
        givenOn: Day,
        lastOrderOn: Day,
        lastPayoutOn: Day,
      })
      .nullable(),
    lookUntil: Moment.nullable(),
    history: z.array(LogLineRead),
  }),
});
export type OurShopPage = z.infer<typeof getOurShop.answer>;

export const decidePaper = endpoint({
  id: "decidePaper",
  method: "POST",
  path: "/v1/admin/papers/:id",
  door: "us",
  what: "A license is right, and holds until this day, or it is not, and why.",
  params: z.object({ id: z.uuid() }),
  body: z.discriminatedUnion("yes", [
    z.object({
      yes: z.literal(true),
      /** What it really is, because a shop can mistake one for the other. */
      kind: z.enum(["retail_food", "wholesale_food", "renewal_receipt", "organic"]),
      until: Day.nullable(),
    }),
    z.object({ yes: z.literal(false), note: text(1000) }),
  ]),
  answer: Done,
});

export const answerShopOpening = endpoint({
  id: "answerShopOpening",
  method: "POST",
  path: "/v1/admin/roasteries/:slug/opening",
  door: "us",
  what: "Yes, it opens on its day, or what has to change first. The owner reads exactly this.",
  params: slug,
  body: z.discriminatedUnion("yes", [
    z.object({ yes: z.literal(true) }),
    z.object({ yes: z.literal(false), change: text(2000) }),
  ]),
  answer: Done,
});

export const setShopPlan = endpoint({
  id: "setShopPlan",
  method: "PUT",
  path: "/v1/admin/roasteries/:slug/plan",
  door: "us_everything",
  what: "Another fee plan from a day on. A dearer one needs 30 days after our letter.",
  params: slug,
  body: z.object({ plan: z.string().max(40), from: Day, until: Day.nullable() }),
  answer: Done,
});

export const holdShop = endpoint({
  id: "holdShop",
  method: "POST",
  path: "/v1/admin/roasteries/:slug/hold",
  door: "us",
  what: "No new orders. The owner reads why. What is paid goes on.",
  params: slug,
  body: z.object({ note: text(1000) }),
  answer: Done,
});
export const releaseShop = endpoint({
  id: "releaseShop",
  method: "POST",
  path: "/v1/admin/roasteries/:slug/release",
  door: "us",
  what: "New orders again, unless a rule stops them for another reason.",
  params: slug,
  body: z.object({ because: text(500) }),
  answer: z.object({ stillHeld: HeldBecause.nullable() }),
});

export const endWithShop = endpoint({
  id: "endWithShop",
  method: "POST",
  path: "/v1/admin/roasteries/:slug/notice",
  door: "us_everything",
  what: "We end the work with a shop, 30 days after our letter, or at once if somebody could be hurt.",
  params: slug,
  body: z.object({ because: text(2000), atOnce: z.boolean() }),
  answer: z.object({ lastOrderOn: Day }),
});

export const ringAtShop = endpoint({
  id: "ringAtShop",
  method: "POST",
  path: "/v1/admin/roasteries/:slug/devices/:id/ring",
  door: "us",
  what: "Lets a tablet of a shop ring once, while its owner is on the phone with us.",
  params: slug.extend({ id: z.uuid() }),
  answer: Done,
});

export const doForShop = endpoint({
  id: "doForShop",
  method: "POST",
  path: "/v1/admin/roasteries/:slug/steps",
  door: "us_everything",
  what: "Takes our notice back, takes a page back that somebody should not have, or lets a shop come back.",
  params: slug,
  body: z.object({ what: z.enum(["notice_back", "free_page", "come_back"]), because: text(1000) }),
  answer: Done,
});
