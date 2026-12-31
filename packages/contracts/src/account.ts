import { z } from "zod";
import { AddressInput } from "./buying";
import { Cents, CoffeeLook, Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import { FolderTable } from "./numbers-pages";
import { MarketName } from "./shop";

// The person who is signed in (Web group 4).

export const whoAmI = endpoint({
  id: "whoAmI",
  method: "GET",
  path: "/v1/shop/me",
  door: "everybody",
  what: "Who is signed in, for the top of every page. null: nobody.",
  answer: z.object({
    me: z
      .object({
        name: z.string(),
        email: z.string(),
        /** Orders that are not over yet. */
        ordersOnTheWay: z.number(),
        following: z.number(),
        points: z.number(),
        /** Shops this person works at. */
        shops: z.array(
          z.object({
            slug: z.string(),
            name: z.string(),
            role: z.enum(["owner", "manager", "staff", "accountant"]),
          }),
        ),
        /** Offices and cafés that this person orders for (13.8). */
        businesses: z.array(z.object({ slug: z.string(), name: z.string() })),
        /** One of us. */
        us: z.boolean(),
      })
      .nullable(),
  }),
});
export type Me = NonNullable<z.infer<typeof whoAmI.answer>["me"]>;

export const follow = endpoint({
  id: "follow",
  method: "PUT",
  path: "/v1/shop/me/following/:shop",
  door: "signed_in",
  what: "Hear from this roastery before it roasts.",
  params: z.object({ shop: z.string() }),
  answer: Done,
});
export const unfollow = endpoint({
  id: "unfollow",
  method: "DELETE",
  path: "/v1/shop/me/following/:shop",
  door: "signed_in",
  what: "Stop hearing from it.",
  params: z.object({ shop: z.string() }),
  answer: Done,
});
/** What reaches somebody from one roastery. Which way it comes stands in the settings of the emails and of the phone. */
export const HearAbout = z.object({ roastDays: z.boolean(), newCoffee: z.boolean() });
export const setHearAbout = endpoint({
  id: "setHearAbout",
  method: "PUT",
  path: "/v1/shop/me/following/:shop/about",
  door: "signed_in",
  what: "What to hear about from a roastery that somebody follows: each roast, a new coffee.",
  params: z.object({ shop: z.string() }),
  body: HearAbout,
  answer: Done,
});

// ---- Details (Web 4.3) --------------------------------------------------------------------------

export const EmailTopic = z.enum(["roast_days", "new_coffee", "openings", "one_question"]);
export type EmailTopic = z.infer<typeof EmailTopic>;
const EmailTopics = z.record(EmailTopic, z.boolean());

export const getAccount = endpoint({
  id: "getAccount",
  method: "GET",
  path: "/v1/shop/me/account",
  door: "signed_in",
  what: "Name, email, how and where somebody is signed in, and a word about each page of the account.",
  answer: z.object({
    name: z.string(),
    email: z.string(),
    /** Only what can be used here now. */
    ways: z.array(z.object({ way: z.enum(["apple", "google"]), connected: z.boolean() })),
    /** "Chrome on a Mac" */
    here: z.string(),
    others: z.array(z.object({ device: z.string(), since: Moment })),
    ordersOnTheWay: z.number(),
    following: z.number(),
    points: z.number(),
    pointsWorthCents: Cents,
    addresses: z.number(),
    emails: EmailTopics,
  }),
});
export type Account = z.infer<typeof getAccount.answer>;

export const getPoints = endpoint({
  id: "getPoints",
  method: "GET",
  path: "/v1/shop/me/points",
  door: "signed_in",
  what: "How many points somebody has, what happened to them, and the rules of today.",
  answer: z.object({
    today: Day,
    now: z.number(),
    worthCents: Cents,
    /** Of orders that they do not have in their hands yet. */
    coming: z.number(),
    rules: z.object({ perDollar: z.number(), forADollar: z.number(), months: z.number() }),
    /** The last day, once it is less than two months away. */
    endsOn: Day.nullable(),
    rows: z.array(
      z.object({
        id: z.string(),
        what: z.enum([
          "on_the_way",
          "earned",
          "through_the_shop",
          "refunded",
          "used",
          "came_back",
          "ended",
          "from_us",
          /** A friend of theirs has the first coffee (12.10). */
          "brought_a_friend",
          /** They came through the link of a friend: still on the way, and there. */
          "friend_waits",
          "came_with_a_friend",
        ]),
        on: Day.nullable(),
        shops: z.array(z.string()),
        points: z.number(),
      }),
    ),
    /** Everything before this day in one line. */
    before: z.object({ on: Day, orders: z.number(), points: z.number() }).nullable(),
  }),
});
export type PointsPage = z.infer<typeof getPoints.answer>;

export const saveName = endpoint({
  id: "saveName",
  method: "PUT",
  path: "/v1/shop/me/name",
  door: "signed_in",
  what: "The name to say at the counter.",
  body: z.object({ name: z.string().trim().min(1).max(80) }),
  answer: Done,
});

export const signOutElsewhere = endpoint({
  id: "signOutElsewhere",
  method: "POST",
  path: "/v1/shop/me/sessions/end-others",
  door: "signed_in",
  what: "Everywhere else is signed out, this browser stays.",
  answer: Done,
});
export const signEveryoneOut = endpoint({
  id: "signEveryoneOut",
  method: "POST",
  path: "/v1/shop/sign-everyone-out/:token",
  door: "everybody",
  what: "“No, sign everyone out”, from the email about a new sign-in (5.25).",
  params: z.object({ token: z.string().max(600) }),
  answer: Done,
});

const EmailBack = { params: z.object({ token: z.string().max(600) }) } as const;
export const lookAtEmailChange = endpoint({
  id: "lookAtEmailChange",
  method: "GET",
  path: "/v1/shop/email-changes/:token",
  door: "everybody",
  what: "What the button in 5.44 would change back.",
  ...EmailBack,
  answer: z.object({ from: z.string(), to: z.string(), state: z.enum(["open", "undone", "too_late"]) }),
});
export const takeEmailBack = endpoint({
  id: "takeEmailBack",
  method: "POST",
  path: "/v1/shop/email-changes/:token",
  door: "everybody",
  what: "The old address counts again, and everybody is signed out.",
  ...EmailBack,
  answer: Done,
});

// ---- Addresses and cards (Web 4.4, 4.9) ---------------------------------------------------------

export const SavedAddress = z.object({
  id: z.string(),
  recipient: z.string(),
  street: z.string(),
  unit: z.string().nullable(),
  city: z.string(),
  region: z.string(),
  postalCode: z.string(),
  isDefault: z.boolean(),
  /** The mail did not know it, and its owner said that it is right. Nobody asks them again. */
  overruled: z.boolean(),
});
export type SavedAddress = z.infer<typeof SavedAddress>;

export const listAddresses = endpoint({
  id: "listAddresses",
  method: "GET",
  path: "/v1/shop/me/addresses",
  door: "signed_in",
  what: "The addresses somebody keeps, the one they use first.",
  answer: z.object({ addresses: z.array(SavedAddress) }),
});
export const saveAddress = endpoint({
  id: "saveAddress",
  method: "POST",
  path: "/v1/shop/me/addresses",
  door: "signed_in",
  what: "A new address or a changed one. The mail is asked first, and can be overruled.",
  body: AddressInput.extend({
    id: z.uuid().nullable(),
    isDefault: z.boolean(),
    overruled: z.boolean().default(false),
  }),
  answer: z.object({ id: z.string() }),
});
export const deleteAddress = endpoint({
  id: "deleteAddress",
  method: "DELETE",
  path: "/v1/shop/me/addresses/:id",
  door: "signed_in",
  what: "This address goes.",
  params: z.object({ id: z.uuid() }),
  answer: Done,
});

export const listCards = endpoint({
  id: "listCards",
  method: "GET",
  path: "/v1/shop/me/cards",
  door: "signed_in",
  what: "The cards somebody keeps at Stripe. We know the last four numbers.",
  answer: z.object({
    cards: z.array(
      z.object({
        id: z.string(),
        brand: z.string(),
        last4: z.string(),
        endsMonth: z.number(),
        endsYear: z.number(),
      }),
    ),
  }),
});
export const removeCard = endpoint({
  id: "removeCard",
  method: "DELETE",
  path: "/v1/shop/me/cards/:id",
  door: "signed_in",
  what: "This card goes, at Stripe too.",
  params: z.object({ id: z.string().min(1).max(100) }),
  answer: Done,
});
export const openCardFields = endpoint({
  id: "openCardFields",
  method: "POST",
  path: "/v1/shop/me/card-fields",
  door: "signed_in",
  what: "Lets the card fields of the checkout show the cards somebody keeps. null: they work without it.",
  /** Without the box "Save for next time": the page itself says that this card is kept. */
  query: z.object({
    kept: z.literal("1").optional(),
    /** The card sheet of the app shows the same cards, and wants to know whose they are. */
    app: z.literal("1").optional(),
  }),
  answer: z.object({ browserSecret: z.string().nullable(), holder: z.string().nullable() }),
});

// ---- Emails and roasters (Web 4.5, 4.6) ---------------------------------------------------------

export const getEmailTopics = endpoint({
  id: "getEmailTopics",
  method: "GET",
  path: "/v1/shop/me/emails",
  door: "signed_in",
  what: "Which emails somebody wants, besides those about their orders.",
  answer: z.object({ topics: EmailTopics }),
});
export const setEmailTopic = endpoint({
  id: "setEmailTopic",
  method: "PUT",
  path: "/v1/shop/me/emails/:topic",
  door: "signed_in",
  what: "One kind of email on or off.",
  params: z.object({ topic: EmailTopic }),
  body: z.object({ on: z.boolean() }),
  answer: Done,
});

export const listFollowing = endpoint({
  id: "listFollowing",
  method: "GET",
  path: "/v1/shop/me/following",
  door: "signed_in",
  what: "The roasters somebody follows, by their next roast.",
  answer: z.object({
    market: MarketName,
    shops: z.array(
      z.object({
        slug: z.string(),
        name: z.string(),
        market: z.string(),
        /** The bag that is roasted next. */
        look: CoffeeLook.nullable(),
        nextRoast: z.object({ on: Day, orderBy: Moment, timeZone: z.string() }).nullable(),
        /** It takes no orders now. */
        away: z.object({ until: Day.nullable() }).nullable(),
        orders: z.number(),
        about: HearAbout,
      }),
    ),
  }),
});

// ---- A copy, and leaving (Web 4.3, 4.7) ---------------------------------------------------------

export const askForCopy = endpoint({
  id: "askForCopy",
  method: "POST",
  path: "/v1/shop/me/copy",
  door: "signed_in",
  what: "An email with a link to all we know about this person. Once a day.",
  answer: Done,
});
export const openCopy = endpoint({
  id: "openCopy",
  method: "GET",
  path: "/v1/shop/me/copy/:token",
  door: "signed_in",
  what: "The copy behind that link, made now, for the person it is about.",
  params: z.object({ token: z.string().max(600) }),
  answer: z.object({ on: Day, tables: z.array(FolderTable) }),
});

export const LeftBecause = z.enum([
  "buys_elsewhere",
  "too_many_messages",
  "too_expensive",
  "no_roaster_near",
  "second_account",
]);
export const lookAtLeaving = endpoint({
  id: "lookAtLeaving",
  method: "GET",
  path: "/v1/shop/me/leaving",
  door: "signed_in",
  what: "What would still wait if somebody deleted their account now.",
  answer: z.object({
    onTheWay: z.number(),
    /** Orders that have arrived, with a report we have not answered or money that may not be back yet. */
    notFinished: z.number(),
    /** Shops that nobody else owns. They come first. */
    owns: z.array(z.object({ slug: z.string(), name: z.string() })),
    /** Businesses that nobody else orders coffee for. */
    endsFor: z.array(z.object({ slug: z.string(), name: z.string() })),
  }),
});
export const deleteAccount = endpoint({
  id: "deleteAccount",
  method: "POST",
  path: "/v1/shop/me/leaving",
  door: "signed_in",
  what: "The account goes today. Only what an open order needs stays until 14 days after the last one.",
  body: z.object({ because: LeftBecause.nullable() }),
  answer: Done,
});
