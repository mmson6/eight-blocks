import type { AnswerOf, listRegularOrders, OrderBrief } from "@eightblocks/contracts";
import { ButtonLink, Inline, Muted, P, Stack, State, Text, Title, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { paths, withQuery } from "../paths";
import { RegularLines } from "../regular/regular-lines";
import { CoffeePhoto } from "../shop/picture";
import { BuyAgain } from "./act";
import { coffeesOf, friendOf, pillOf } from "./order-words";

function OrderRow({ order: o, now }: { readonly order: OrderBrief; readonly now?: boolean }) {
  const pill = pillOf(o);
  const name = coffeesOf(o.coffees);
  const placed = w.monthDay(w.dayAt(o.placedAt, o.shop.timeZone), o.today);
  return (
    <li className="order-row">
      <Link href={paths.order(o.number)} aria-label={`${name}, ${o.number}`} className="order-row__photo">
        <CoffeePhoto photo={o.photo} name={o.coffees[0]?.name ?? ""} />
      </Link>
      <div className="order-row__text">
        <Stack gap={2} className="grow">
          <Text strong size={[17, 19]}>
            {name}
          </Text>
          <Muted size={16}>
            {o.giftFor ? `${o.shop.name}, a gift for ${friendOf({ to: o.giftFor })}` : o.shop.name}
          </Muted>
          <Muted size={16}>
            {placed},{" "}
            {o.isTest ? "test order" : o.isNewBag ? w.newBags(w.bagsIn(o.coffees)) : w.usd(o.totalCents)}
          </Muted>
        </Stack>
        <span className="order-row__state">
          <State {...(pill.tone ? { tone: pill.tone } : {})}>{pill.text}</State>
        </span>
        <span className="order-row__act">
          {now || o.again.length === 0 ? (
            <ButtonLink to={paths.order(o.number)} look="second" small label={`View ${o.number}`}>
              View
            </ButtonLink>
          ) : (
            <BuyAgain again={o.again} look="second" small />
          )}
        </span>
      </div>
    </li>
  );
}

/** "Your orders" (Web 3.7), and before the first one (3.8). */
export function OrdersList({
  now,
  earlier,
  regular,
  next,
  older,
  market,
}: {
  readonly now: readonly OrderBrief[];
  readonly earlier: readonly OrderBrief[];
  readonly regular: AnswerOf<typeof listRegularOrders>;
  readonly next: string | null;
  /** This page begins after an older order. */
  readonly older: boolean;
  readonly market: string;
}) {
  if (now.length + earlier.length + regular.regular.length === 0) {
    return (
      <Stack gap={[36, 64]}>
        <Stack gap={14}>
          <ToolTitle>No orders yet</ToolTitle>
          <P size={[17, 18]} style={{ maxWidth: 560 }}>
            Your orders and receipts will be here. If you bought as a guest, sign in with the same email and
            they appear.
          </P>
          <div style={{ paddingTop: 6 }}>
            <ButtonLink to={paths.coffees(market)}>See coffee near you</ButtonLink>
          </div>
        </Stack>
        <img src="/pictures/cup.jpg" alt="A cup of coffee" className="photo wide-photo" decoding="async" />
      </Stack>
    );
  }
  return (
    <Stack gap={[36, 64]}>
      <Stack gap={8}>
        <ToolTitle>Your orders</ToolTitle>
        {earlier.length > 0 ? (
          <Muted size={16}>
            <Inline to={paths.notes}>What you have tried</Inline>, with your notes
          </Muted>
        ) : null}
      </Stack>
      {now.length > 0 ? (
        <Stack gap={18} as="section">
          <Title>Now</Title>
          <ul className="order-rows">
            {now.map((o) => (
              <OrderRow key={o.number} order={o} now />
            ))}
          </ul>
        </Stack>
      ) : null}
      {older ? null : <RegularLines {...regular} />}
      {earlier.length > 0 ? (
        <Stack gap={18} as="section">
          <Title>{older ? "Older orders" : "Earlier"}</Title>
          <ul className="order-rows">
            {earlier.map((o) => (
              <OrderRow key={o.number} order={o} />
            ))}
          </ul>
        </Stack>
      ) : null}
      {next || older ? (
        <div className="row row--wrap" style={{ gap: 12 }}>
          {older ? (
            <ButtonLink to={paths.orders} look="second">
              Newest orders
            </ButtonLink>
          ) : null}
          {next ? (
            <ButtonLink to={withQuery(paths.orders, { before: next })} look="second">
              Show older orders
            </ButtonLink>
          ) : null}
        </div>
      ) : null}
    </Stack>
  );
}
