"use client";

import type { CoffeePage } from "@eightblocks/contracts";
import { Button, Inline, Muted, Stack, Stepper, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { paths } from "../paths";
import { SendRegularly } from "../regular/send-regularly";
import { Grinds, Sizes, type Usual, usePick } from "./pick";
import { whereText } from "./when-text";

/** The right half of a coffee's page: when, which size, how ground, how many (Web 1.13, 1.22, 1.23). */
export function BuyBox({
  coffee,
  usual,
  signedIn,
}: {
  readonly coffee: CoffeePage;
  readonly usual: Usual;
  readonly signedIn: boolean;
}) {
  const router = useRouter();
  const pick = usePick(coffee, { usual });
  const { shop, roast, ready, market } = coffee;
  const { today } = market;
  const zone = shop.timeZone;
  const fromShelf = pick.from === "shelf" && ready !== null;
  const short = w.shortShop(shop.name);

  const when = fromShelf
    ? {
        day: pick.size?.ready ?? ready.roastedOn,
        title: `Roasted ${w.longDay(pick.size?.ready ?? ready.roastedOn)}`,
        first: !shop.pickup
          ? null
          : ready.pickupUntil
            ? `Pick up today until ${w.time(ready.pickupUntil, zone)}`
            : ready.pickupFrom
              ? `Pick up from ${w.deadline(ready.pickupFrom, zone, today)}`
              : null,
        lines: [
          ready.ships
            ? `${shop.pickup ? "Or shipped" : "Shipped"} ${w.when(ready.ships.leavesOn, today)}, arrives ${w.days(ready.ships.arrives.from, ready.ships.arrives.until)}`
            : null,
          ready.best ? `Best from ${w.monthDay(ready.best.from)} to ${w.monthDay(ready.best.until)}` : null,
        ],
      }
    : roast
      ? {
          day: roast.on,
          title: `Roasts ${w.longDayAndHint(roast.on, today)}`,
          first: roast.insteadOf
            ? `${w.monthDay(roast.insteadOf)} is full. This is the next one`
            : `Order by ${w.deadline(roast.orderBy, zone, today)}`,
          lines: [
            roast.insteadOf ? `Order by ${w.deadline(roast.orderBy, zone, today)}` : null,
            shop.pickup ? `Pick up from ${w.dayAndTime(roast.pickupFrom, zone, today)}` : null,
            roast.best ? `Best from ${w.monthDay(roast.best.from)} to ${w.monthDay(roast.best.until)}` : null,
          ],
        }
      : null;

  const small = [
    coffee.firstOrderCents ? `${w.usd(coffee.firstOrderCents)} off your first order at ${short}.` : null,
    shop.pickup && coffee.shippingCents !== null
      ? `Pickup is free, shipping is ${w.usd(coffee.shippingCents)}.`
      : shop.pickup
        ? "Pickup only."
        : coffee.shippingCents !== null
          ? `Shipping is ${w.usd(coffee.shippingCents)}.`
          : null,
  ].filter(Boolean);

  return (
    <div className="product__buy">
      <Stack gap={10}>
        <ToolTitle>{coffee.name}</ToolTitle>
        <Text size={[16, 17]}>
          <Inline to={paths.roaster(market.slug, shop.slug)}>{shop.name}</Inline>{" "}
          <span className="t--muted">{whereText(shop.neighborhood, shop.miles)}</span>
        </Text>
        <Text size={[18, 20]}>{w.sentence(coffee.notes.join(", "))}</Text>
      </Stack>
      {when ? (
        <div className="when">
          <span className="when__day" aria-hidden="true">
            {w.dayNumber(when.day)}
          </span>
          <Stack gap={2}>
            <Text strong size={[16, 17]}>
              {when.title}
            </Text>
            {when.first ? (
              <Text strong tone="accent" size={[15, 16]}>
                {when.first}
              </Text>
            ) : null}
            {when.lines.map((l) =>
              l ? (
                <Muted key={l} size={[15, 16]}>
                  {l}
                </Muted>
              ) : null,
            )}
          </Stack>
        </div>
      ) : null}
      <Sizes sizes={coffee.sizes} pick={pick} />
      <Grinds pick={pick} />
      <Stack gap={12}>
        <div className="row" style={{ gap: 12 }}>
          <Stepper label={coffee.name} value={pick.quantity} onChange={pick.setQuantity} />
          <Button
            className="grow"
            onClick={() => {
              pick.putInBag();
              router.push(paths.bag);
            }}
          >
            Add to bag, {w.usd(pick.total)}
          </Button>
        </div>
        {coffee.regularly && pick.size?.fromRoast ? (
          <SendRegularly
            variantId={pick.size.variantId}
            grind={pick.grind}
            quantity={pick.quantity}
            signedIn={signedIn}
          />
        ) : null}
        {fromShelf && roast && pick.size?.fromRoast ? (
          <Muted as="p">
            Would you rather have it from the next roast?{" "}
            <button type="button" className="inline" onClick={() => pick.setRather("roast")}>
              {w.day(roast.on, today)}
            </button>
            , ready {w.day(w.dayAt(roast.pickupFrom, zone), today)}.
          </Muted>
        ) : !fromShelf && pick.size?.ready ? (
          <Muted as="p">
            There are bags roasted {w.day(pick.size.ready, today)} on the shelf.{" "}
            <button type="button" className="inline" onClick={() => pick.setRather("shelf")}>
              Take one of those
            </button>
          </Muted>
        ) : null}
        {coffee.shippingCents !== null && pick.size?.fromRoast ? (
          <Muted as="p">
            For somebody else?{" "}
            <Inline to={paths.gift({ variant: pick.size.variantId, quantity: String(pick.quantity) })}>
              Send it as a gift
            </Inline>
            , with your note and without a price.
          </Muted>
        ) : null}
        {small.length > 0 ? <Muted as="p">{small.join(" ")}</Muted> : null}
      </Stack>
    </div>
  );
}
