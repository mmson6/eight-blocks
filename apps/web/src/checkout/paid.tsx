import type { Checkout } from "@eightblocks/contracts";
import {
  ButtonLink,
  Muted,
  P,
  PageTitle,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { Totals } from "../bag/totals";
import { GiftIsPaid } from "../gifts/gift-is-paid";
import { paths, withQuery } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import { BagIsPaid } from "./bag-is-paid";
import { CorrectEmail } from "./correct-email";

/** Thanks, and what happens next with each order (Web 2.7). */
export function Paid({ checkout: c }: { readonly checkout: Checkout }) {
  const roasts = c.orders.some((o) => o.roastOn !== null);
  const orders = [...c.orders].sort((a, b) => (dayOf(a) < dayOf(b) ? -1 : 1));
  return (
    <Stack gap={[44, 88]}>
      {/* The first one of a regular order was never in the bag, and neither was a gift. */}
      {c.regular ? null : c.gift ? <GiftIsPaid /> : <BagIsPaid />}
      <Stack gap={[12, 18]}>
        <PageTitle style={{ maxWidth: 1000 }}>
          {c.firstName ? `Thanks, ${c.firstName}.` : "Thank you."}{" "}
          {c.gift?.waits
            ? `We wrote to ${w.firstName(c.gift.to)}.`
            : roasts
              ? "It is in the next roast."
              : "It is waiting for you."}
        </PageTitle>
        {c.email ? <CorrectEmail id={c.id} email={c.email} mayCorrect={c.mayCorrectEmail} /> : null}
      </Stack>
      <div className="next-days">
        {orders.map((o) => (
          <NextDay key={o.number} order={o} today={c.today} gift={c.gift} />
        ))}
      </div>
      <Split
        width={400}
        gap={[16, 40]}
        side={
          <Panel>
            <Stack gap={12}>
              <SmallTitle as="h2">Paid</SmallTitle>
              <Totals orders={c.orders} total={c.totalCents} label="Paid" />
            </Stack>
          </Panel>
        }
      >
        {c.gift ? (
          <Panel>
            <Stack gap={14}>
              <Title>What happens next</Title>
              <P size={17} style={{ maxWidth: 520 }}>
                {c.gift.waits
                  ? `${w.firstName(c.gift.to)} says where it goes and how to grind it. ${w.withoutAnswer(w.firstName(c.gift.to))}`
                  : `Your card goes in the box, and no price. We write to you when ${w.firstName(c.gift.to)} has it, and to nobody else.`}
              </P>
              <div style={{ paddingTop: 4 }}>
                <ButtonLink to={paths.order(c.orders[0]?.number ?? "")} full="phone">
                  See the order
                </ButtonLink>
              </div>
            </Stack>
          </Panel>
        ) : c.regular ? (
          <Panel>
            <Stack gap={14}>
              <Title>{w.sentence(w.everyWeeks(c.regular.everyWeeks))} from now on</Title>
              <P size={17} style={{ maxWidth: 520 }}>
                We write to you the day before each charge. Until orders for the roast close you can skip it,
                change it or stop.
              </P>
              <div style={{ paddingTop: 4 }}>
                <ButtonLink to={paths.regular(c.regular.id)} full="phone">
                  See my regular order
                </ButtonLink>
              </div>
            </Stack>
          </Panel>
        ) : c.hasAccount ? (
          <Panel>
            <Stack gap={14}>
              <Title>What happens next</Title>
              <P size={17} style={{ maxWidth: 520 }}>
                We write to you when it is roasted and when it is ready. You can change or cancel an order
                until its order-by time.
              </P>
              {c.friend ? (
                <P size={17} style={{ maxWidth: 520 }}>
                  {c.friend.from || "Your friend"} and you get {w.points(c.friend.points)} each, when you have
                  your coffee.
                </P>
              ) : null}
              <div style={{ paddingTop: 4 }}>
                <ButtonLink to={paths.orders} full="phone">
                  See my orders
                </ButtonLink>
              </div>
            </Stack>
          </Panel>
        ) : (
          <Panel>
            <Stack gap={14}>
              <Title>
                {c.friend ? `${c.friend.points} points wait for you` : "Keep your orders in one place"}
              </Title>
              <P size={17} style={{ maxWidth: 520 }}>
                {c.friend
                  ? `${c.friend.from || "Your friend"} and you get the same, when you have your coffee. Yours need an account: we email you a code, no password.`
                  : "Save this order to an account and buy again with one tap. We email you a code, no password."}
              </P>
              <div style={{ paddingTop: 4 }}>
                <ButtonLink
                  to={withQuery("/signin", { next: paths.orders, email: c.email ?? undefined })}
                  full="phone"
                >
                  Save my order
                </ButtonLink>
              </div>
            </Stack>
          </Panel>
        )}
      </Split>
    </Stack>
  );
}

type Order = Checkout["orders"][number];
const dayOf = (o: Order): string => o.roastOn ?? "0";

function NextDay({
  order: o,
  today,
  gift,
}: {
  readonly order: Order;
  readonly today: string;
  readonly gift: Checkout["gift"];
}) {
  const zone = o.shop.timeZone;
  const day = o.roastOn ?? o.roastedOn ?? today;
  const hint = w.when(day, today);
  const near = hint === "today" || hint === "tomorrow";
  const title = o.roastOn
    ? `Roasts ${w.nearDay(o.roastOn, today)}${near ? `, ${hint}` : ""}`
    : `Roasted ${w.nearDay(day, today)}`;
  const next = gift?.waits
    ? `Once ${w.firstName(gift.to)} has said where it goes`
    : o.get === "shipping"
      ? o.arrives
        ? `Arrives ${w.days(o.arrives.from, o.arrives.until)}`
        : "We write when it leaves"
      : o.roastOn && o.pickupFrom
        ? `Pick up from ${w.dayAndTime(o.pickupFrom, zone, today)}`
        : "We write when it is set aside for you";
  return (
    <Link href={paths.order(o.number)} className="next-day">
      <span className="stack" style={{ gap: 14 }}>
        <span className="next-day__number" aria-hidden="true">
          {w.dayNumber(day)}
        </span>
        <span className="stack" style={{ gap: 2 }}>
          <Text strong size={[17, 20]}>
            {title}
          </Text>
          <Muted size={16}>{o.shop.name}</Muted>
          <Muted size={16}>{next}</Muted>
        </span>
      </span>
      <CoffeePhoto photo={o.photo} name={o.coffees[0]?.name ?? ""} className="next-day__photo" first />
    </Link>
  );
}
