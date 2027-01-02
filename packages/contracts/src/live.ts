import { z } from "zod";
import { CoffeeColor, Done, Moment } from "./common";
import { endpoint } from "./endpoint";

// The order on the lock screen (App C.1), and phones that paid without an account.

export const LiveWords = z.object({
  title: z.string(),
  line: z.string().nullable(),
  /** "Open until", "3:00", "pm" */
  time: z.object({ label: z.string(), hour: z.string(), half: z.string() }).nullable(),
  /** The name for whoever stands behind the counter. */
  name: z.string().nullable(),
  /** The words on the two buttons. null: that one is not there now. */
  here: z.string().nullable(),
  no: z.string().nullable(),
  tone: z.enum(["go", "wait", "closed"]),
});
export type LiveWords = z.infer<typeof LiveWords>;

/** What stands on the screen. The same text comes as a message from our server, and a phone draws it without asking anybody. */
export const LiveCard = z.object({
  /** One place on the screen for each order and day. */
  place: z.string(),
  number: z.string(),
  /** It says "I am here" and "Not today" for this order today, and nothing else. No sign-in is needed. */
  key: z.string(),
  /** Its page, as on the website. */
  opens: z.string(),
  /** Of the first coffee. */
  color: CoffeeColor,
  now: LiveWords,
  /** From this moment on, `next` is true, also without a signal. */
  turns: Moment.nullable(),
  next: LiveWords.nullable(),
});
export type LiveCard = z.infer<typeof LiveCard>;

const byNumber = z.object({ number: z.string().max(20) });
const PushAddress = z.string().min(16).max(4_096);

export const keepGuestPhone = endpoint({
  id: "keepGuestPhone",
  method: "PUT",
  path: "/v1/shop/checkouts/:id/phone",
  door: "customer",
  what: "This phone paid without an account. It hears about this payment, and about nothing else.",
  params: z.object({ id: z.string().max(80) }),
  body: z.object({
    platform: z.enum(["ios", "android"]),
    token: PushAddress,
    /** Only an iPhone: with it an order appears on the lock screen by itself. */
    liveToken: PushAddress.nullable(),
  }),
  answer: Done,
});

export const getLockScreen = endpoint({
  id: "getLockScreen",
  method: "GET",
  path: "/v1/shop/lock-screen",
  door: "everybody",
  what: "Which orders belong on the lock screen now. The app asks when it opens, and puts right what a lost message has left behind.",
  answer: z.object({ cards: z.array(LiveCard) }),
});

export const setLockScreen = endpoint({
  id: "setLockScreen",
  method: "PUT",
  path: "/v1/shop/orders/:number/lock-screen",
  door: "customer",
  what: "“I am coming today” brings the order onto the lock screen (App C.7), and “Not today” takes it away on all phones.",
  params: byNumber,
  body: z.object({
    today: z.boolean(),
    /** The address of this phone. It shows the card by itself, so nothing is sent to it. */
    phone: PushAddress.nullable(),
  }),
  answer: z.object({ card: LiveCard.nullable() }),
});

export const keepLiveCard = endpoint({
  id: "keepLiveCard",
  method: "PUT",
  path: "/v1/shop/lock-screen/address",
  door: "everybody",
  what: "An iPhone gives each card on its lock screen an address of its own, also while the app is closed. Changes go there. The key says which order it is.",
  body: z.object({ key: z.string().min(20).max(400), phone: PushAddress.nullable(), token: PushAddress }),
  answer: Done,
  limit: { most: 60, per: "hour" },
});

export const tapLockScreen = endpoint({
  id: "tapLockScreen",
  method: "POST",
  path: "/v1/shop/lock-screen/taps",
  door: "everybody",
  what: "A tap on the lock screen or under a notice, while the app may be closed. The key says which order it is.",
  body: z.object({ key: z.string().min(20).max(400), what: z.enum(["here", "not_today"]) }),
  answer: z.object({ card: LiveCard.nullable() }),
  limit: { most: 60, per: "hour" },
});
