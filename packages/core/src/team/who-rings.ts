import { COUNTER, LEADS, type TeamRole } from "./role";

// Whose phone shows what of a shop (docs/JOBS_AND_MESSAGES.md, part 3). Nobody works at home by accident, and nobody at the counter waits
// because of that.

/** The ten lines of the app. On the website each of them is the second switch of an alert, "On your phone". */
export const TEAM_TOPICS = [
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
] as const;
export type TeamTopic = (typeof TEAM_TOPICS)[number];

const MAY_HEAR: Readonly<Record<TeamTopic, readonly TeamRole[]>> = {
  here: COUNTER,
  sold: COUNTER,
  question: COUNTER,
  forgotten: LEADS,
  next_roast: LEADS,
  new_order: LEADS,
  happened: LEADS,
  week: LEADS,
  money: LEADS,
  payout: LEADS,
};
export const mayHearOnPhone = (topic: TeamTopic, role: TeamRole): boolean => MAY_HEAR[topic].includes(role);
/** Without an answer of their own. A notice for each order is only for whoever wants it. */
export const hearsOnPhoneAtFirst = (topic: TeamTopic, role: TeamRole): boolean =>
  mayHearOnPhone(topic, role) && topic !== "new_order";

/** One phone that shows our notices about this shop. */
export interface TeamPhone {
  readonly id: string;
  readonly role: TeamRole;
  /** It belongs to the shop, so it is always on the shift. */
  readonly isOfShop: boolean;
  readonly wants: boolean;
  readonly usedToday: boolean;
  readonly isOffToday: boolean;
  readonly onVacation: boolean;
}

/** counter: whoever hands bags over. everybody: also the accountant, for an answer of ours to them. */
export type Audience = "counter" | "leads" | "owner" | "everybody";
const IN: Readonly<Record<Audience, readonly TeamRole[]>> = {
  counter: COUNTER,
  leads: LEADS,
  owner: ["owner"],
  everybody: [...COUNTER, "accountant"],
};

export interface ForWhom {
  readonly audience: Audience;
  /**
   * It belongs to the shift: only phones that were used in this shop today, and all of them if none was. `everybody`: the second time, because
   * the only phone that was opened today may lie at the owner's home.
   */
  readonly shift?: "today" | "everybody";
  /** It belongs to the work of the day. If owner and manager are away, or have no phone with us, the others hear it. */
  readonly dayWork?: true;
  /** "Do not hand this one over": also on vacation, and also on a day off. */
  readonly always?: true;
}

/** Who of the team sees it, on a phone and in the list of what happened. */
export const isFor = (audience: Audience, role: TeamRole): boolean => IN[audience].includes(role);
export const audiencesOf = (role: TeamRole): readonly Audience[] =>
  (Object.keys(IN) as Audience[]).filter((audience) => isFor(audience, role));

export function whoRings<P extends TeamPhone>(phones: readonly P[], to: ForWhom): readonly P[] {
  const there = to.always ? phones : phones.filter((p) => !p.onVacation && p.wants);
  const theirs = there.filter((p) => isFor(to.audience, p.role));
  const asked =
    to.dayWork && !theirs.some((p) => !p.isOfShop) ? there.filter((p) => isFor("counter", p.role)) : theirs;
  if (!to.shift || to.always) return asked;
  const onShift = asked.filter((p) => p.isOfShop || !p.isOffToday);
  if (to.shift === "everybody") return onShift;
  const used = onShift.filter((p) => p.isOfShop || p.usedToday);
  return used.some((p) => !p.isOfShop) ? used : onShift;
}

/** From nine in the evening until six they are quiet, by the clock of the phone. */
export const TEAM_NIGHT = { from: 21, until: 6 } as const;
export const isNightAt = (minutes: number): boolean =>
  minutes >= TEAM_NIGHT.from * 60 || minutes < TEAM_NIGHT.until * 60;
