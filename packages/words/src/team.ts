import { TABLET_ALONE_MINUTES } from "@eightblocks/core/live";
// Who works in a shop, what reaches them, and what its tablets do (Web 9.4, roasters 8.5 to 8.10). The server decides, these only explain.

import { dayAndTime, minutesLong, newWord, sentence } from "./base";

const ROLE_NAMES = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
  accountant: "Accountant",
} as const;
export const roleName = (role: string): string =>
  ROLE_NAMES[role as keyof typeof ROLE_NAMES] ?? sentence(newWord(role));

/** What comes to a phone of the team. */
export const TEAM_TOPICS = {
  here: { name: "Somebody is at the counter", sub: "" },
  sold: { name: "A ready bag was sold", sub: "It has to be set aside" },
  question: { name: "A question with a deadline", sub: "" },
  forgotten: { name: "A button was forgotten", sub: "Like “All roasted” or “On the shelf”" },
  next_roast: { name: "Tomorrow’s roast", sub: "" },
  new_order: { name: "Every new order", sub: "" },
  happened: { name: "Something happened to a bag, a box or a batch", sub: "" },
  week: { name: "Your week, on Mondays", sub: "" },
  money: { name: "Low bank, low green, taxes due", sub: "" },
  payout: { name: "A payout is on its way", sub: "" },
} as const;
/** The first line depends on the shop: with a tablet at the counter a phone rings only when nobody taps there. */
export const topicSub = (topic: keyof typeof TEAM_TOPICS, hasTablet: boolean): string =>
  topic === "here"
    ? hasTablet
      ? `If nobody taps the tablet for ${minutesLong(TABLET_ALONE_MINUTES)}`
      : "At once, while you are open"
    : TEAM_TOPICS[topic].sub;

export const DEVICE_PLACES = {
  counter: "At the counter",
  roaster: "Beside the roaster",
  packing: "At the packing table",
  all: "One for everything",
} as const;
export const WHEN_HERE = {
  until_tap: "Ring until somebody taps",
  once: "Ring once",
  show: "Only show it",
  nothing: "Nothing",
} as const;

const MINUTE = 60_000;
const LOW = 20;
export interface ShownDevice {
  readonly kind: "tablet" | "phone";
  readonly model: string;
  readonly isCharging: boolean | null;
  readonly battery: number | null;
  readonly seenAt: string | null;
}
/** Nobody has heard from it for so long that a ring would not reach it. A phone sleeps in a pocket, and a notice wakes it up. */
export const isSilent = (d: Pick<ShownDevice, "kind" | "seenAt">, now: string): boolean =>
  d.kind === "tablet" && (d.seenAt === null || Date.parse(now) - Date.parse(d.seenAt) > 5 * MINUTE);

/** "iPad, charging. Heard from it a minute ago" */
export function howDeviceIs(d: ShownDevice, now: string, timeZone: string, today: string): string {
  const isTablet = d.kind === "tablet";
  const power = !isTablet
    ? null
    : d.isCharging
      ? "charging"
      : d.battery === null
        ? null
        : `${d.battery}% battery${d.battery <= LOW ? ", please charge it" : ""}`;
  const isJustNow = d.seenAt !== null && Date.parse(now) - Date.parse(d.seenAt) < 2 * MINUTE;
  const seen =
    d.seenAt === null
      ? isTablet
        ? "Not heard from it yet"
        : "Nobody has opened it yet"
      : isJustNow
        ? isTablet
          ? "Heard from it a minute ago"
          : "In use"
        : `${isTablet ? "Silent since" : "Last opened"} ${dayAndTime(d.seenAt, timeZone, today)}`;
  return `${[d.model, power].filter(Boolean).join(", ")}. ${seen}`;
}
