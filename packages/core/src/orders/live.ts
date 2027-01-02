import { atLocal, localTime } from "../shared/local-time";
import { addDays, type PlainDate } from "../shared/plain-date";
import { HERE, type HereState } from "./here";
import { type Door, windowsOn } from "./hold";

// The order on the lock screen (App C.1): on which days it stands there, what it says, and what it says by itself once a moment has passed. An
// iPhone without a signal cannot take it away. So everything we send holds two faces: this one, and the one from the next moment on.

const MINUTE = 60_000;

export const LIVE = {
  /** Nobody leaves for a shop that closes in a few minutes. Then the order appears on the next day. */
  openFor: 30,
  /** Not earlier in the morning. */
  notBefore: 7 * 60,
  /** Apple takes it away after eight hours. A little before that it begins once more. */
  againAfter: (7 * 60 + 45) * MINUTE,
} as const;

/** One of them stands on the screen at a time. All moments are those of the shop. */
export type LiveFace =
  /** Come by until then. */
  | { readonly says: "ready"; readonly until: Date }
  /** They looked, and nobody was there: the button is back. */
  | { readonly says: "not_here"; readonly until: Date }
  | { readonly says: "told" | "seen" | "say_name" }
  /** "We open in 5 minutes" */
  | { readonly says: "opens_soon"; readonly at: Date }
  /** Before the first hour of the day, or in a break. `again`: it was open today already. */
  | { readonly says: "opens"; readonly at: Date; readonly again: boolean }
  /** The shop needs longer. */
  | { readonly says: "later"; readonly at: Date }
  /** Closed for the day. `opens` null: we do not know when it opens again. */
  | { readonly says: "closed"; readonly opens: Date | null };

export interface LiveShows {
  readonly now: LiveFace;
  /** From this moment on `next` is true, also on a phone that hears nothing. */
  readonly turns: Date | null;
  readonly next: LiveFace | null;
}

type Shop = Door & { readonly timeZone: string };
interface Times {
  readonly opens: Date;
  readonly closes: Date;
}

const timesOn = (shop: Shop, day: PlainDate): Times[] =>
  windowsOn(shop, day).map((w) => ({
    opens: atLocal(day, w.opens, shop.timeZone),
    closes: atLocal(day, w.closes, shop.timeZone),
  }));
/** Two weeks of holidays, and a day more. */
const LOOK_AHEAD_DAYS = 60;
function opensAfter(shop: Shop, day: PlainDate): Date | null {
  for (let i = 1; i <= LOOK_AHEAD_DAYS; i++) {
    const [first] = timesOn(shop, addDays(day, i));
    if (first) return first.opens;
  }
  return null;
}

/** What the door alone says at a moment. */
export function doorFace(shop: Shop, at: Date): LiveFace {
  const { day } = localTime(at, shop.timeZone);
  const times = timesOn(shop, day);
  const isIn = times.find((w) => at >= w.opens && at < w.closes);
  if (isIn) return { says: "ready", until: isIn.closes };
  const next = times.find((w) => at < w.opens);
  if (next) return { says: "opens", at: next.opens, again: times.some((w) => w.closes <= at) };
  return { says: "closed", opens: opensAfter(shop, day) };
}
/** The face, and the one after the next moment at which the door changes it. */
function byTheDoor(shop: Shop, at: Date): LiveShows {
  const now = doorFace(shop, at);
  const turns = now.says === "ready" ? now.until : now.says === "opens" ? now.at : null;
  return { now, turns, next: turns && doorFace(shop, turns) };
}

/** What the lock screen says now. `at`: when it rang, or when somebody there has seen it. */
export function liveShows(
  shop: Shop,
  here: { readonly state: HereState; readonly at: Date | null; readonly opensAt: Date | null },
  now: Date,
): LiveShows {
  const door = byTheDoor(shop, now);
  const since = here.at ?? now;
  const after = (ms: number) => new Date(since.getTime() + ms);
  switch (here.state) {
    case "told":
    case "seen":
      return { now: { says: here.state }, turns: after(HERE.sayNameAfter), next: { says: "say_name" } };
    case "say_name": {
      const turns = after(HERE.overAfter);
      return { now: { says: "say_name" }, turns, next: doorFace(shop, turns) };
    }
    case "opens_soon": {
      const at = here.opensAt ?? now;
      const turns = new Date(at.getTime() + HERE.sayNameAfter);
      return { now: { says: "opens_soon", at }, turns, next: doorFace(shop, turns) };
    }
    case "not_here":
      return door.now.says === "ready" ? { ...door, now: { says: "not_here", until: door.now.until } } : door;
    default:
      return door;
  }
}

/** The shop has named another hour, and the bag is not there yet. */
export const liveLater = (shop: Shop, at: Date): LiveShows => ({
  now: { says: "later", at },
  turns: at,
  next: doorFace(shop, at),
});

/** The day on which a bag appears by itself: the first one on which the shop is still open for half an hour. */
export function firstLiveDay(shop: Shop, readyAt: Date): PlainDate | null {
  const { day, minutes } = localTime(readyAt, shop.timeZone);
  for (let i = 0; i <= LOOK_AHEAD_DAYS; i++) {
    const on = addDays(day, i);
    const last = windowsOn(shop, on).at(-1);
    if (last && (i > 0 || last.closes - minutes >= LIVE.openFor)) return on;
  }
  return null;
}

/** It appears when the door opens, and not before seven. */
export function liveFrom(shop: Shop, day: PlainDate): Date | null {
  const [first] = windowsOn(shop, day);
  return first ? atLocal(day, Math.max(first.opens, LIVE.notBefore), shop.timeZone) : null;
}
