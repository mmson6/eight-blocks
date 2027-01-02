import { z } from "zod";
import { DayRange, Done, Moment, Photo, ShopBrief } from "./common";
import { endpoint } from "./endpoint";

// At the counter (App C.1 to C.13): "I am here", "I have my coffee", and the page of a friend who picks up.

const byNumber = z.object({ number: z.string().max(20) });
const byToken = z.object({ token: z.string().min(8).max(120) });

/**
 * quiet: nobody has pressed it, or it is long over. told: it rings in the shop. seen: somebody there has tapped. opens_soon: the door opens at
 * `opensAt`. say_name: no screen can ring, nobody has tapped, or nobody came. not_here: they looked, and nobody was there. closed: the shop
 * stays closed today. done: they have the coffee.
 */
export const HereState = z.enum([
  "quiet",
  "told",
  "seen",
  "opens_soon",
  "say_name",
  "not_here",
  "closed",
  "done",
]);
export type HereState = z.infer<typeof HereState>;
export const Here = z.object({
  state: HereState,
  /** When it rang, when somebody saw it, or when it ended. */
  at: Moment.nullable(),
  /** The door opens then. null: it is open. */
  opensAt: Moment.nullable(),
  /** false: in this shop nothing rings, and the page only shows the name. */
  rings: z.boolean(),
  isOpen: z.boolean(),
  /** So often it can ring for this order in the next minutes. */
  left: z.number(),
  /** The other bags of this person on the same shelf. They ring together, and they are handed over together. */
  together: z.array(z.string()),
  now: Moment,
});
export type Here = z.infer<typeof Here>;

export const lookAtHere = endpoint({
  id: "lookAtHere",
  method: "GET",
  path: "/v1/shop/orders/:number/here",
  door: "customer",
  what: "What the shop knows of somebody at its counter. The page asks every few seconds while it is open.",
  params: byNumber,
  answer: Here,
});

export const sayHere = endpoint({
  id: "sayHere",
  method: "POST",
  path: "/v1/shop/orders/:number/here",
  door: "customer",
  what: "I am here: it rings in the shop, once for all bags of this person. Nobody finds it: it rings again. I am not there yet: nobody has to look anymore.",
  params: byNumber,
  body: z.object({ what: z.enum(["counter", "not_found", "not_yet"]) }),
  answer: Here,
});

export const sayGotIt = endpoint({
  id: "sayGotIt",
  method: "POST",
  path: "/v1/shop/orders/:number/have-it",
  door: "customer",
  what: "I have my coffee. It counts like “Hand over” in the shop, and can be taken back for ten minutes.",
  params: byNumber,
  answer: z.object({
    /** All that went over the counter together. */
    numbers: z.array(z.string()),
  }),
});

export const undoGotIt = endpoint({
  id: "undoGotIt",
  method: "DELETE",
  path: "/v1/shop/orders/:number/have-it",
  door: "customer",
  what: "It was a slip of the finger: the bag is still there.",
  params: byNumber,
  answer: Done,
});

export const nameForCounter = endpoint({
  id: "nameForCounter",
  method: "PUT",
  path: "/v1/shop/orders/:number/counter-name",
  door: "customer",
  what: "The same name in letters that the counter can read. It is on the sticker, and it stays for the next orders (App C.13).",
  params: byNumber,
  body: z.object({ name: z.string().trim().min(1).max(60) }),
  answer: Done,
});

// ---- A friend picks it up (App C.8) ----

export const makeFriendLink = endpoint({
  id: "makeFriendLink",
  method: "POST",
  path: "/v1/shop/orders/:number/friend",
  door: "customer",
  what: "A link for somebody else who picks it up. An older one ends. With an address we send it, too.",
  params: byNumber,
  body: z.object({ email: z.email().max(200).optional() }),
  answer: z.object({ url: z.string() }),
  limit: { most: 30, per: "day" },
});

export const endFriendLink = endpoint({
  id: "endFriendLink",
  method: "DELETE",
  path: "/v1/shop/orders/:number/friend",
  door: "customer",
  what: "I pick it up myself after all. The link shows nothing anymore.",
  params: byNumber,
  answer: Done,
});

export const FriendPickup = z.object({
  /**
   * waits: it is not ready yet. ready: go there. stays: its roast was stopped, so nobody hands it over. asks: nobody can make it, and whoever
   * bought it says what they want instead. picked_up: somebody has it. over: the link has ended, and everything below is empty.
   */
  state: z.enum(["waits", "ready", "stays", "asks", "picked_up", "over"]),
  pickup: z
    .object({
      /** "Dana", who asked for the favor. */
      from: z.string(),
      /** The name to say at the counter. */
      name: z.string(),
      code: z.string(),
      shop: ShopBrief.extend({
        at: z.object({ lat: z.number(), lng: z.number() }).nullable(),
        pickupNote: z.string().nullable(),
        phone: z.string().nullable(),
      }),
      coffees: z.array(
        z.object({
          name: z.string(),
          size: z.string(),
          grind: z.string(),
          quantity: z.number(),
          photo: Photo.nullable(),
        }),
      ),
      pickupFrom: Moment.nullable(),
      /** The shop needed longer than it had said. */
      newTime: z.boolean(),
      holdUntil: DayRange.shape.until.nullable(),
      here: Here,
    })
    .nullable(),
});
export type FriendPickup = z.infer<typeof FriendPickup>;

export const getFriendPickup = endpoint({
  id: "getFriendPickup",
  method: "GET",
  path: "/v1/shop/pickup/:token",
  door: "everybody",
  what: "What a friend needs who picks up a bag: the name, the code and the way. Nothing about the money.",
  params: byToken,
  answer: FriendPickup,
});

export const friendSays = endpoint({
  id: "friendSays",
  method: "POST",
  path: "/v1/shop/pickup/:token/here",
  door: "everybody",
  what: "The friend is at the counter or not there yet, nobody finds the bag, or the door is closed. A closed door tells the customer, too.",
  params: byToken,
  body: z.object({ what: z.enum(["counter", "not_found", "not_yet", "door"]) }),
  answer: Here,
});
