import type { BoxToShip, BusinessBags, Waiting, WorkLine } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { type PersonBadge, PersonCard } from "../kit/person-card";
import { paths } from "../paths";
import type { LineHere } from "../taps/after";
import { whatOf } from "../today/stage";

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
export const colorsIn = (lines: readonly Pick<WorkLine, "items">[]): readonly string[] => [
  ...new Set(lines.flatMap((l) => l.items.map((i) => i.look.color))),
];

export function PersonOf({
  person: p,
  today,
  on,
  to,
  size,
}: {
  readonly person: Person;
  readonly today: string;
  readonly on: boolean;
  readonly to?: Href;
  readonly size?: number;
}) {
  const [first] = p.lines;
  if (!first) return null;
  const isSeveral = p.lines.length > 1;
  const bags = p.lines.reduce((n, l) => n + l.bags, 0);
  const badge = p.lines.map((l) => badgeOf(l, today)).find((x) => x !== null) ?? null;
  return (
    <PersonCard
      name={p.name}
      lines={[
        isSeveral
          ? `${w.count(bags, "bag")} from ${w.count(p.lines.length, "order")}`
          : w.bagsLine(first.items),
      ]}
      colors={colorsIn(p.lines)}
      badge={badge ?? (isSeveral ? { says: `${p.lines.length} orders`, shade: "gray" } : null)}
      to={to ?? (isSeveral ? paths.both(p.lines.map((l) => l.number)) : paths.order(first.number))}
      on={on}
      {...(size ? { size } : {})}
    />
  );
}

/** Somebody at the counter, or at a door that should be open. */
export function HereCard({
  who: h,
  timeZone,
  on,
  to,
}: {
  readonly who: Waiting;
  readonly timeZone: string;
  readonly on: boolean;
  readonly to: Href;
}) {
  return (
    <PersonCard
      name={h.name}
      lines={[whatOf(h)]}
      colors={h.orders.flatMap((o) => o.coffees.map((c) => c.look.color))}
      badge={
        h.kind === "not_found"
          ? { says: "Not found", shade: "red", icon: "warning" }
          : h.kind === "door"
            ? { says: "At the door", shade: "amber", icon: "pin" }
            : { says: `Since ${w.time(h.since, timeZone)}`, icon: "pin" }
      }
      to={to}
      on={on}
    />
  );
}

const BOX_SAYS: Readonly<Record<NonNullable<BoxToShip["hint"]>, readonly [badge: string, line: string]>> = {
  late: ["It is late", "It should have left. Print it first"],
  after_all: ["By mail after all", "It is on the shelf. Put it in a box"],
  new_address: ["New address", "It came back. Print a new label"],
  not_scanned: ["Not scanned", "Its label is two days old. Did it leave?"],
};
export function BoxCard({
  box: b,
  colors,
  on,
  end,
  onPress,
}: {
  readonly box: BoxToShip;
  readonly colors: readonly string[];
  readonly on: boolean;
  readonly end?: ReactNode;
  readonly onPress?: () => void;
}) {
  const hint = b.hint && BOX_SAYS[b.hint];
  return (
    <PersonCard
      name={b.name}
      size={23}
      lines={[
        hint ? hint[1] : `${b.town}. ${b.coffees}`,
        ...(hint ? [] : [`${w.pounds(b.grams)}, USPS Ground, ${w.usd(b.cents)}`]),
      ]}
      colors={colors}
      badge={
        hint
          ? { says: hint[0], shade: "amber" }
          : b.isGift
            ? { says: "Gift", icon: "gift" }
            : b.printedAt
              ? { says: "Printed", shade: "green" }
              : null
      }
      {...(onPress ? { onPress } : { to: paths.box(b.number) })}
      {...(end === undefined ? {} : { end })}
      on={on}
    />
  );
}

export function CafeCard({
  bags: b,
  on,
  end,
}: {
  readonly bags: BusinessBags;
  readonly on: boolean;
  readonly end?: ReactNode;
}) {
  return (
    <PersonCard
      name={b.company}
      size={23}
      lines={[
        b.lines.map((l) => `${l.bags > 1 ? `${l.bags} × ` : ""}${w.shortCoffee(l.name)}, 5 lb`).join(", "),
        b.getsThere === "delivery"
          ? "You deliver it"
          : b.getsThere === "pickup"
            ? "They pick it up"
            : "It goes by mail",
      ]}
      colors={[]}
      to={paths.business(b.number)}
      {...(end === undefined ? {} : { end })}
      on={on}
    />
  );
}
