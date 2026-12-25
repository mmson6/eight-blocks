import { z } from "zod";
import { Cents, Day, Done, Moment, OpenWindow } from "./common";
import { endpoint } from "./endpoint";

// Our own pages, the directory (Web 10.9 to 10.12): every listing with what it needs, one listing with everybody who wants
// something about it, a list from a file, and which roastery to call next.

/** What one listing needs, of all of it the most urgent. */
export const ListingNeeds = z.enum([
  "claim",
  "remove",
  "change",
  "wrong",
  "draft",
  "old",
  "no_hours",
  "orders",
  "theirs",
  "public",
  "down",
]);
export type ListingNeeds = z.infer<typeof ListingNeeds>;
export const ListingsShown = z.enum(["all", "check", "claims", "remove", "suggested", "down"]);
export type ListingsShown = z.infer<typeof ListingsShown>;

const Checked = z.object({ on: Day, by: z.enum(["auto", "desk", "roastery"]) });
const slug = z.object({ slug: z.string().max(80) });

export const listOurListings = endpoint({
  id: "listOurListings",
  method: "GET",
  path: "/v1/admin/listings",
  door: "us",
  what: "The directory, what needs one of us first. Also what somebody suggested, and what was taken down.",
  query: z.object({
    show: ListingsShown.default("all"),
    q: z.string().trim().max(80).optional(),
    from: z.coerce.number().int().min(0).max(100_000).default(0),
  }),
  answer: z.object({
    now: Moment,
    today: Day,
    timeZone: z.string(),
    counts: z.object({
      all: z.number(),
      check: z.number(),
      claims: z.number(),
      remove: z.number(),
      suggested: z.number(),
      down: z.number(),
    }),
    listings: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        /** The part of the city, or the town. */
        place: z.string().nullable(),
        needs: ListingNeeds,
        checked: Checked.nullable(),
        downOn: Day.nullable(),
        photos: z.number(),
        /** People who wait to hear that they can order there. */
        asked: z.number(),
      }),
    ),
    suggested: z.array(
      z.object({ id: z.string(), name: z.string(), address: z.string(), person: z.string(), at: Moment }),
    ),
    more: z.boolean(),
  }),
});
export type OurListingList = z.infer<typeof listOurListings.answer>;

const ContactHow = z.enum(["email", "call", "visit", "instagram"]);
const Prices = z.object({ fromCents: Cents, untilCents: Cents });

/** What stands on the page, and what only we see. */
const Facts = z.object({
  name: z.string(),
  street: z.string().nullable(),
  town: z.string().nullable(),
  region: z.string(),
  postalCode: z.string().nullable(),
  area: z.string().nullable(),
  phone: z.string().nullable(),
  website: z.string().nullable(),
  instagram: z.string().nullable(),
  contactEmail: z.string().nullable(),
  hours: z.array(OpenWindow),
  prices: Prices.nullable(),
  freeShippingFromCents: Cents.nullable(),
  /** null: we do not know. */
  sellsOnline: z.boolean().nullable(),
  pickup: z.boolean().nullable(),
  roastNote: z.string().nullable(),
  sourceNote: z.string().nullable(),
  ourNote: z.string().nullable(),
});
export type ListingFactsRead = z.infer<typeof Facts>;

export const getOurListing = endpoint({
  id: "getOurListing",
  method: "GET",
  path: "/v1/admin/listings/:slug",
  door: "us",
  what: "One listing: its facts, who says that it is theirs, what they want to change, and who asked us to look at it.",
  params: slug,
  answer: z.object({
    now: Moment,
    today: Day,
    timeZone: z.string(),
    slug: z.string(),
    market: z.string(),
    status: z.enum(["draft", "public_info", "roastery_confirmed", "orderable", "removed"]),
    /** It belongs to a roastery, which says itself what stands there. */
    shop: z
      .object({
        slug: z.string(),
        status: z.enum(["page_only", "onboarding", "active", "paused", "offboarded"]),
        takesOrders: z.boolean(),
      })
      .nullable(),
    facts: Facts,
    checked: Checked.nullable(),
    down: z.object({ at: Moment, by: z.string(), because: z.string() }).nullable(),
    at: z.object({ lat: z.number(), lng: z.number() }).nullable(),
    /** The shop that we typed in for it. null: none, or its owner has said yes and it is theirs. */
    typed: z
      .object({
        slug: z.string(),
        visitedOn: Day,
        sentOn: Day.nullable(),
        person: z.string().nullable(),
        openedOn: Day.nullable(),
      })
      .nullable(),
    areas: z.array(z.object({ slug: z.string(), name: z.string() })),
    photos: z.array(
      z.object({
        id: z.string(),
        url: z.string(),
        source: z.enum(["own", "permission", "roastery_upload"]),
        note: z.string().nullable(),
      }),
    ),
    asked: z.number(),
    claims: z.array(
      z.object({
        id: z.string(),
        person: z.string(),
        email: z.string(),
        says: z.enum(["owner", "works_there"]),
        /** The owner of the page has so many days to answer. */
        ownerDays: z.number(),
        method: z
          .enum([
            "email_code",
            "phone_code",
            "email_link",
            "in_person",
            "website_word",
            "instagram",
            "license",
          ])
          .nullable(),
        startedAt: Moment,
        provedAt: Moment.nullable(),
        ownerSaid: z.enum(["nothing", "no"]).nullable(),
        word: z.string().nullable(),
        license: z.object({ number: z.string().nullable(), url: z.string() }).nullable(),
        /** When one of us comes by. */
        visitAt: Moment.nullable(),
        /** One of us decides now. Otherwise the person has something left to do. */
        isOurs: z.boolean(),
      }),
    ),
    changes: z.array(
      z.object({
        id: z.string(),
        field: z.enum(["name", "address", "phone"]),
        before: z.string(),
        after: z.string(),
        isLive: z.boolean(),
        by: z.string().nullable(),
        at: Moment,
      }),
    ),
    reports: z.array(
      z.object({
        id: z.string(),
        kind: z.enum(["facts", "closed_for_good", "does_not_roast", "old_price", "remove_my_page"]),
        body: z.string().nullable(),
        email: z.string().nullable(),
        at: Moment,
      }),
    ),
    toldBy: z.array(z.object({ person: z.string(), email: z.string(), at: Moment })),
    contacts: z.array(
      z.object({ id: z.string(), how: ContactHow, on: Day, note: z.string().nullable(), by: z.string() }),
    ),
    /** The next one that needs a look. */
    next: z.string().nullable(),
  }),
});
export type OurListingPage = z.infer<typeof getOurListing.answer>;

export const getOurPlaces = endpoint({
  id: "getOurPlaces",
  method: "GET",
  path: "/v1/admin/places",
  door: "us",
  what: "The cities with their parts, for the form of a new listing.",
  answer: z.object({
    markets: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        /** The town in the middle. */
        town: z.string().nullable(),
        areas: z.array(z.object({ slug: z.string(), name: z.string() })),
      }),
    ),
  }),
});

const text = (most: number) => z.string().trim().max(most);
/** What one of us types. The server reads phone, website and hours, and says what it cannot read. */
const Typed = z.object({
  name: text(80).min(2),
  street: text(120),
  town: text(60),
  postalCode: z.union([z.literal(""), z.string().regex(/^\d{5}$/)]),
  /** "": the one of the ZIP code. */
  area: text(80),
  phone: text(40),
  website: text(200),
  instagram: text(200),
  contactEmail: z.union([z.literal(""), z.email().max(200)]),
  /** "Mon–Fri 7:00 am–4:00 pm, Sat 8:00 am–2:00 pm" */
  hours: text(400),
  prices: Prices.nullable(),
  freeShippingFromCents: Cents.min(0).nullable(),
  sellsOnline: z.boolean().nullable(),
  pickup: z.boolean().nullable(),
  roastNote: text(300),
  sourceNote: text(300),
  ourNote: text(1000),
});
export type ListingTyped = z.infer<typeof Typed>;

export const addOurListing = endpoint({
  id: "addOurListing",
  method: "POST",
  path: "/v1/admin/listings",
  door: "us",
  what: "A new listing. Checked: it is public at once. Not checked: it waits as a draft.",
  body: z.object({
    facts: Typed,
    isChecked: z.boolean(),
    suggestionId: z.uuid().nullish(),
    /** One with the same name is there, and this is another one. */
    evenIfKnown: z.boolean().default(false),
  }),
  answer: z.object({ slug: z.string() }),
});

export const saveOurListing = endpoint({
  id: "saveOurListing",
  method: "PUT",
  path: "/v1/admin/listings/:slug",
  door: "us",
  what: "The facts of a listing that nobody owns. Checked: compared with their website today.",
  params: slug,
  body: z.object({ facts: Typed, isChecked: z.boolean() }),
  answer: Done,
});

export const removeOurListing = endpoint({
  id: "removeOurListing",
  method: "POST",
  path: "/v1/admin/listings/:slug/remove",
  door: "us",
  what: "Takes a page down. The name stays on our own list. Whoever asked for it hears it.",
  params: slug,
  body: z.object({ because: text(500).min(3), tell: z.email().max(200).nullish() }),
  answer: Done,
});

export const putBackOurListing = endpoint({
  id: "putBackOurListing",
  method: "POST",
  path: "/v1/admin/listings/:slug/put-back",
  door: "us",
  what: "A page that was taken down comes back as a draft, so somebody looks at it first.",
  params: slug,
  body: z.object({ because: text(500).min(3) }),
  answer: Done,
});

export const addOurPhoto = endpoint({
  id: "addOurPhoto",
  method: "POST",
  path: "/v1/admin/listings/:slug/photos",
  door: "us",
  what: "A photo that we took, or that they gave us. The file itself is the body.",
  params: slug,
  query: z.object({ source: z.enum(["own", "permission"]), note: text(300).optional() }),
  answer: Done,
});

export const removeOurPhoto = endpoint({
  id: "removeOurPhoto",
  method: "DELETE",
  path: "/v1/admin/listings/:slug/photos/:id",
  door: "us",
  what: "Takes a photo off a listing that nobody owns.",
  params: slug.extend({ id: z.uuid() }),
  answer: Done,
});

export const decideOurClaim = endpoint({
  id: "decideOurClaim",
  method: "POST",
  path: "/v1/admin/claims/:id",
  door: "us",
  what: "One of us compared the paper, read the message, or stood in the shop.",
  params: z.object({ id: z.uuid() }),
  /** `note`: with a no, they read it. */
  body: z.object({ yes: z.boolean(), note: text(1000).nullish() }),
  answer: Done,
});

export const decidePageChange = endpoint({
  id: "decidePageChange",
  method: "POST",
  path: "/v1/admin/page-changes/:id",
  door: "us",
  what: "A new name, address or phone of a shop. A no puts back what stood there.",
  params: z.object({ id: z.uuid() }),
  body: z.object({ yes: z.boolean(), answer: text(1000).nullish() }),
  answer: Done,
});

export const getOurSuggestion = endpoint({
  id: "getOurSuggestion",
  method: "GET",
  path: "/v1/admin/suggestions/:id",
  door: "us",
  what: "A roastery that somebody did not find, and the listings that it could be.",
  params: z.object({ id: z.uuid() }),
  answer: z.object({
    id: z.string(),
    name: z.string(),
    /** As they typed it, and what we read in it. */
    address: z.string(),
    street: z.string().nullable(),
    town: z.string().nullable(),
    postalCode: z.string().nullable(),
    website: z.string().nullable(),
    instagram: z.string().nullable(),
    person: z.string(),
    email: z.string(),
    at: Moment,
    today: Day,
    timeZone: z.string(),
    isOpen: z.boolean(),
    same: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        address: z.string(),
        status: z.enum(["draft", "public_info", "roastery_confirmed", "orderable", "removed"]),
      }),
    ),
  }),
});
export type OurSuggestion = z.infer<typeof getOurSuggestion.answer>;

export const answerSuggestion = endpoint({
  id: "answerSuggestion",
  method: "POST",
  path: "/v1/admin/suggestions/:id",
  door: "us",
  what: "It is there already, under this address, or it does not belong here, and why.",
  params: z.object({ id: z.uuid() }),
  body: z.union([z.object({ is: z.string().max(80) }), z.object({ no: text(1000).min(3) })]),
  answer: Done,
});

const FileRow = z.object({
  name: z.string(),
  town: z.string().nullable(),
  hasAddress: z.boolean(),
  hasHours: z.boolean(),
  note: z.string().nullable(),
  /** twice: it stands in the file a second time. taken_down: they asked not to be here. */
  is: z.enum(["new", "known", "taken_down", "twice"]),
});
export type ListingFileRow = z.infer<typeof FileRow>;

export const lookAtListingFile = endpoint({
  id: "lookAtListingFile",
  method: "POST",
  path: "/v1/admin/listing-file/look",
  door: "us",
  what: "What a list of ours would bring. The file itself is the body, and nothing is written down.",
  answer: z.object({ rows: z.array(FileRow) }),
});

export const bringInListingFile = endpoint({
  id: "bringInListingFile",
  method: "POST",
  path: "/v1/admin/listing-file/bring-in",
  door: "us",
  what: "Brings in the new ones as drafts. Nobody sees them before one of us has compared them.",
  answer: z.object({ added: z.number() }),
});

// ---- 10.11 and 10.12 Whom to call next ---------------------------------------------------------------

const LastContact = z.object({ how: ContactHow, on: Day, note: z.string().nullable() });

export const getListingActivity = endpoint({
  id: "getListingActivity",
  method: "GET",
  path: "/v1/admin/listing-activity",
  door: "us",
  what: "Roasteries that do not sell here, the one that most people asked for first.",
  query: z.object({ days: z.enum(["30", "90", "all"]).default("30") }),
  answer: z.object({
    today: Day,
    listings: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        /** People, each once a day. */
        viewed: z.number(),
        website: z.number(),
        asked: z.number(),
        /** Went on to a roaster that sells here. */
        nearby: z.number(),
        claimedOn: Day.nullable(),
        /** They have their page, and do not take orders. */
        hasPage: z.boolean(),
        /** They pressed "Stop these emails", or answered no. */
        saidNo: z.boolean(),
        lastContact: LastContact.nullable(),
      }),
    ),
  }),
});
export type ListingActivity = z.infer<typeof getListingActivity.answer>;

export const getOurLead = endpoint({
  id: "getOurLead",
  method: "GET",
  path: "/v1/admin/listing-activity/:slug",
  door: "us",
  what: "What stands in an email to one roastery. One of us sends it from their own inbox.",
  params: slug,
  answer: z.object({
    today: Day,
    slug: z.string(),
    name: z.string(),
    market: z.object({ slug: z.string(), name: z.string() }),
    email: z.string().nullable(),
    /** The last whole month: "2027-03-01". */
    month: Day,
    inMonth: z.object({ viewed: z.number(), website: z.number(), asked: z.number() }),
    last30: z.object({ viewed: z.number(), website: z.number(), asked: z.number() }),
    lastContact: LastContact.nullable(),
    hasPage: z.boolean(),
    saidNo: z.boolean(),
    me: z.string(),
    postalAddress: z.string(),
  }),
});
export type OurLead = z.infer<typeof getOurLead.answer>;

export const noteContact = endpoint({
  id: "noteContact",
  method: "POST",
  path: "/v1/admin/listings/:slug/contacts",
  door: "us",
  what: "We wrote, called, or came by. So nobody hears the same thing twice.",
  params: slug,
  body: z.object({ how: ContactHow, on: Day, note: text(500).nullish() }),
  answer: Done,
});
