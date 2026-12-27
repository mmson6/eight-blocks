import type { CoffeeCard } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import Link from "next/link";
import type { CSSProperties } from "react";
import { paths } from "../paths";
import { CoffeePhoto } from "./picture";
import { AddButton } from "./quick-add";
import { whenText } from "./when-text";

/** One coffee in a list: photo, name and price, who roasts it, how it tastes, when. */
export function Card({
  coffee: c,
  market,
  today,
  onMenu,
  first,
}: {
  readonly coffee: CoffeeCard;
  readonly market: string;
  readonly today: string;
  /** On the roaster's own page its name is not repeated. */
  readonly onMenu?: boolean;
  readonly first?: boolean;
}) {
  return (
    <li className="card">
      <CoffeePhoto photo={c.photo} name={c.name} className="card__photo" first={first ?? false} />
      <Link className="card__text" href={paths.coffee(market, c.shop.slug, c.slug)}>
        <span className="card__name">
          <strong>{c.name}</strong>
          <span>{w.price(c.priceCents)}</span>
        </span>
        {onMenu ? null : <span>{c.shop.name}</span>}
        <span>{w.sentence(c.notes.join(", "))}</span>
        {c.ready ? (
          <span className="card__when--ready">
            Ready<span className="card__long">, roasted {w.day(c.ready, today)}</span>
            <span className="card__short" aria-hidden="true">
              {" "}
              now
            </span>
          </span>
        ) : (
          <span>{whenText(c, today)}</span>
        )}
      </Link>
      <AddButton coffee={c} />
    </li>
  );
}

/** `slide`: on a phone the cards stand in a row that moves sideways. `cols`: how many side by side on a computer. */
export function Cards({
  coffees,
  market,
  today,
  cols,
  slide,
  onMenu,
  tall,
  first,
}: {
  readonly coffees: readonly CoffeeCard[];
  readonly market: string;
  readonly today: string;
  readonly cols?: number;
  readonly slide?: boolean;
  readonly onMenu?: boolean;
  readonly tall?: number;
  /** These are the first pictures of the page. */
  readonly first?: boolean;
}) {
  const n = cols ?? Math.max(3, Math.min(4, coffees.length));
  const style = {
    "--n": n,
    "--card-photo": `${tall ?? (n === 3 ? 520 : n === 2 ? 560 : 392)}px`,
  } as CSSProperties;
  return (
    <ul className={slide ? "cards cards--slide" : "cards"} style={style}>
      {coffees.map((c, i) => (
        <Card
          key={`${c.id}${c.ready ?? ""}`}
          coffee={c}
          market={market}
          today={today}
          onMenu={onMenu ?? false}
          first={Boolean(first) && i < 2}
        />
      ))}
    </ul>
  );
}

/** One coffee as a line, for a search result. */
export function CoffeeLine({
  coffee: c,
  market,
  today,
  onMenu,
}: {
  readonly coffee: CoffeeCard;
  readonly market: string;
  readonly today: string;
  readonly onMenu?: boolean;
}) {
  return (
    <li className="coffee-row">
      <CoffeePhoto photo={c.photo} name={c.name} className="coffee-row__photo" />
      <Link href={paths.coffee(market, c.shop.slug, c.slug)}>
        <span className="t t--strong" style={{ "--z": "17px" } as CSSProperties}>
          {c.name}
        </span>
        <span className="t t--muted" style={{ "--z": "15px" } as CSSProperties}>
          {onMenu ? w.sentence(c.notes.join(", ")) : c.shop.name}
        </span>
        <span>
          {w.price(c.priceCents)} <span className="t--muted">{whenText(c, today)}</span>
        </span>
      </Link>
      <AddButton coffee={c} look="lined" />
    </li>
  );
}
