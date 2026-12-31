import type { AnswerOf, listRegularOrders, RegularOrderLine } from "@eightblocks/contracts";
import { ButtonLink, Line, Lines, Section } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

type Regulars = AnswerOf<typeof listRegularOrders>;

const comes = (r: RegularOrderLine, today: string): string => {
  const shop = w.shortShop(r.coffee.shop.name);
  const back = w.isBack(r, shop);
  if (back) return `Paused. ${back[0]}.`;
  if (r.paused) {
    if (r.paused.because === "card") return "Paused. No card worked, pick another one.";
    if (r.paused.because === "coffee_gone") return "Paused. The roaster does not have it anymore.";
    if (r.paused.because === "way_gone") return `Paused. ${w.wayIsOver(shop, r.get).title}.`;
    return r.paused.until ? `Paused until ${w.day(r.paused.until, today)}.` : "Paused until you turn it on.";
  }
  // The one whose money is set aside still comes.
  if (r.next?.state !== "set_aside") {
    if (r.notNow === "gone") return w.coffeeIsOver(shop);
    if (r.notNow === "way_gone") return `${w.wayIsOver(shop, r.get).title}. Nothing is charged.`;
    if (r.notNow === "sold_out") return `Sold out right now. ${w.soldOutSays(shop)}`;
  }
  if (r.notNow === "shop_away" && !r.next)
    return `${w.awaySays(shop, { ...r, today })}. When they are back, it goes on by itself.`;
  if (!r.next) return "We look for the next roast.";
  const on = `Next one roasts ${w.day(r.next.on, today)}.`;
  switch (r.next.state) {
    case "card_failed":
      return `${on} Your card did not work${r.next.changeUntil ? `, use another one until ${w.until(r.next.changeUntil, r.next.timeZone, today)}` : ""}.`;
    case "set_aside":
      return `${on} We charge it when orders close${r.next.changeUntil ? `, ${w.until(r.next.changeUntil, r.next.timeZone, today)}` : ""}.`;
    default:
      return `${on} We write to you the day before we charge.`;
  }
};

/** What comes again and again (Web 12.5, 3.7). With only one of them its rhythm is the title. */
export function RegularLines({ regular, today }: Regulars) {
  const [only] = regular;
  if (!only) return null;
  const isOne = regular.length === 1;
  return (
    <Section title={isOne ? w.sentence(w.everyWeeks(only.everyWeeks)) : "Regular orders"}>
      <Lines>
        {regular.map((r) => {
          const what = `${r.coffee.name}, ${w.count(r.quantity, "bag")}, ${w.shortShop(r.coffee.shop.name)}`;
          return (
            <Line
              key={r.id}
              to={paths.regular(r.id)}
              title={isOne ? what : `${w.sentence(w.everyWeeks(r.everyWeeks))}: ${what}`}
              sub={comes(r, today)}
            >
              <ButtonLink look="second" small to={paths.regular(r.id)} label={`Change ${r.coffee.name}`}>
                Change
              </ButtonLink>
            </Line>
          );
        })}
      </Lines>
    </Section>
  );
}
