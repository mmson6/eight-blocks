import type { Order } from "@eightblocks/contracts";
import { bagOf, placeOf } from "@eightblocks/core/live";
import { CoffeeLine, Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useOrder } from "../orders/use-order";
import { coffeesOf, zoneOf } from "../orders/words";
import { paths } from "../paths";
import { itemOf, linesFor } from "./kinds";

/** "What went wrong?" (App 5.23) */
export function ProblemListScreen() {
  const { number = "", item } = useLocalSearchParams<{ number: string; item?: string }>();
  const page = useOrder(number);
  return (
    <Page title="What went wrong?" home={paths.order(number)}>
      <Loaded of={page}>{(o) => <Lines order={o} wanted={item} />}</Loaded>
    </Page>
  );
}

/** "Cedar & Sons, delivered Mon" */
function stands(o: Order): string {
  const shop = w.shortShop(o.shop.name);
  const day = (m: string) => w.day(w.dayAt(m, zoneOf(o)), o.today);
  if (o.gotItAt) return `${shop}, ${o.get === "pickup" ? "picked up" : "delivered"} ${day(o.gotItAt)}`;
  if (bagOf(o.state) === "with_the_mail" && o.shippedAt) return `${shop}, shipped ${day(o.shippedAt)}`;
  if (placeOf(o.state).is === "ready" && o.readyAt)
    return `${shop}, ready since ${w.dayAndTime(o.readyAt, zoneOf(o), o.today)}`;
  if (o.roastedOn) return `${shop}, roasted ${w.day(o.roastedOn, o.today)}`;
  return `${shop}${o.roastOn ? `, roasts ${w.day(o.roastOn, o.today)}` : ""}`;
}

export const CoffeeOf = ({
  order: o,
  item: i,
}: {
  readonly order: Order;
  readonly item: Order["items"][number];
}) => <CoffeeLine look={i.look} title={coffeesOf([i])} sub={stands(o)} />;

function Lines({ order: o, wanted }: { readonly order: Order; readonly wanted: string | undefined }) {
  const item = itemOf(o, wanted);
  const { coffee, rest } = linesFor(o, item?.id ?? null);
  return (
    <>
      {item ? <CoffeeOf order={o} item={item} /> : null}
      {item ? (
        <Rows title="The coffee">
          {coffee.map((l) => (
            <Row key={l.name} title={l.name} to={l.to} />
          ))}
        </Rows>
      ) : (
        <Rows title="Which coffee is it about?" inset={80}>
          {o.items.map((i) => (
            <Row
              key={i.id}
              strong
              picture={<Thumb look={i.look} />}
              title={i.quantity > 1 ? `${i.quantity} ${w.shortCoffee(i.name)}` : w.shortCoffee(i.name)}
              sub={`${i.size}, ${w.grind(i.grind)}`}
              to={paths.problem(o.number, i.id)}
            />
          ))}
        </Rows>
      )}
      <Rows title="Everything else">
        {rest.map((l) => (
          <Row key={l.name} title={l.name} to={l.to} />
        ))}
      </Rows>
      <Rows>
        <Row
          title="Something is in it, or someone felt ill"
          tone="danger"
          to={paths.problemOf(o.number, "safety", item ? { item: item.id } : {})}
        />
      </Rows>
      <T k="note" tone="soft">
        {`We sort this out, not the roaster. Tell us within ${w.count(o.promises.reportDays, "day")} of getting your coffee. If it could make someone ill, there is no deadline.`}
      </T>
    </>
  );
}
