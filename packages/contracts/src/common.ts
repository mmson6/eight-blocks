import { z } from "zod";

/** A calendar day at the shop: "2027-04-15". */
export const Day = z.iso.date();
/** A moment, in UTC: "2027-04-20T23:00:00.000Z". Pages show it on the shop's clock. */
export const Moment = z.iso.datetime();
/** Money is a whole number of cents. */
export const Cents = z.number().int();

export const Photo = z.object({ url: z.string(), alt: z.string() });
export type Photo = z.infer<typeof Photo>;

export const CoffeeColor = z.enum([
  "raspberry",
  "currant",
  "plum",
  "rust",
  "peach",
  "blossom",
  "mango",
  "honey",
  "straw",
  "lemon",
  "lime",
  "sage",
  "caramel",
  "hazelnut",
  "cinnamon",
  "cocoa",
  "chocolate",
  "smoke",
]);
export type CoffeeColor = z.infer<typeof CoffeeColor>;
/** How a coffee stands in the app: on a field of its color, with its bag alone on it (docs/decisions/0030). */
export const CoffeeLook = z.object({
  /** An app that does not know this color shows a plain field. */
  color: CoffeeColor,
  /** The address of the bag, cut out of its picture. null: a drawn bag stands there. */
  bag: z.string().nullable(),
});
export type CoffeeLook = z.infer<typeof CoffeeLook>;

export const Grind = z.enum(["whole_bean", "drip", "espresso", "french_press"]);
export const HowToGet = z.enum(["pickup", "shipping"]);
export const Taste = z.enum(["fruity_bright", "chocolate_nutty", "bold_dark"]);
/** What somebody likes best. `from`: what they told us, what they bought, or both. */
export const YourTaste = z.object({ family: Taste, from: z.enum(["answers", "orders", "both"]) });

/** Every week, every two or every four. */
export const EveryWeeks = z.union([z.literal(1), z.literal(2), z.literal(4)]);
export type EveryWeeks = z.infer<typeof EveryWeeks>;
/** The regular order behind an order or a payment (Web 12.7). */
export const RegularBehind = z.object({ id: z.string(), everyWeeks: EveryWeeks });

/** What somebody is at a shop: a word to show. What they may do there stands in `can`. */
export const Role = z.enum(["owner", "manager", "staff", "accountant"]);
export type Role = z.infer<typeof Role>;
/** Which doors of a shop stand open for whoever looks (endpoint.ts). A page asks for the door of the call behind its button, and never for a role. */
export const TeamCan = z.object({
  staff: z.boolean(),
  manager: z.boolean(),
  owner: z.boolean(),
  numbers: z.boolean(),
});
export type TeamCan = z.infer<typeof TeamCan>;

/** Minutes after midnight. */
export const OpenWindow = z.object({
  weekday: z.number().int().min(0).max(6),
  opens: z.number().int(),
  closes: z.number().int(),
});
export type OpenWindow = z.infer<typeof OpenWindow>;

export const DayRange = z.object({ from: Day, until: Day });

/** One day that is not like the others. No `windows`: the door stays closed. */
export const OtherDayShown = z.object({
  day: Day,
  windows: z.array(z.object({ opens: z.number().int(), closes: z.number().int() })),
  /** false: the hours are those of every week, and only the sentence is new. */
  isDifferent: z.boolean(),
  note: z.string().nullable(),
});
export type OtherDayShown = z.infer<typeof OtherDayShown>;

/** A shop as it stands next to a coffee or an order. */
export const ShopBrief = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  market: z.string(),
  neighborhood: z.string().nullable(),
  street: z.string().nullable(),
  town: z.string().nullable(),
  /** "IL". A new address of a customer begins with it. */
  region: z.string(),
  /** The street, and the town unless it is the city itself. */
  address: z.string(),
  timeZone: z.string(),
  /** Those of the next seven days, each under its weekday: days off and other hours are in them already. They say whether it is open now. */
  hours: z.array(OpenWindow),
  /** Those of every week, as they stand beside the door. */
  week: z.array(OpenWindow),
  /** The days on which it stays closed, also those that come later. */
  closedDays: z.array(DayRange),
  /** Single days on which it opens or closes at another hour, or that have a sentence of their own. */
  otherDays: z.array(OtherDayShown),
});
export type ShopBrief = z.infer<typeof ShopBrief>;

export const Done = z.object({ ok: z.literal(true) });
export const done = { ok: true } as const;

/** What a city promises. The numbers are its rules (Web 10.16), so no page types them by itself. */
export const CityPromises = z.object({
  /** A bag waits so many days for pickup. */
  holdDays: z.number(),
  /** The shop was closed, or the bag was not ready: so many more days on which it is open. */
  closedDays: z.number(),
  /** A ready bag is sold so many days after its roast. */
  readyDays: z.number(),
  /** A box counts as lost so many days after the last day we had promised. */
  lateDays: z.number(),
  /** So many days after getting it somebody can report a problem. */
  reportDays: z.number(),
  /** A shop answers a question in so many hours. */
  shopHours: z.number(),
  /** One of us answers in so many working hours. */
  answerHours: z.number(),
});
export type CityPromises = z.infer<typeof CityPromises>;

/** Another bag for one that went wrong. off: it does not come either, and the money for it went back. */
export const NewBagState = z.enum(["comes", "there", "off"]);
export type NewBagState = z.infer<typeof NewBagState>;
