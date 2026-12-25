import { z } from "zod";
import { Day, Done, Moment, OpenWindow } from "./common";
import { endpoint } from "./endpoint";
import { NotReady } from "./joining";

// A shop that we type in after a visit: we type (Web 10.23), its owner presses the button in our email (5.56), looks through
// it line by line, and signs (6.20).

const slug = z.object({ slug: z.string().max(80) });
const link = z.object({ link: z.string().max(400) });
const shop = z.object({ shop: z.string().max(80) });
const Email = z.string().trim().toLowerCase().pipe(z.email().max(200));
const PersonName = z.string().trim().min(1).max(80);
const Message = z.string().trim().max(600);

export const PreparedLine = z.enum(["page", "coffees", "roast_days", "ways", "license", "fees"]);
export type PreparedLine = z.infer<typeof PreparedLine>;

/** What we typed, as far as one line of a page needs it. */
export const TypedShop = z.object({
  slug: z.string(),
  name: z.string(),
  address: z.string().nullable(),
  timeZone: z.string(),
  today: Day,
  /** The first name of whoever was there. */
  by: z.string(),
  visitedOn: Day,
  sentOn: Day.nullable(),
  /** Until then the button works. Then we delete what we typed. */
  until: Day.nullable(),
  personName: z.string().nullable(),
  legalName: z.string().nullable(),
  page: z.object({ photos: z.number(), story: z.boolean(), phone: z.string().nullable() }),
  hours: z.array(OpenWindow),
  coffees: z.object({ onSale: z.number(), drafts: z.number() }),
  roastDays: z.array(
    z.object({ weekday: z.number(), closes: z.object({ daysBefore: z.number(), at: z.number() }) }),
  ),
  ways: z.object({ pickup: z.boolean(), ships: z.boolean(), shipsTo: z.array(z.string()) }),
  region: z.string(),
  license: z.object({ kind: z.string(), number: z.string(), until: Day.nullable() }).nullable(),
  /** Only its last digits. The whole number stands on the page about the business. */
  taxAccountEnds: z.string().nullable(),
  needsTaxAccount: z.boolean(),
  agreement: z.object({ version: z.string(), startsOn: Day, url: z.string() }),
  /** Basis points. */
  fees: z.object({
    plan: z.string(),
    own: z.number(),
    first: z.number(),
    repeat: z.number(),
    laterFirst: z.number().nullable(),
    months: z.number().nullable(),
  }),
  /** Lines that the owner has marked as right. */
  checked: z.array(PreparedLine),
  /** What the owner has to do before it can open, besides the signature. */
  missing: z.array(NotReady),
  daysToOpen: z.array(z.object({ on: Day, cheaperUntil: Day.nullable() })),
  firstRoasts: z.array(z.object({ on: Day, orderBy: Moment })),
});
export type TypedShop = z.infer<typeof TypedShop>;

// ---- We -----------------------------------------------------------------------------------------------------

export const prepareShop = endpoint({
  id: "prepareShop",
  method: "POST",
  path: "/v1/admin/prepared",
  door: "us",
  what: "We were there and type the shop in, on a copy of its page. Nothing of it is public.",
  body: z.object({ listing: z.string().max(80), visitedOn: Day }),
  answer: z.object({ slug: z.string() }),
});

export const getPreparedShop = endpoint({
  id: "getPreparedShop",
  method: "GET",
  path: "/v1/admin/prepared/:slug",
  door: "us",
  what: "How far the shop is that we type in, and whether its owner has opened it.",
  params: slug,
  answer: TypedShop.extend({
    state: z.enum(["open", "opened", "ended"]),
    isFinished: z.boolean(),
    to: z.string().nullable(),
    message: z.string().nullable(),
  }),
});
export type PreparedForUs = z.infer<typeof getPreparedShop.answer>;

export const savePreparedShop = endpoint({
  id: "savePreparedShop",
  method: "PUT",
  path: "/v1/admin/prepared/:slug",
  door: "us",
  what: "Save and finish later: whom it is for, and our line to them.",
  params: slug,
  body: z.object({
    to: Email.nullable(),
    personName: PersonName.nullable(),
    message: Message.nullable(),
  }),
  answer: Done,
});

export const sendPreparedShop = endpoint({
  id: "sendPreparedShop",
  method: "POST",
  path: "/v1/admin/prepared/:slug/send",
  door: "us",
  what: "One email with one button, for the owner. Another address makes the button of the older email useless.",
  params: slug,
  body: z.object({ to: Email, personName: PersonName, message: Message.nullable() }),
  answer: Done,
});

export const forgetPreparedShop = endpoint({
  id: "forgetPreparedShop",
  method: "POST",
  path: "/v1/admin/prepared/:slug/forget",
  door: "us",
  what: "Deletes everything we typed. The page in the directory stays as it is.",
  params: slug,
  body: z.object({ because: z.string().trim().min(3).max(500) }),
  answer: Done,
});

// ---- Whoever has the button -----------------------------------------------------------------------------------

export const lookAtPrepared = endpoint({
  id: "lookAtPrepared",
  method: "GET",
  path: "/v1/shop/prepared/:link",
  door: "everybody",
  what: "What we typed, for whoever has the button of our email. After the first press it says only whose it is.",
  params: link,
  answer: z.discriminatedUnion("state", [
    TypedShop.extend({
      state: z.literal("open"),
      to: z.string(),
      /** Then they sign in with a code. Without one the button is enough. */
      hasAccount: z.boolean(),
    }),
    z.object({ state: z.enum(["opened", "ended"]), slug: z.string(), name: z.string(), by: z.string() }),
  ]),
});
export type PreparedForButton = z.infer<typeof lookAtPrepared.answer>;

export const takePreparedShop = endpoint({
  id: "takePreparedShop",
  method: "POST",
  path: "/v1/me/prepared/:link",
  door: "signed_in",
  what: "The first press: the shop belongs to them. Nothing of it is public yet.",
  params: link,
  answer: z.object({ slug: z.string() }),
});

export const refusePreparedShop = endpoint({
  id: "refusePreparedShop",
  method: "POST",
  path: "/v1/shop/prepared/:link/no",
  door: "everybody",
  what: "They do not want it: what we typed is deleted at once.",
  params: link,
  answer: Done,
});

// ---- Its owner -----------------------------------------------------------------------------------------------

export const getTypedShop = endpoint({
  id: "getTypedShop",
  method: "GET",
  path: "/v1/roaster/:shop/prepared",
  door: "owner",
  what: "What we typed for them, to look through.",
  params: shop,
  answer: TypedShop.extend({ isFinished: z.boolean() }),
});
export type PreparedForOwner = z.infer<typeof getTypedShop.answer>;

export const markPreparedLine = endpoint({
  id: "markPreparedLine",
  method: "POST",
  path: "/v1/roaster/:shop/prepared/lines/:line",
  door: "owner",
  what: "This line is right.",
  params: shop.extend({ line: PreparedLine }),
  answer: Done,
});

export const keepOnlyPage = endpoint({
  id: "keepOnlyPage",
  method: "POST",
  path: "/v1/roaster/:shop/prepared/page",
  door: "owner",
  what: "Only the page, no orders: it is public from now on, and nothing is signed.",
  params: shop,
  answer: Done,
});

export const letTypedShopGo = endpoint({
  id: "letTypedShopGo",
  method: "POST",
  path: "/v1/roaster/:shop/prepared/no",
  door: "owner",
  what: "They looked at it and do not want it. All of it is deleted, and the page in the directory stays as it was.",
  params: shop,
  answer: Done,
});

export const signAndOpen = endpoint({
  id: "signAndOpen",
  method: "POST",
  path: "/v1/roaster/:shop/prepared/opening",
  door: "owner",
  what: "All of it is right: the page is public, the agreement is signed, and the shop opens on this day after our look.",
  params: shop,
  body: z.object({
    version: z.string().max(20),
    plan: z.string().max(40),
    name: z.string().trim().min(2).max(80),
    title: z.string().trim().min(1).max(60),
    looked: z.literal(true),
    agrees: z.literal(true),
    on: Day,
  }),
  answer: z.object({ opensAt: Moment }),
});
