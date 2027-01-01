import { isRoasted, placeOf } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { PersonBadge } from "../kit/person-card";
import { isHanded, type LineHere } from "../taps/after";

/** All bags of one person that stand under the same letter. */
export interface Person {
  readonly key: string;
  readonly name: string;
  readonly called: string;
  readonly lines: readonly LineHere[];
}
/** One person may order under two names, and then the bags stand under two letters. Two people may have one name, and each has a bag. */
const keyOf = (l: Pick<LineHere, "person" | "called">): string =>
  `${l.person} ${l.called.trim().toLowerCase()}`;
export const isSamePerson = (
  a: Pick<LineHere, "person" | "called">,
  b: Pick<LineHere, "person" | "called">,
): boolean => keyOf(a) === keyOf(b);

/** So many people: somebody with two orders is one of them. */
export const heads = (lines: readonly Pick<LineHere, "person" | "called">[]): number =>
  new Set(lines.map(keyOf)).size;

/** Whoever has two orders comes once, so they stand on one card. */
export function byPerson(lines: readonly LineHere[]): readonly Person[] {
  const all = new Map<string, LineHere[]>();
  for (const line of lines) all.set(keyOf(line), [...(all.get(keyOf(line)) ?? []), line]);
  return [...all].map(([key, some]) => ({
    key,
    name: some[0]?.name ?? "",
    called: some[0]?.called ?? "",
    lines: some,
  }));
}
/** Its seven days are over, and nobody came for it. */
export const nobodyCame = (l: Pick<LineHere, "state">): boolean =>
  ["still_there", "given_away"].includes(placeOf(l.state).is);
const isReady = (l: Pick<LineHere, "state">): boolean => placeOf(l.state).is === "ready";
/** Whoever looks for a name finds all bags on the shelf at once, so that nobody forgets the second one. Any other order stands by itself. */
export const foundPeople = (lines: readonly LineHere[]): readonly Person[] =>
  byPerson(lines).flatMap((p) => {
    const there = p.lines.filter(isReady);
    const rest = p.lines.filter((l) => !isReady(l)).map((l) => ({ ...p, key: l.number, lines: [l] }));
    return there.length > 0 ? [{ ...p, lines: there }, ...rest] : rest;
  });
/**
 * The numbers of all bags that this person can take along now, beginning with the one that they have asked for. A friend takes only the bag for which
 * they were sent.
 */
export function withTheirOthers(lines: readonly LineHere[], number: string): readonly string[] {
  const mine = lines.find((l) => l.number === number);
  if (!mine || mine.friend) return [number];
  const others = lines.filter(
    (l) =>
      l.number !== number &&
      isSamePerson(l, mine) &&
      !l.friend &&
      !isHanded(l) &&
      (isReady(l) || l.here?.what === "ready"),
  );
  return [number, ...others.map((l) => l.number)];
}
/** First names that more than one of them has. */
export function sharedNames(people: readonly Pick<Person, "called">[]): ReadonlySet<string> {
  const names = people.map((p) => w.firstName(p.called).toLowerCase());
  return new Set(names.filter((name, i) => names.indexOf(name) !== i));
}
/** The order of the shelf: A to Z by the name on the sticker. */
export const inOrder = (a: { readonly name: string }, b: { readonly name: string }): number =>
  a.name.localeCompare(b.name);

const SOON = 2 * 86_400_000;
const isNear = (on: string, today: string) => {
  const left = Date.parse(on) - Date.parse(today);
  return left >= 0 && left <= SOON;
};

/** One word about it, and only the one that matters most. */
export function badgeOf(line: LineHere, today: string): PersonBadge | null {
  const { is } = placeOf(line.state);
  if (is === "stays_in_shop") return { says: "Stopped", shade: "red" };
  if (line.stopped) return { says: "Not all of it", shade: "red" };
  if (line.isTest) return { says: "Test", shade: "gray" };
  if (is === "came_back" && !isRoasted(line.state)) return { says: "Came back", shade: "amber" };
  if (line.state.is === "asks" || line.isAsked) return { says: "We asked them", shade: "amber" };
  if (nobodyCame(line))
    return { says: line.holdUntil ? `Since ${w.monthDay(line.holdUntil)}` : "Nobody came", shade: "amber" };
  if (line.wasBoxed) return { says: "In a box", icon: "gift", shade: "amber" };
  if (line.isGift)
    return { says: is === "waits_for_address" ? "Waits for an address" : "Gift", icon: "gift" };
  if (line.isNewBag) return { says: "A new bag", shade: "amber" };
  if (is === "ready" && line.holdUntil && isNear(line.holdUntil, today))
    return {
      says: line.holdUntil === today ? "Last day" : `Last day ${w.weekdayName(line.holdUntil).slice(0, 3)}`,
      shade: "amber",
    };
  if (line.friend) return { says: "A friend comes", shade: "gray" };
  if (line.regular) return { says: w.sentence(w.everyWeeks(line.regular)), shade: "gray" };
  return null;
}
