import { z } from "zod";
import { Cents, Day, Done } from "./common";
import { endpoint } from "./endpoint";

// The cities with their rules, the sales tax by town, and the days without mail (Web 10.16). And the letters about our terms.

export const CityRule = z.enum([
  "nearbyMiles",
  "readySaleDays",
  "holdDays",
  "closedExtraDays",
  "parcelLateDays",
  "reportDays",
  "autoApproveCents",
  "personFromReports",
  "answerHours",
  "noticeFrom",
  "noticeUntil",
  "partnerPlaces",
  "partnerMonths",
  "claimOwnerDays",
  "claimProtectedDays",
  "bankDays",
  "shopAnswerHours",
  "batchFromReports",
  "wholesaleFirstBps",
  "wholesaleLaterBps",
  "wholesaleFirstMonths",
]);
export type CityRule = z.infer<typeof CityRule>;

/** The middle of a city. Boxes are priced to there. */
const Center = z.object({
  city: z.string().trim().max(80),
  region: z.string().trim().length(2),
  postalCode: z.string().trim().max(10),
});
const Slug = z.object({ slug: z.string().max(60) });
const TaxFiler = z.enum(["roastery", "eightblocks"]);
const Bps = z.number().int().min(0).max(2000);
const Rates = z.object({
  /** Coffee beans. */
  groceries: Bps,
  /** Drinks, mugs, filters. */
  general: Bps,
});

export const getCities = endpoint({
  id: "getCities",
  method: "GET",
  path: "/v1/admin/cities",
  door: "us",
  what: "Every city with its numbers and what it still lacks, the sales tax of the towns, and the days without mail.",
  answer: z.object({
    today: Day,
    cities: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        state: z.discriminatedUnion("is", [
          /** `isAnnounced`: everybody reads "Opening soon" (12.11). */
          z.object({ is: z.literal("planned"), isAnnounced: z.boolean() }),
          z.object({ is: z.enum(["live", "paused"]) }),
        ]),
        timeZone: z.string(),
        center: Center.nullable(),
        shipsTo: z.array(z.string()),
        taxFiledBy: TaxFiler,
        rules: z.record(CityRule, z.number()),
        listed: z.number(),
        /** Shops that take orders. */
        open: z.number(),
        /** From here on the state wants us to send the tax. null: nobody has looked up this state. */
        lineCents: Cents.nullable(),
        lacks: z.array(z.enum(["tax_rules", "middle", "listings", "holidays"])),
      }),
    ),
    towns: z.array(
      z.object({
        region: z.string(),
        town: z.string(),
        now: Rates.extend({ from: Day }).nullable(),
        coming: Rates.extend({ from: Day }).nullable(),
        checkedOn: Day.nullable(),
        /** The page of the state where it stands. */
        source: z.string(),
        /** A shop there, and nobody has looked since the last change of the year. */
        isToDo: z.boolean(),
      }),
    ),
    holidays: z.array(z.object({ on: Day, name: z.string() })),
  }),
});
export type OurCitiesPage = z.infer<typeof getCities.answer>;

export const addCity = endpoint({
  id: "addCity",
  method: "POST",
  path: "/v1/admin/cities",
  door: "us_everything",
  what: "Planned at first: nobody sees it, and we can type listings into it.",
  body: z.object({ name: z.string().trim().min(2).max(60), timeZone: z.string().max(40), center: Center }),
  answer: z.object({ slug: z.string() }),
});
export const changeCity = endpoint({
  id: "changeCity",
  method: "PUT",
  path: "/v1/admin/cities/:slug",
  door: "us_everything",
  what: "Its name, its middle, where its shops ship, and who sends the sales tax to the state.",
  params: Slug,
  body: z.object({
    name: z.string().trim().min(2).max(60),
    center: Center,
    shipsTo: z.array(z.string().trim().length(2)).max(60),
    taxFiledBy: TaxFiler,
  }),
  answer: Done,
});
export const setCityRule = endpoint({
  id: "setCityRule",
  method: "PUT",
  path: "/v1/admin/cities/:slug/rules/:rule",
  door: "us_everything",
  what: "One number. It counts for everything that begins from now on. Orders keep the rules of their day.",
  params: Slug.extend({ rule: CityRule }),
  body: z.object({ value: z.number().int().min(0).max(100_000) }),
  answer: Done,
});
export const announceCity = endpoint({
  id: "announceCity",
  method: "PUT",
  path: "/v1/admin/cities/:slug/soon",
  door: "us_everything",
  what: "“Opening soon” on the page where people choose their city, or not anymore.",
  params: Slug,
  body: z.object({ on: z.boolean() }),
  answer: Done,
});
export const openCity = endpoint({
  id: "openCity",
  method: "POST",
  path: "/v1/admin/cities/:slug/open",
  door: "us_everything",
  what: "Everybody can see it from now on. Whoever waited for it gets one email.",
  params: Slug,
  answer: z.object({ told: z.number() }),
});

export const lookedUpTown = endpoint({
  id: "lookedUpTown",
  method: "POST",
  path: "/v1/admin/tax-towns",
  door: "us",
  what: "Somebody has looked a town up at its state: the same rates, or others from a first day on.",
  body: Rates.extend({
    region: z.string().trim().length(2),
    town: z.string().trim().min(2).max(80),
    from: Day,
    source: z.string().trim().url().max(400),
  }),
  answer: z.object({ isNew: z.boolean() }),
});

export const addMailHolidays = endpoint({
  id: "addMailHolidays",
  method: "POST",
  path: "/v1/admin/mail-holidays",
  door: "us",
  what: "Days on which no mail comes. No page promises a box for one of them.",
  body: z.object({
    days: z
      .array(z.object({ on: Day, name: z.string().trim().min(2).max(80) }))
      .min(1)
      .max(20),
  }),
  answer: Done,
});
export const removeMailHoliday = endpoint({
  id: "removeMailHoliday",
  method: "DELETE",
  path: "/v1/admin/mail-holidays/:on",
  door: "us",
  what: "It was typed in by mistake.",
  params: z.object({ on: Day }),
  answer: Done,
});

// ---- 10.13, below the agreement -----------------------------------------------------------------------------------------

export const announceTerms = endpoint({
  id: "announceTerms",
  method: "POST",
  path: "/v1/admin/terms",
  door: "us_everything",
  what: "Everybody with an account hears what is different in our terms or our privacy page, 30 days before.",
  body: z.object({ startsOn: Day, changes: z.array(z.string().trim().min(3).max(400)).min(1).max(12) }),
  answer: z.object({ told: z.number() }),
});
export const takeTermsBack = endpoint({
  id: "takeTermsBack",
  method: "POST",
  path: "/v1/admin/terms/take-back",
  door: "us_everything",
  what: "Everything stays as it is after all. Everybody who had our letter hears that, too.",
  body: z.object({ because: z.string().trim().min(3).max(500) }),
  answer: z.object({ told: z.number() }),
});
