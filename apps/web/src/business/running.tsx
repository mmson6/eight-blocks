import type { BusinessOrderNow, BusinessOrderOfShop } from "@eightblocks/contracts";
import { businessOrderIsOver } from "@eightblocks/core/live";
import { Line, Lines, Stack, State, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

const tone = (now: BusinessOrderNow): "look" | "on" | "good" | null =>
  businessOrderIsOver(now) ? null : now.is === "asked" ? "look" : now.is === "went_out" ? "good" : "on";

/** What is ordered and has not been forgotten yet: asked, waiting for its roast, or just delivered. */
export function Running({
  company,
  orders,
  today,
}: {
  readonly company: string;
  readonly orders: readonly BusinessOrderOfShop[];
  readonly today: string;
}) {
  if (orders.length === 0) return null;
  return (
    <Stack gap={[8, 12]} as="section">
      <Title>On its way</Title>
      <Lines label="On its way" className="rows--lined">
        {orders.map((o) => {
          const color = tone(o.state);
          return (
            <Line
              key={o.number}
              to={paths.business(company, `orders/${o.number}`)}
              title={o.kind === "sample" ? `${w.SAMPLE_SAYS}: ${o.lines[0]?.name}` : w.poundsList(o.lines)}
              sub={[
                o.shop.name,
                o.kind === "order" ? null : w.ORDER_KINDS[o.kind],
                o.number,
                o.roastOn && o.state.is !== "went_out" ? `roasts ${w.day(o.roastOn, today)}` : null,
              ]
                .filter(Boolean)
                .join(", ")}
            >
              <State {...(color ? { tone: color } : {})}>
                {w.say(w.BUSINESS_ORDER, o.state, { ...o, today })}
              </State>
            </Line>
          );
        })}
      </Lines>
    </Stack>
  );
}
