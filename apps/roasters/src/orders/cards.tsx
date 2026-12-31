import type { BoxToShip, BusinessBags, Waiting, WhyItStays, WorkLine } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { PersonCard } from "../kit/person-card";
import { paths } from "../paths";
import { whatOf } from "../today/stage";
import { badgeOf, type Person } from "./people";

export const colorsIn = (lines: readonly Pick<WorkLine, "items">[]): readonly string[] => [
  ...new Set(lines.flatMap((l) => w.thatGo(l.items).map((i) => i.look.color))),
];
/** What somebody takes into their hands for this order, and what they leave. */
export const bagsSay = (l: Pick<WorkLine, "items">): readonly string[] => {
  const stays = w.staysHere(l.items);
  return [w.bagsLine(w.thatGo(l.items)), ...(stays ? [`${stays}. ${w.whyItStays(l.items)}`] : [])];
};

/** All bags of somebody at once, if there are several orders (3.18). */
export const placeOf = (p: Person): Href => {
  const [first, ...more] = p.lines;
  return first && more.length === 0 ? paths.order(first.number) : paths.both(p.lines.map((l) => l.number));
};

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
      lines={
        isSeveral ? [`${w.count(bags, "bag")} from ${w.count(p.lines.length, "order")}`] : bagsSay(first)
      }
      colors={colorsIn(p.lines)}
      badge={badge ?? (isSeveral ? { says: `${p.lines.length} orders`, shade: "gray" } : null)}
      to={to ?? placeOf(p)}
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

type Hint = NonNullable<BoxToShip["hint"]>;
const BOX_SAYS: Readonly<Record<Exclude<Hint, WhyItStays>, readonly [badge: string, line: string]>> = {
  late: ["It is late", "It should have left. Print it first"],
  after_all: ["By mail after all", "It is on the shelf. Put it in a box"],
  new_address: ["New address", "It came back. Print a new label"],
  not_scanned: ["Not scanned", "Its label is two days old. Did it leave?"],
};
function saysOf(
  b: BoxToShip,
): { readonly badge: string; readonly line: string; readonly isBad: boolean } | null {
  if (!b.hint) return null;
  if (w.mustStay(b.hint)) {
    const { title, text } = w.keepBoxBack({ why: b.hint, name: w.firstName(b.name), stays: b.stays });
    return b.hint === "part"
      ? { badge: "Not all of it", line: title, isBad: true }
      : { badge: "Do not send it", line: text, isBad: true };
  }
  const [badge, line] = BOX_SAYS[b.hint];
  return { badge, line, isBad: false };
}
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
  const hint = saysOf(b);
  return (
    <PersonCard
      name={b.name}
      size={23}
      lines={[
        hint ? hint.line : `${b.town}. ${b.coffees}`,
        ...(!hint && b.stays.length > 0
          ? [
              `Without the ${w.list(b.stays.map(w.shortCoffee))}, which ${b.stays.length === 1 ? "was" : "were"} stopped`,
            ]
          : []),
        ...(hint
          ? []
          : [
              b.isTest
                ? `${w.pounds(b.grams)}. Its label costs nothing`
                : `${w.pounds(b.grams)}, USPS Ground, ${w.usd(b.cents)}`,
            ]),
      ]}
      colors={colors}
      badge={
        hint
          ? { says: hint.badge, shade: hint.isBad ? "red" : "amber" }
          : b.isGift
            ? { says: "Gift", icon: "gift" }
            : b.printedAt
              ? { says: "Printed", shade: "green" }
              : b.isTest
                ? { says: "Test", shade: "gray" }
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
        // No line ends between a number and its unit.
        b.lines
          .map((l) => `${l.bags > 1 ? `${l.bags} × ` : ""}${w.shortCoffee(l.name)}, 5\u00a0lb`)
          .join(", "),
        !b.isOut && b.stopped.length > 0
          ? w.keepHere(b.stopped)
          : b.getsThere === "delivery"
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
