"use client";

import { type OurFeesPage, type TriedOrder, tryOrder } from "@eightblocks/contracts";
import { Field, Money, Panel, Select, SmallTitle, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRef, useState } from "react";
import { askApi, wentWrong } from "../../browser/api";
import { Wrong } from "../../browser/use-call";
import { centsOf } from "../../numbers/typed";

type Who = "first" | "repeat" | "own";
const WHO: readonly { readonly value: Who; readonly label: string }[] = [
  { value: "first", label: "New, brought by us" },
  { value: "repeat", label: "Repeat, brought by us" },
  { value: "own", label: "Their own" },
];

/** One order, with the same rules that count when somebody pays (Web 10.13). */
export function TryAnOrder({
  shops,
  today,
  first,
}: {
  readonly shops: OurFeesPage["shops"];
  readonly today: string;
  readonly first: TriedOrder;
}) {
  const [f, setF] = useState({
    shop: shops[0]?.slug ?? "",
    who: "first" as Who,
    price: "22.00",
    on: today,
  });
  const [t, setT] = useState(first);
  const [wrong, setWrong] = useState("");
  // Somebody types on while an answer is on its way. Only the answer to the last question counts.
  const asked = useRef(0);
  const set = (some: Partial<typeof f>) => {
    const next = { ...f, ...some };
    setF(next);
    const cents = centsOf(next.price);
    if (cents === null || cents < 100 || cents > 100_000 || !next.on) {
      return setWrong("A price from $1 to $1,000, and a day.");
    }
    setWrong("");
    const mine = ++asked.current;
    askApi(tryOrder, { query: { shop: next.shop, who: next.who, cents, on: next.on } }).then(
      (answer) => mine === asked.current && setT(answer),
      (error: unknown) => mine === asked.current && setWrong(wentWrong(error)),
    );
  };
  return (
    <Panel>
      <Stack gap={14}>
        <SmallTitle as="h2">Try an order</SmallTitle>
        <Select
          label="Roastery"
          value={f.shop}
          onChange={(e) => set({ shop: e.target.value })}
          options={shops.map((s) => ({ value: s.slug, label: s.name }))}
        />
        <Select
          label="Customer"
          value={f.who}
          onChange={(e) => set({ who: e.target.value as Who })}
          options={WHO}
        />
        <Field
          label="Coffee, in dollars"
          inputMode="decimal"
          value={f.price}
          onChange={(e) => set({ price: e.target.value })}
        />
        <Field label="On" type="date" value={f.on} onChange={(e) => set({ on: e.target.value })} />
        <Wrong>{wrong}</Wrong>
        <div aria-live="polite">
          <Money
            rows={[
              { label: "Plan", value: t.plan.name },
              { label: `Commission, ${w.percent(t.rateBps)}`, value: w.usd(t.commissionCents) },
              { label: "Card fee", value: w.usd(t.cardFeeCents) },
              { label: "Roastery receives", value: w.usd(t.shopGetsCents), kind: "sum" },
              { label: "Discount we pay", value: w.usd(t.discountCents) },
              { label: "We keep", value: w.usd(t.oursCents), kind: "sum" },
            ]}
          />
        </div>
      </Stack>
    </Panel>
  );
}
