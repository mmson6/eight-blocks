"use client";

import type { BagLine, BagShop } from "@eightblocks/contracts";
import { Button, Choices, Muted, P, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { CoffeePhoto } from "../shop/picture";
import { withShop } from "./cookie";
import { useBag } from "./use-bag";

export function Trips({
  once,
  twice,
  lines,
  today,
  first,
}: {
  readonly once: BagShop;
  readonly twice: BagShop;
  readonly lines: readonly BagLine[];
  readonly today: string;
  readonly first: "one" | "two";
}) {
  const router = useRouter();
  const [, change] = useBag("");
  const [trips, setTrips] = useState<"one" | "two">(first);
  const zone = once.shop.timeZone;
  const ready = lines.filter((l) => l.from === "shelf");
  const later = lines.filter((l) => l.from === "roast");
  const namesOf = (some: readonly BagLine[]) => w.eachCoffee(some).map((l) => l.name);
  const fromOf = (o: BagShop["orders"][number]) =>
    o.pickupFrom ? w.dayAndTime(o.pickupFrom, zone, today) : "";
  const [together] = once.orders;
  const postage = (s: BagShop) => s.orders.reduce((n, o) => n + o.shippingCents, 0);
  const shipped = once.get === "shipping";
  const [firstOf, lastOf] = [twice.orders[0], twice.orders.at(-1)];
  const firstDay = later.map((l) => l.day ?? "").sort()[0];

  return (
    <Stack gap={[24, 36]}>
      <Stack gap={[12, 16]}>
        <Text tone="muted" size={[16, 17]}>
          {once.shop.name}
        </Text>
        <ToolTitle>{shipped ? "One box or two?" : "One trip or two?"}</ToolTitle>
        <P size={[17, 18]}>
          {ready.length > 0
            ? `${w.list(namesOf(ready))} ${namesOf(ready).length === 1 ? "is" : "are"} ready now. ${w.list(namesOf(later))} ${namesOf(later).length === 1 ? "roasts" : "roast"} ${firstDay ? w.day(firstDay, today) : "later"}.`
            : "These roast on different days."}
        </P>
      </Stack>
      <ul className="stack" style={{ gap: 14 }}>
        {lines.map((l) => (
          <li key={`${l.variantId}${l.grind}${l.from}`} className="row" style={{ gap: 14 }}>
            <CoffeePhoto photo={l.photo} name={l.name} className="mini-photo" />
            <Stack className="grow">
              <Text strong>{l.name}</Text>
              <Muted size={14}>
                {l.size}, {w.grind(l.grind)}.{" "}
                {l.from === "shelf" ? "Ready now" : l.day ? `Roasts ${w.day(l.day, today)}` : ""}
              </Muted>
            </Stack>
            <Text strong size={15}>
              {w.usd(l.priceCents * l.quantity)}
            </Text>
          </li>
        ))}
      </ul>
      <Choices
        name="trips"
        legend={shipped ? "One box or two?" : "One trip or two?"}
        hideLegend
        value={trips}
        onChange={setTrips}
        options={[
          {
            value: "one",
            title: shipped ? "One box" : "One trip",
            detail: shipped
              ? together?.arrives
                ? `Everything arrives ${w.days(together.arrives.from, together.arrives.until)}, for ${w.usd(postage(once))}.`
                : "Everything in one box."
              : `Pick up everything from ${together ? fromOf(together) : ""}. What is ready is kept for you.`,
          },
          {
            value: "two",
            title: shipped ? "Two boxes" : "Two trips",
            detail: shipped
              ? `The first one arrives ${firstOf?.arrives ? w.days(firstOf.arrives.from, firstOf.arrives.until) : "sooner"}. Two boxes cost ${w.usd(postage(twice))}.`
              : `${ready.length > 0 ? w.list(namesOf(ready)) : "The first"} from ${firstOf ? fromOf(firstOf) : ""}, the rest from ${lastOf ? fromOf(lastOf) : ""}.`,
          },
        ]}
      />
      <Muted as="p">
        {shipped ? "" : "Pickup is free both ways. If they ship it, each box costs its own postage. "}A
        first-order discount counts once.
      </Muted>
      <div>
        <Button
          full="phone"
          onClick={() => {
            change((b) => withShop(b, { roasteryId: once.shop.id, get: once.get, trips }));
            router.push("/bag");
          }}
        >
          Continue
        </Button>
      </div>
    </Stack>
  );
}
