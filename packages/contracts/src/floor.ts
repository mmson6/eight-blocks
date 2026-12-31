import { z } from "zod";
import { CoffeeLook, Day, Done, Moment, Photo } from "./common";
import { endpoint } from "./endpoint";
import { ToKeep } from "./work";

// The floor of a shop (roasters 2.2, 8.7, 8.10, 8.14, 8.15, 12.1 to 12.17): who stands at the counter, the tablets that belong to the shop,
// and the phones of the team.

const shop = z.object({ shop: z.string().max(80) });
const byId = shop.extend({ id: z.uuid() });

// ---- Is anything new? ---------------------------------------------------------------------------

export const Waiting = z.object({
  id: z.string(),
  /** counter: they are here. not_found: they are still here, and nobody finds the bag. door: the shop should be open, and is not. */
  kind: z.enum(["counter", "not_found", "door"]),
  /** "Dana K." The whole line can read the screen. */
  name: z.string(),
  since: Moment,
  /** Somebody of the team has tapped, so nothing rings anymore. */
  seen: z.boolean(),
  /** "We open in 5 minutes": then. */
  opensAt: Moment.nullable(),
  orders: z.array(
    z.object({
      number: z.string(),
      coffees: z.array(
        z.object({
          name: z.string(),
          size: z.string(),
          grind: z.string(),
          quantity: z.number(),
          look: CoffeeLook,
          photo: Photo.nullable(),
          decaf: z.boolean(),
        }),
      ),
      /** One bag of it must not leave the shop. Then `coffees` are the others, and `staysHere` names it. */
      stopped: z.boolean(),
      /** None of its bags may. */
      stays: z.boolean(),
      staysHere: z.array(z.string()),
      /** Bought from the ready bags a moment ago. It still stands with those that anybody can buy, and has no name on it. */
      fromShelf: z.boolean(),
      roastedOn: Day.nullable(),
    }),
  ),
});
export type Waiting = z.infer<typeof Waiting>;

export const DevicePlace = z.enum(["counter", "roaster", "packing", "all"]);
export type DevicePlace = z.infer<typeof DevicePlace>;
export const WhenHere = z.enum(["until_tap", "once", "show", "nothing"]);
export type WhenHere = z.infer<typeof WhenHere>;
export const WhenSold = z.enum(["once", "show", "nothing"]);
export type WhenSold = z.infer<typeof WhenSold>;

/** A tablet or a phone that belongs to the shop, as its own settings show it. */
export const ShopDevice = z.object({
  id: z.string(),
  kind: z.enum(["tablet", "phone"]),
  platform: z.enum(["ios", "android"]),
  /** "iPad", "Galaxy Tab A9" */
  model: z.string(),
  /** "Counter", "Counter 2" */
  name: z.string(),
  /** null: nobody has said it yet. */
  place: DevicePlace.nullable(),
  whenHere: WhenHere,
  whenSold: WhenSold,
  printsSold: z.boolean(),
  staysOn: z.boolean(),
  quietUntil: Moment.nullable(),
  seenAt: Moment.nullable(),
  battery: z.number().nullable(),
  isCharging: z.boolean().nullable(),
  version: z.string().nullable(),
  /** false: it is too quiet, or it may not make a sound. */
  canRing: z.boolean().nullable(),
  /** A speaker for music instead of its own. */
  soundGoesTo: z.string().nullable(),
  addedOn: Day,
});
export type ShopDevice = z.infer<typeof ShopDevice>;

export const Pulse = z.object({
  /** Another one than before: load again what is on the screen. */
  stamp: z.string(),
  now: Moment,
  today: Day,
  /** The shop is open at this moment. */
  isOpen: z.boolean(),
  /** Whoever came first stands first. */
  here: z.array(Waiting),
  /** Bags that somebody has bought a moment ago, and that should be set aside. */
  toSetAside: z.array(
    z.object({
      number: z.string(),
      name: z.string(),
      coffees: z.string(),
      by: Moment,
      /** null: it is a whole pickup, and its customer hears that it is ready. */
      keep: ToKeep.nullable(),
    }),
  ),
  /** "Is it you, at the counter?", for this person. */
  itsMe: z.object({ id: z.string(), device: z.string(), until: Moment }).nullable(),
  /** Only on a tablet or a phone of the shop. */
  device: ShopDevice.extend({
    /** Somebody wants to hear it now. */
    ringAskedAt: Moment.nullable(),
    /** "It is me": who, and until when. */
    acts: z.object({ name: z.string(), until: Moment }).nullable(),
  }).nullable(),
  /** This phone says nothing about the counter today. */
  isOffToday: z.boolean(),
  /** A tablet at the counter rings, so a browser beside it stays quiet. */
  tabletRings: z.boolean(),
});
export type Pulse = z.infer<typeof Pulse>;

export const getPulse = endpoint({
  id: "getPulse",
  method: "POST",
  path: "/v1/roaster/:shop/pulse",
  door: "member",
  evenOld: true,
  what: "Is anything new? A tablet asks every ten seconds while the shop is open, and says how it is. An accountant sees nobody in it.",
  params: shop,
  body: z.object({
    tablet: z
      .object({
        battery: z.number().int().min(0).max(100).nullable(),
        isCharging: z.boolean().nullable(),
        version: z.string().max(40),
        canRing: z.boolean().nullable(),
        soundGoesTo: z.string().max(80).nullable(),
        /** It goes behind a cash register that fills the whole screen. From now on a ring comes to it as a notice. */
        isBehind: z.boolean(),
      })
      .optional(),
    /** The page Today of the website. A browser may only make a sound after somebody has clicked on the page. */
    browser: z.object({ canRing: z.boolean() }).optional(),
  }),
  answer: Pulse,
});

export const answerHere = endpoint({
  id: "answerHere",
  method: "POST",
  path: "/v1/roaster/:shop/here/:id",
  door: "staff",
  evenOld: true,
  what: "Somebody has seen the person at the counter or at the door. The first tap ends the ring on every device.",
  params: byId,
  body: z.object({ answer: z.enum(["one_minute", "here_it_is", "not_here", "opens_soon"]) }),
  answer: Done,
});

// ---- Tablets and phones of the shop -------------------------------------------------------------

const Secret = z.string().min(24).max(200);

export const askForShop = endpoint({
  id: "askForShop",
  method: "POST",
  path: "/v1/roaster-devices",
  door: "everybody",
  evenOld: true,
  what: "A new tablet shows a code. An owner or a manager lets it in with it.",
  body: z.object({
    kind: z.enum(["tablet", "phone"]),
    platform: z.enum(["ios", "android"]),
    model: z.string().trim().min(1).max(80),
    /** A long word that this device has made up. Only with it can it take the yes. */
    secret: Secret,
  }),
  answer: z.object({
    id: z.string(),
    /** Six letters and numbers, for whoever types it. */
    code: z.string(),
    /** What the square code holds. */
    url: z.string(),
    until: Moment,
  }),
  limit: { most: 60, per: "hour" },
});

export const didTheyLetMeIn = endpoint({
  id: "didTheyLetMeIn",
  method: "POST",
  path: "/v1/roaster-devices/:id",
  door: "everybody",
  evenOld: true,
  what: "The new tablet asks every few seconds. After a yes it signs in with the same word.",
  params: z.object({ id: z.uuid() }),
  body: z.object({ secret: Secret }),
  answer: z.object({ state: z.enum(["waits", "added", "ended"]) }),
  limit: "none",
});

export const getAskingDevice = endpoint({
  id: "getAskingDevice",
  method: "GET",
  path: "/v1/roaster/:shop/devices/asking/:code",
  door: "manager",
  what: "What stands behind a code: “Add this iPad to Blue Door?”",
  person: true,
  params: shop.extend({
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{6}$/)
      .toUpperCase(),
  }),
  answer: z.object({
    kind: z.enum(["tablet", "phone"]),
    platform: z.enum(["ios", "android"]),
    model: z.string(),
  }),
});

export const addShopDevice = endpoint({
  id: "addShopDevice",
  method: "POST",
  path: "/v1/roaster/:shop/devices",
  door: "manager",
  what: "Yes, add it. It works as staff, and stays when somebody leaves.",
  person: true,
  params: shop,
  body: z.object({
    code: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{6}$/)
      .toUpperCase(),
  }),
  answer: z.object({ id: z.string() }),
});

export const listShopDevices = endpoint({
  id: "listShopDevices",
  method: "GET",
  path: "/v1/roaster/:shop/devices",
  door: "manager",
  what: "The tablets and phones that belong to the shop, and how each of them is.",
  params: shop,
  answer: z.object({ now: Moment, devices: z.array(ShopDevice) }),
});

const DeviceWish = z.object({
  place: DevicePlace.optional(),
  whenHere: WhenHere.optional(),
  whenSold: WhenSold.optional(),
  printsSold: z.boolean().optional(),
  staysOn: z.boolean().optional(),
  /** "Quiet for an hour". The ring comes back by itself. */
  quiet: z.boolean().optional(),
});

export const setShopDevice = endpoint({
  id: "setShopDevice",
  method: "PATCH",
  path: "/v1/roaster/:shop/devices/:id",
  door: "manager",
  what: "Where one of them stands, and what it does.",
  params: byId,
  body: DeviceWish,
  answer: Done,
});

export const setThisDevice = endpoint({
  id: "setThisDevice",
  method: "PATCH",
  path: "/v1/roaster/:shop/device",
  door: "staff",
  evenOld: true,
  what: "The same, on the tablet itself, by anybody on the shift.",
  params: shop,
  body: DeviceWish,
  answer: Done,
});

export const letItRing = endpoint({
  id: "letItRing",
  method: "POST",
  path: "/v1/roaster/:shop/devices/:id/ring",
  door: "manager",
  evenOld: true,
  what: "Let it ring now, to find out whether one hears it.",
  params: byId,
  answer: Done,
});

export const signOutDevice = endpoint({
  id: "signOutDevice",
  method: "DELETE",
  path: "/v1/roaster/:shop/devices/:id",
  door: "manager",
  what: "Signed out, from anywhere. It forgets the names on it.",
  person: true,
  params: byId,
  answer: Done,
});

// ---- "It is me" ---------------------------------------------------------------------------------

export const whoIsOnShift = endpoint({
  id: "whoIsOnShift",
  method: "GET",
  path: "/v1/roaster/:shop/device/people",
  door: "staff",
  what: "Who may see more on this tablet: the first names, and nothing else.",
  params: shop,
  answer: z.array(z.object({ id: z.string(), name: z.string() })),
});

export const askItsMe = endpoint({
  id: "askItsMe",
  method: "POST",
  path: "/v1/roaster/:shop/device/its-me",
  door: "staff",
  evenOld: true,
  what: "It is me: this person’s own phone asks “Is it you, at the counter?”",
  params: shop,
  body: z.object({ person: z.string().max(80) }),
  answer: z.object({ id: z.string(), until: Moment }),
});

export const didTheySayYes = endpoint({
  id: "didTheySayYes",
  method: "GET",
  path: "/v1/roaster/:shop/device/its-me/:id",
  door: "staff",
  evenOld: true,
  what: "What this person has said on their phone. The tablet asks while it waits.",
  params: byId,
  answer: z.object({ said: z.enum(["nothing", "yes", "no", "too_late"]) }),
});

export const askItsMeByEmail = endpoint({
  id: "askItsMeByEmail",
  method: "POST",
  path: "/v1/roaster/:shop/device/its-me/:id/email",
  door: "staff",
  evenOld: true,
  what: "The phone is not here: six numbers by email instead.",
  params: byId,
  answer: Done,
});

export const typeItsMe = endpoint({
  id: "typeItsMe",
  method: "POST",
  path: "/v1/roaster/:shop/device/its-me/:id/code",
  door: "staff",
  evenOld: true,
  what: "The six numbers from the email.",
  params: byId,
  body: z.object({
    code: z
      .string()
      .trim()
      .regex(/^\d{6}$/),
  }),
  answer: Done,
});

export const endItsMe = endpoint({
  id: "endItsMe",
  method: "DELETE",
  path: "/v1/roaster/:shop/device/its-me",
  door: "staff",
  evenOld: true,
  what: "The ten minutes are over: a tap on “End”, a dark screen, or another app.",
  params: shop,
  answer: Done,
});

export const answerItsMe = endpoint({
  id: "answerItsMe",
  method: "POST",
  path: "/v1/shop/me/its-me/:id",
  door: "signed_in",
  evenOld: true,
  what: "Yes, it is me, or no: from their own phone.",
  params: z.object({ id: z.uuid() }),
  body: z.object({ isMe: z.boolean() }),
  answer: Done,
});

// ---- The phones of the team ---------------------------------------------------------------------

export const TeamTopic = z.enum([
  "here",
  "sold",
  "question",
  "forgotten",
  "next_roast",
  "new_order",
  "happened",
  "week",
  "money",
  "payout",
]);
export type TeamTopic = z.infer<typeof TeamTopic>;

export const keepTeamPhone = endpoint({
  id: "keepTeamPhone",
  method: "PUT",
  path: "/v1/roaster-phone",
  door: "signed_in",
  evenOld: true,
  what: "This phone shows our notices about the shops of this person. The app says so each time it opens.",
  body: z.object({
    platform: z.enum(["ios", "android"]),
    token: z.string().min(8).max(4096),
    /** The quiet hours go by the clock of the phone: "America/Chicago". */
    timeZone: z.string().max(60).nullable(),
    /** One of our widgets stands on a screen of this phone. It hears of changes without a sound. */
    hasWidget: z.boolean().optional(),
  }),
  answer: Done,
});

export const dropTeamPhone = endpoint({
  id: "dropTeamPhone",
  method: "DELETE",
  path: "/v1/roaster-phone",
  door: "signed_in",
  evenOld: true,
  what: "It does not let us show anything anymore.",
  answer: Done,
});

export const getPhoneAlerts = endpoint({
  id: "getPhoneAlerts",
  method: "GET",
  path: "/v1/roaster/:shop/phone-alerts",
  door: "member",
  what: "What comes to this person’s phone from this shop, and until when they are on vacation.",
  params: shop,
  answer: z.object({
    alerts: z.array(z.object({ topic: TeamTopic, on: z.boolean() })),
    vacationUntil: Day.nullable(),
    /** false: whoever goes on vacation now is the last one who can answer our questions. */
    someoneElseCanAnswer: z.boolean(),
    /** A tablet at the counter rings first. */
    hasTablet: z.boolean(),
  }),
});

export const setPhoneAlerts = endpoint({
  id: "setPhoneAlerts",
  method: "PATCH",
  path: "/v1/roaster/:shop/phone-alerts",
  door: "member",
  what: "One or more of them on or off.",
  params: shop,
  body: z.partialRecord(TeamTopic, z.boolean()),
  answer: Done,
});

export const setVacation = endpoint({
  id: "setVacation",
  method: "PUT",
  path: "/v1/roaster-vacation",
  door: "signed_in",
  what: "Quiet until the chosen day, for all shops of this person. Only a coffee that nobody should drink comes all the same.",
  body: z.object({ until: Day.nullable() }),
  answer: Done,
});

export const setOffToday = endpoint({
  id: "setOffToday",
  method: "PUT",
  path: "/v1/roaster/:shop/off-today",
  door: "member",
  evenOld: true,
  what: "This phone says nothing about the counter of this shop until tomorrow.",
  params: shop,
  body: z.object({ off: z.boolean() }),
  answer: Done,
});

export const ShopNote = z.object({
  id: z.string(),
  /** Which picture stands beside it. */
  kind: z.string(),
  title: z.string(),
  body: z.string(),
  /** The address of its page, as on the website. */
  opens: z.string(),
  at: Moment,
  on: Day,
  isOver: z.boolean(),
});
export type ShopNote = z.infer<typeof ShopNote>;

export const listShopNotes = endpoint({
  id: "listShopNotes",
  method: "GET",
  path: "/v1/roaster/:shop/notes",
  door: "member",
  what: "What happened, as far as this person may see it: two weeks, the newest first.",
  params: shop,
  answer: z.object({ today: Day, notes: z.array(ShopNote) }),
});
