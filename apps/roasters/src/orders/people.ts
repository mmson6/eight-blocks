import * as w from "@eightblocks/words";
import type { PersonBadge } from "../kit/person-card";
import type { LineHere } from "../taps/after";

/** All bags of one person that stand under the same letter. */
export interface Person {
  readonly key: string;
  readonly name: string;
  readonly called: string;
  readonly lines: readonly LineHere[];
}
/** Whoever has two orders comes once, so they stand on one card. */
export function byPerson(lines: readonly LineHere[]): readonly Person[] {
  const all = new Map<string, LineHere[]>();
  for (const line of lines) {
    const key = line.called.trim().toLowerCase();
    all.set(key, [...(all.get(key) ?? []), line]);
  }
  return [...all].map(([key, some]) => ({
    key,
    name: some[0]?.name ?? "",
    called: some[0]?.called ?? "",
    lines: some,
  }));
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
  if (line.stopped) return { says: "Stopped", shade: "red" };
  if (line.isTest) return { says: "Test", shade: "gray" };
  if (line.cameBack) return { says: "Came back", shade: "amber" };
  if (line.asks) return { says: "We asked them", shade: "amber" };
  if (line.status === "expired")
    return { says: line.holdUntil ? `Since ${w.monthDay(line.holdUntil)}` : "Nobody came", shade: "amber" };
  if (line.wasBoxed) return { says: "In a box", icon: "gift", shade: "amber" };
  if (line.gift) return { says: line.gift === "waits" ? "Waits for an address" : "Gift", icon: "gift" };
  if (line.isNewBag) return { says: "A new bag", shade: "amber" };
  if (line.status === "ready" && line.holdUntil && isNear(line.holdUntil, today))
    return {
      says: line.holdUntil === today ? "Last day" : `Last day ${w.weekdayName(line.holdUntil).slice(0, 3)}`,
      shade: "amber",
    };
  if (line.friend) return { says: "A friend comes", shade: "gray" };
  if (line.regular) return { says: w.sentence(w.everyWeeks(line.regular)), shade: "gray" };
  return null;
}
