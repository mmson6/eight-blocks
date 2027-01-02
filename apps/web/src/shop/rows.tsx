import type { RoasterLine, RoastLine } from "@eightblocks/contracts";
import { Icon } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import type { CSSProperties } from "react";
import { paths } from "../paths";
import { CoffeePhoto } from "./picture";
import { isSoon, whereText } from "./when-text";

/** "Next roasts": the big day, who roasts, what, and the last time to order. */
export function RoastRows({
  roasts,
  market,
  today,
}: {
  readonly roasts: readonly RoastLine[];
  readonly market: string;
  readonly today: string;
}) {
  return (
    <ul>
      {roasts.map((r) => (
        <li key={r.shop.id}>
          <RoastRow
            to={paths.roaster(market, r.shop.slug)}
            on={r.on}
            orderBy={r.orderBy}
            timeZone={r.timeZone}
            today={today}
            title={r.shop.name}
            coffees={r.coffees}
            photos={r.photos}
          />
        </li>
      ))}
    </ul>
  );
}

export function RoastRow({
  to,
  on,
  orderBy,
  timeZone,
  today,
  title,
  coffees,
  photos,
  small,
}: {
  readonly to: string;
  readonly on: string;
  readonly orderBy: string;
  readonly timeZone: string;
  readonly today: string;
  readonly title: string;
  readonly coffees: readonly string[];
  readonly photos: readonly { readonly url: string; readonly alt: string }[];
  readonly small?: boolean;
}) {
  const soon = isSoon(orderBy, timeZone, today);
  const hint = w.when(on, today);
  const near = hint === "today" || hint === "tomorrow";
  const day = near ? w.sentence(hint) : w.weekdayName(on);
  const by = `Order by ${w.deadline(orderBy, timeZone, today)}`;
  return (
    <Link
      href={to}
      className={soon ? "roast roast--soon" : "roast"}
      style={small ? ({ "--day": "96px" } as CSSProperties) : undefined}
    >
      <span className="roast__day" aria-hidden="true">
        {w.dayNumber(on)}
      </span>
      <span className="roast__when" aria-hidden="true">
        {day}
        <br />
        <span className="t--muted">{near ? w.weekdayName(on) : w.monthName(on)}</span>
      </span>
      <span className="roast__text">
        <span className="roast__on">{near ? `${day}, ${w.weekdayName(on)}` : w.longDay(on)}</span>
        <strong>{title}</strong>
        <span>{w.list(coffees, "and")}</span>
        <span className="roast__by">{by}</span>
      </span>
      <span className="roast__by on-computer">{by}</span>
      <span className="roast__photos">
        {photos.map((p) => (
          <CoffeePhoto key={p.url} photo={p} name="" className="roast__photo" />
        ))}
      </span>
    </Link>
  );
}

const statusOf = (r: RoasterLine, today: string): string => {
  if (r.away) return r.away.until ? `Back on ${w.day(r.away.until, today)}` : "Takes a break";
  if (r.open) {
    return r.nextRoast
      ? `Next roast ${w.day(r.nextRoast, today)}`
      : `${w.count(r.ready, "coffee")} ready now`;
  }
  const prices = r.prices
    ? r.prices.from === r.prices.until
      ? `${w.price(r.prices.from)} a bag`
      : `${w.price(r.prices.from)} to ${w.price(r.prices.until)} a bag`
    : r.sellsOnline === false
      ? "Cafe only, no online store"
      : "Not on Eight Blocks yet";
  return r.checkedOn ? `${prices}, checked ${w.monthDay(r.checkedOn, today)}` : prices;
};

/** A roastery in a list, whether it is here or not. */
export function RoasterRows({
  roasters,
  market,
  today,
}: {
  readonly roasters: readonly RoasterLine[];
  readonly market: string;
  readonly today: string;
}) {
  return (
    <ul className="roasters">
      {roasters.map((r) => {
        const status = statusOf(r, today);
        const where = whereText(r.area, r.miles);
        const here = r.open || r.away !== null;
        return (
          <li key={r.slug}>
            <Link href={paths.roaster(market, r.slug)} className="roaster">
              <span className="roaster__narrow stack grow">
                <span className="roaster__name">{r.name}</span>
                <span className="roaster__sub">{where}</span>
                <span className={r.open ? "roaster__sub roaster__sub--open" : "roaster__sub"}>{status}</span>
              </span>
              <span className="roaster__narrow">
                <Icon name="next" size={20} stroke={1.6} />
              </span>
              <span className="roaster__wide">
                <span>{r.name}</span>
                <span>{where}</span>
                <span>{status}</span>
                <span className={r.open ? "roaster__go" : undefined}>
                  {r.open ? "Order here" : here ? "See page" : "See details"}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
