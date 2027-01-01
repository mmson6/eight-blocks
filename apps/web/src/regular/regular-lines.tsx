import type { AnswerOf, listRegularOrders, RegularNow, RegularOrderLine } from "@eightblocks/contracts";
import { ButtonLink, Line, Lines, Section } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

type Regulars = AnswerOf<typeof listRegularOrders>;

/** What stands in a line of the list. null: nothing speaks against the next one, and that one counts. */
const LINE: w.Says<RegularNow, [RegularOrderLine, shop: string, today: string], string | null> = {
  stopped: () => null,
  paused: (now, _, _shop, today) =>
    now.until ? `Paused until ${w.day(now.until, today)}.` : "Paused until you turn it on.",
  waits_for_card: () => "Paused. No card worked, pick another one.",
  can_go_on: (now, r, shop) => `Paused. ${w.isBack(now.again, shop, r.get)[0]}.`,
  coffee_is_over: (now, _, shop) =>
    now.waits ? "Paused. The roaster does not have it anymore." : now.yours ? null : w.coffeeIsOver(shop),
  way_is_over: (now, r, shop) => {
    const { title } = w.wayIsOver(now.what, shop, r.get);
    return now.waits ? `Paused. ${title}.` : now.yours ? null : `${title}. Nothing is charged.`;
  },
  sold_out: (now, _, shop) => (now.yours ? null : `Sold out right now. ${w.soldOutSays(shop)}`),
  shop_is_away: (now, r, shop, today) =>
    r.next ? null : `${w.awaySays(now, shop, today)}. When they are back, it goes on by itself.`,
  shop_leaves: () => null,
  goes_on: () => null,
};
function comesNext(r: RegularOrderLine, today: string): string {
  if (!r.next) return "We look for the next roast.";
  const on = `Next one roasts ${w.day(r.next.on, today)}.`;
  const { state } = r.next;
  switch (state.is) {
    case "card_failed":
      return `${on} Your card did not work, use another one until ${w.until(state.until, r.timeZone, today)}.`;
    case "set_aside":
      return `${on} We charge it when orders close, ${w.until(state.until, r.timeZone, today)}.`;
    default:
      return `${on} We write to you the day before we charge.`;
  }
}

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
              sub={w.say(LINE, r.state, r, w.shortShop(r.coffee.shop.name), today) ?? comesNext(r, today)}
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
