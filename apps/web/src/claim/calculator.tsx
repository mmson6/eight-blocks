"use client";

import { type Fees, lookAtFees } from "@eightblocks/contracts";
import { Figure, Money, Muted, Panel, Slider, Split, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { Wrong } from "../browser/use-call";

interface Mine {
  /** Dollars */
  readonly price: number;
  readonly orders: number;
  /** Percent */
  readonly own: number;
}
export const FIRST: Mine = { price: 22, orders: 80, own: 50 };
const WAIT_MS = 60;

/**
 * "What would you keep?" (Web 6.2). The sums come from our server, from the same rules that an order goes by, so the
 * page can never promise something else.
 */
export function Calculator({ market, fees: first }: { readonly market: string; readonly fees: Fees }) {
  const [mine, setMine] = useState(FIRST);
  const [fees, setFees] = useState(first);
  const [wrong, setWrong] = useState(false);
  const newest = useRef(0);
  const { price, orders, own } = mine;

  useEffect(() => {
    if (price === FIRST.price && orders === FIRST.orders && own === FIRST.own && newest.current === 0) return;
    const turn = ++newest.current;
    const timer = setTimeout(async () => {
      const answer = await askApi(lookAtFees, { query: { market, price: price * 100, orders, own } }).catch(
        () => null,
      );
      // Only the answer to the last movement counts.
      if (newest.current !== turn) return;
      setWrong(!answer);
      if (answer) setFees(answer);
    }, WAIT_MS);
    return () => clearTimeout(timer);
  }, [market, price, orders, own]);

  const { bag, month } = fees;
  const set = (key: keyof Mine) => (value: number) => setMine({ ...mine, [key]: value });
  const kinds = [
    ["Your own customer", month.own, bag.ownCents],
    ["Someone we brought, again", month.repeat, bag.repeatCents],
    ["Someone we brought, first order", month.first, bag.firstCents],
  ] as const;
  return (
    <Split
      width={460}
      gap={[24, 64]}
      side={
        <div aria-live="polite" className="stack" style={{ gap: 14 }}>
          <Wrong>
            {wrong
              ? "We cannot reach our server, so these numbers do not fit your sliders. Move one and we try again."
              : ""}
          </Wrong>
          <Panel>
            <ul className="rows">
              {kinds.map(([name, count, cents]) => (
                <li key={name}>
                  <Stack className="grow">
                    <Text strong size={15}>
                      {name}
                    </Text>
                    <Muted size={14}>{w.count(count, "order")}</Muted>
                  </Stack>
                  <Figure size={26}>{w.usd(cents)}</Figure>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel>
            <Money
              rows={[
                { label: "Coffee sold in a month", value: w.dollars(month.salesCents / 100) },
                { label: "Our commission", value: w.dollars(month.commissionCents / 100) },
                { label: "That is, of your sales", value: `${(month.commissionBps / 100).toFixed(1)}%` },
                { label: "To your bank", value: w.dollars(month.toBankCents / 100), kind: "total" },
              ]}
            />
          </Panel>
        </div>
      }
    >
      <Stack gap={18}>
        <Slider
          label="Price of a bag"
          shown={`$${price}`}
          value={price}
          min={12}
          max={40}
          onChange={set("price")}
        />
        <Slider
          label="Orders a month"
          shown={String(orders)}
          value={orders}
          min={10}
          max={400}
          step={10}
          onChange={set("orders")}
        />
        <Slider
          label="Already your customers"
          shown={`${own}%`}
          value={own}
          min={0}
          max={100}
          step={5}
          onChange={set("own")}
        />
        <Muted size={14}>
          Of the rest, we assume {fees.firstOfTen} in 10 are someone’s first order with you.
        </Muted>
      </Stack>
    </Split>
  );
}
