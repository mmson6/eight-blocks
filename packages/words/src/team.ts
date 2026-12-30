// Who works in a shop, what reaches them, and what its tablets do (Web 9.4, roasters 8.5 to 8.10). The server decides, these only explain.

export const ROLE_NAMES = {
  owner: "Owner",
  manager: "Manager",
  staff: "Staff",
  accountant: "Accountant",
} as const;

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
      ? "If nobody taps the tablet for a minute"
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
export interface ShownDevice {
  readonly model: string;
  readonly isCharging: boolean | null;
  readonly battery: number | null;
  readonly seenAt: string | null;
}
/** Nobody has heard from it for so long that a ring would not reach it. */
export const isSilent = (d: Pick<ShownDevice, "seenAt">, now: string): boolean =>
  d.seenAt === null || Date.parse(now) - Date.parse(d.seenAt) > 5 * MINUTE;
