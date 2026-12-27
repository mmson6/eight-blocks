import type { ShopBusinessOrder } from "@eightblocks/contracts";
import { ButtonLink, Line, Lines, Stack, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";

/** What somebody asks for, in one line. */
export const asksFor = (o: ShopBusinessOrder, today: string): string =>
  o.kind === "event" && o.event
    ? `${w.poundsAll(o.lines)} for an event, ${w.eventSays(o.event, today)}`
    : o.kind === "sample"
      ? `A free sample of ${o.lines[0]?.name ?? "your coffee"}`
      : `A first order: ${w.poundsList(o.lines)}`;

/** Whoever waits for a yes or a no: a new business, an event, a sample. */
export function Asks({
  shop,
  asks,
  today,
}: {
  readonly shop: string;
  readonly asks: readonly ShopBusinessOrder[];
  readonly today: string;
}) {
  if (asks.length === 0) return null;
  return (
    <Stack gap={[8, 12]} as="section">
      <Title>They wait for your answer</Title>
      <Lines label="They wait for your answer" className="rows--lined">
        {asks.map((o) => {
          // A business that is new here is answered as a whole, and its order goes along.
          const isNew = o.company.status === "asked" && o.kind !== "event" && o.kind !== "sample";
          const to = paths.shop(
            shop,
            isNew ? `wholesale/accounts/${o.company.accountId}` : `wholesale/orders/${o.number}`,
          );
          return (
            <Line key={o.number} to={to} title={o.company.name} sub={asksFor(o, today)}>
              <ButtonLink small to={to} label={`Answer ${o.company.name}`}>
                Answer
              </ButtonLink>
            </Line>
          );
        })}
      </Lines>
    </Stack>
  );
}
