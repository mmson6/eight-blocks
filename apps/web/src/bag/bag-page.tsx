"use client";

import { type Bag, type BagLine, type BagShop, lookAtBag } from "@eightblocks/contracts";
import {
  ButtonLink,
  Lined,
  Muted,
  Panel,
  Progress,
  Segments,
  Split,
  Stack,
  Stepper,
  Text,
  TextLink,
  Title,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { askApi, wentWrong } from "../browser/api";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";
import { BagChanged } from "./bag-changed";
import { type BagInBrowser, changeLine, readBag, withShop } from "./cookie";
import { Totals } from "./totals";
import { useBag } from "./use-bag";

/** Asks the server for the prices and dates of what lies in this browser, again after every change. */
export function useCheckedBag(
  first: { readonly raw: string; readonly bag: Bag | null },
  email?: string | null,
  usePoints = false,
  /** It is not the bag of this browser, only this one coffee (Web 12.6). */
  isApart = false,
) {
  const inBrowser = useBag(first.raw);
  const apart = useState(() => readBag(first.raw));
  const [wish, change] = isApart ? apart : inBrowser;
  const [checked, setChecked] = useState<{ readonly for: BagInBrowser; readonly bag: Bag | null }>(() => ({
    for: readBag(first.raw),
    bag: first.bag,
  }));
  const [problem, setProblem] = useState("");
  const key = JSON.stringify([wish, email ?? "", usePoints]);
  const asked = useRef(JSON.stringify([readBag(first.raw), "", false]));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for the bag, the email and the points
  useEffect(() => {
    if (asked.current === key) return;
    asked.current = key;
    if (wish.lines.length === 0) {
      setChecked({ for: wish, bag: null });
      return;
    }
    askApi(lookAtBag, {
      body: { lines: [...wish.lines], shops: [...wish.shops], ...(email ? { email } : {}), usePoints },
    }).then(
      (bag) => {
        if (asked.current !== key) return;
        setProblem("");
        setChecked({ for: wish, bag });
      },
      (error) => {
        // The next change, or the next look at the page, asks again.
        asked.current = "";
        setProblem(wentWrong(error));
      },
    );
  }, [key]);
  return { wish, change, ...checked, problem };
}

export function BagPage({
  first,
  market,
  empty,
}: {
  readonly first: { readonly raw: string; readonly bag: Bag | null };
  readonly market: string;
  readonly empty: ReactNode;
}) {
  const { wish, change, bag, for: of, problem } = useCheckedBag(first);
  if (wish.lines.length === 0 || !bag) return <>{empty}</>;
  if (bag.lines.some((l) => l.changed.length > 0 || l.problem !== null)) {
    return <BagChanged bag={bag} change={change} market={market} />;
  }

  const atOf = (line: BagLine) => bag.lines.indexOf(line);
  const n = bag.shops.length;
  return (
    <Stack gap={[18, 28]}>
      <ToolTitle>Your bag</ToolTitle>
      <Split
        width={380}
        gap={[20, 40]}
        side={
          <Panel>
            <Stack gap={16}>
              <Title>Total</Title>
              <Totals
                orders={bag.shops.flatMap((s) => s.orders.map((o) => ({ ...o, shop: s.shop })))}
                total={bag.beforeTaxCents}
                label="Total before tax"
                taxLater
              />
              <ButtonLink to={paths.checkout} full>
                Check out
              </ButtonLink>
              <Muted size={14} align="center" as="p">
                {n > 1 ? `One payment for ${n === 2 ? "both" : `all ${n}`} roasters. ` : ""}No account needed.
              </Muted>
            </Stack>
          </Panel>
        }
      >
        <Stack gap={16}>
          {problem ? (
            <Text as="p" tone="error" role="alert">
              {problem}
            </Text>
          ) : null}
          {bag.shops.map((s) => (
            <ShopInBag
              key={s.shop.id}
              shop={s}
              today={bag.today}
              lines={bag.lines.filter((l) => l.shopId === s.shop.id)}
              market={market}
              onQuantity={(line, quantity) => change((b) => changeLine(b, atOf(line), { quantity }))}
              onGet={(get) => change((b) => withShop(b, { roasteryId: s.shop.id, get, trips: s.trips }))}
              quantityOf={(line) => wish.lines[atOf(line)]?.quantity ?? line.quantity}
              stale={of !== wish && JSON.stringify(of) !== JSON.stringify(wish)}
            />
          ))}
        </Stack>
      </Split>
    </Stack>
  );
}

function ShopInBag({
  shop: s,
  today,
  lines,
  market,
  onQuantity,
  quantityOf,
  onGet,
  stale,
}: {
  readonly shop: BagShop;
  readonly today: string;
  readonly lines: readonly BagLine[];
  readonly market: string;
  readonly onQuantity: (line: BagLine, quantity: number) => void;
  readonly quantityOf: (line: BagLine) => number;
  readonly onGet: (get: "pickup" | "shipping") => void;
  /** The server is asked again right now. */
  readonly stale: boolean;
}) {
  const discount = s.orders.reduce((n, o) => n + o.discountCents, 0);
  const box = s.orders.find((o) => o.untilFreeShippingCents !== null);
  const free = box?.untilFreeShippingCents ?? null;
  const coffee = s.orders.reduce((n, o) => n + o.coffeeCents, 0);
  return (
    <Lined as="section">
      <Stack gap={16} className={stale ? "is-stale" : ""}>
        <div className="row row--between row--top" style={{ gap: 12 }}>
          <Stack>
            <h2 className="title title--small">{s.shop.name}</h2>
            {discount > 0 ? (
              <Text strong tone="accent" size={14}>
                First order here, {w.usd(discount)} off
              </Text>
            ) : null}
          </Stack>
          <TextLink to={paths.roaster(market, s.shop.slug)} size={14} label={`Add more from ${s.shop.name}`}>
            Add more
          </TextLink>
        </div>
        <ul className="stack" style={{ gap: 16 }}>
          {lines.map((l) => (
            <li key={`${l.variantId}${l.grind}${l.from}`} className="bag-line">
              <CoffeePhoto photo={l.photo} name={l.name} className="bag-line__photo" />
              <Stack gap={2} className="grow">
                <Text strong>{l.name}</Text>
                <Muted size={14}>
                  {l.size}, {w.grind(l.grind)}
                  {s.twoDates && l.day
                    ? `. ${l.from === "shelf" ? "Ready now" : `Roasts ${w.day(l.day, today)}`}`
                    : ""}
                </Muted>
                <div style={{ paddingTop: 6 }}>
                  <Stepper label={l.name} value={quantityOf(l)} min={0} onChange={(q) => onQuantity(l, q)} />
                </div>
              </Stack>
              <strong className="num">{w.usd(l.priceCents * l.quantity)}</strong>
            </li>
          ))}
        </ul>
        {s.offers.length > 1 ? (
          <Segments
            label={`How to get the coffee from ${s.shop.name}`}
            value={s.get}
            onChange={onGet}
            options={[
              { value: "pickup", label: "Pickup" },
              { value: "shipping", label: "Ship" },
            ]}
          />
        ) : null}
        {s.orders.map((o) => (
          <WhenAndWhere key={o.part} shop={s} order={o} today={today} />
        ))}
        {s.twoDates ? (
          <div>
            <TextLink to={`/bag/trips?shop=${s.shop.id}`}>
              {s.trips === "one" ? "Rather come twice?" : "Rather come once?"}
            </TextLink>
          </div>
        ) : null}
        {s.orders.map((o) =>
          o.orderBy && o.roastOn ? <OrderBy key={o.part} order={o} shop={s} today={today} /> : null,
        )}
        {s.get === "shipping" && free !== null ? (
          free > 0 ? (
            <Stack gap={6}>
              <Muted size={14}>
                {w.usd(free)} more and {w.shortShop(s.shop.name)} ships it free.
              </Muted>
              <Progress share={coffee / (coffee + free)} label="On the way to free shipping" />
            </Stack>
          ) : (
            <Muted size={14}>{w.shortShop(s.shop.name)} ships it free.</Muted>
          )
        ) : null}
        {s.offers.length === 1 ? (
          <Muted size={14}>
            {s.offers[0] === "pickup" ? "Pickup only here." : "They ship, there is no pickup."}
          </Muted>
        ) : null}
      </Stack>
    </Lined>
  );
}

type Order = BagShop["orders"][number];

export function WhenAndWhere({ shop: s, order: o, today }: { shop: BagShop; order: Order; today: string }) {
  const zone = s.shop.timeZone;
  if (o.get === "shipping") {
    return (
      <Stack gap={2}>
        <Text strong size={15}>
          {o.arrives ? `Arrives ${w.daysInFull(o.arrives.from, o.arrives.until)}` : "They ship it"}
        </Text>
        <Muted size={14}>
          {[
            o.roastOn && o.leavesOn === o.roastOn
              ? `Roasts and ships ${w.day(o.roastOn, today)}`
              : o.leavesOn
                ? `${o.roastOn ? `Roasts ${w.day(o.roastOn, today)}, ships` : "Ships"} ${w.day(o.leavesOn, today)}`
                : null,
            "USPS",
            o.shippingCents === 0 ? "free" : w.usd(o.shippingCents),
          ]
            .filter(Boolean)
            .join(", ")}
        </Muted>
      </Stack>
    );
  }
  const isReady = o.roastOn === null && o.pickupFrom !== null;
  const until = isReady && o.pickupFrom ? openUntil(s.shop, o.pickupFrom, today) : null;
  return (
    <Stack gap={2}>
      <Text strong size={15}>
        {until !== null
          ? `Pick up today until ${w.clock(until)}`
          : o.pickupFrom
            ? `Pick up from ${isReady ? w.deadline(o.pickupFrom, zone, today) : w.dayAndTime(o.pickupFrom, zone, today)}`
            : "Pick up at the shop"}
      </Text>
      <Muted size={14}>
        {[s.shop.street, s.shop.neighborhood, w.doorLines(s.shop, today).join(". ")]
          .filter(Boolean)
          .join(", ")}
      </Muted>
    </Stack>
  );
}

/** Until when somebody can come today. null: on another day or after a break, and the page says from when. */
const openUntil = (shop: BagShop["shop"], from: string, today: string): number | null => {
  const door = w.openNext(shop.hours, from, shop.timeZone, shop.closedDays);
  if (!door || door.day !== today) return null;
  const isAfterBreak =
    w.time(from, shop.timeZone) === w.clock(door.opens) &&
    shop.hours.some((h) => h.weekday === door.weekday && h.opens < door.opens);
  return isAfterBreak ? null : door.closes;
};

function OrderBy({ order, shop, today }: { order: Order; shop: BagShop; today: string }) {
  if (!order.orderBy) return null;
  const zone = shop.shop.timeZone;
  const soon = w.dayAt(order.orderBy, zone) === today;
  return soon ? (
    <Text strong tone="accent" size={14}>
      Order by {w.deadline(order.orderBy, zone, today)} to make this roast.
    </Text>
  ) : (
    <Muted size={14}>Order by {w.dayAndTime(order.orderBy, zone, today)} to make this roast.</Muted>
  );
}
