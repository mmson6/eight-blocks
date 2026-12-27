"use client";

import type { BagsPage } from "@eightblocks/contracts";
import { ChartBox, Chips, HBars, KEEP, Legend, OUT, SegBar, Segments, Stack, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { paths } from "../paths";

type Coffee = BagsPage["coffees"][number];
type Way = Coffee["ways"][number];

const PLACES = [
  { value: "counter", label: "Counter" },
  { value: "website", label: "Your website" },
  { value: "here_again", label: "Eight Blocks" },
] as const;
const WHERE = {
  counter: "at your counter",
  website: "on your website",
  here_again: "when somebody we brought buys again",
} as const;

/** What each bag leaves, at one place (Web 15.5). */
export function BagsLeave({ shop, coffees }: { readonly shop: string; readonly coffees: readonly Coffee[] }) {
  const [place, setPlace] = useState<(typeof PLACES)[number]["value"]>("counter");
  const rows = coffees
    .flatMap((c) => {
      const way = c.ways.find((x) => x.way === place);
      return way ? [{ c, way }] : [];
    })
    .sort((a, b) => b.way.left - a.way.left);
  const sizes = new Set(coffees.map((c) => c.size));
  const title = `What a ${sizes.size === 1 ? [...sizes][0] : "small"} bag leaves ${WHERE[place]}`;
  const most = Math.max(...rows.map((r) => r.way.price), 1);
  return (
    <Stack gap={[18, 22]}>
      <div className="segments-start">
        <Segments label="Where" value={place} onChange={setPlace} options={PLACES} />
      </div>
      <ChartBox
        title={title}
        sub="The dark mark is the price of the bag"
        table={
          <Table
            caption="Each bag, part by part"
            columns={[
              { name: "Coffee", width: "27%" },
              { name: "Price", right: true },
              { name: "Beans", right: true },
              { name: "Bag", right: true },
              { name: "Card fee", right: true },
              { name: "Commission", right: true },
              { name: "Postage", right: true },
              { name: "Left", right: true },
            ]}
            rows={rows.map(({ c, way }) => ({
              key: c.id,
              cells: [
                c.name,
                w.usd(way.price),
                w.usd(way.beans),
                w.usd(way.packaging),
                w.usd(way.card),
                w.usd(way.commission),
                w.usd(way.postage),
                w.usd(way.left),
              ],
            }))}
          />
        }
      >
        <HBars
          label={title}
          nameWidth={270}
          max={most * 1.05}
          rows={rows.map(({ c, way }) => ({
            name: c.name,
            sub: `${c.size}, ${w.price(way.price)}, of which ${Math.round(way.leftBps / 100)}% stays`,
            value: way.left,
            usual: way.price,
            text: w.usd(way.left),
            to: paths.shop(shop, "review/bags/where", { coffee: c.id }),
          }))}
        />
      </ChartBox>
    </Stack>
  );
}

const partsOf = (x: Way) => [
  { name: "Left", value: Math.max(0, x.left), color: KEEP, text: w.usd(x.left) },
  { name: "Beans", value: x.beans, color: OUT[0], text: w.usd(x.beans) },
  {
    name: "Bag, label, postage",
    value: x.packaging + x.postage,
    color: OUT[1],
    text: w.usd(x.packaging + x.postage),
  },
  { name: "Card fee", value: x.card, color: OUT[2], text: w.usd(x.card) },
  { name: "Commission", value: x.commission, color: OUT[3], text: w.usd(x.commission) },
];

/** One bag sold in five ways, and where its price goes (Web 15.6). */
export function BagParts({
  coffees,
  first,
  againBps,
  firstBps,
  isPartner,
}: {
  readonly coffees: readonly Coffee[];
  readonly first: string;
  readonly againBps: number;
  readonly firstBps: number;
  readonly isPartner: boolean;
}) {
  const [id, setId] = useState(first);
  const c = coffees.find((x) => x.id === id) ?? coffees[0];
  if (!c) return null;
  const says: Readonly<Record<Way["way"], readonly [string, string]>> = {
    counter: ["Your counter", "They walked in"],
    website: ["Your website", "Often you add postage"],
    here_own: ["Eight Blocks, your own customer", "Came through your QR code, 0%"],
    here_again: ["Eight Blocks, buying again", `We brought them once, ${w.percent(againBps)}`],
    here_first: [
      "Eight Blocks, first order",
      `We brought them, ${w.percent(firstBps)}${isPartner ? " as an early partner" : ""}`,
    ],
  };
  const price = c.ways[0]?.price ?? 0;
  const lastWay = c.ways.at(-1);
  return (
    <Stack gap={[18, 22]}>
      <Chips
        label="Which coffee"
        wrap
        chosen={[c.id]}
        onPress={setId}
        options={coffees.map((x) => ({ value: x.id, label: x.word }))}
      />
      <ChartBox
        title={`One ${c.size} bag of ${c.name}, ${w.price(price)}`}
        sub="Blue stays with you. Each gray part goes to somebody else."
        legend={
          lastWay ? (
            <Legend items={partsOf(lastWay).map((p) => ({ name: p.name, color: p.color }))} />
          ) : undefined
        }
        table={
          <Table
            caption="Where the price of a bag goes"
            columns={[
              { name: "Where", width: "30%" },
              { name: "Left", right: true },
              { name: "Beans", right: true },
              { name: "Bag, label, postage", right: true },
              { name: "Card fee", right: true },
              { name: "Commission", right: true },
            ]}
            rows={c.ways.map((x) => ({
              key: x.way,
              cells: [says[x.way][0], ...partsOf(x).map((p) => p.text)],
            }))}
          />
        }
      >
        <div>
          {c.ways.map((x) => (
            <div key={x.way} className="price-row">
              <span className="stack">
                <strong>{says[x.way][0]}</strong>
                <span className="t t--muted" style={{ fontSize: 14, lineHeight: "20px" }}>
                  {says[x.way][1]}
                </span>
              </span>
              <SegBar label={says[x.way][0]} height={32} of="of the price" parts={partsOf(x)} />
            </div>
          ))}
        </div>
      </ChartBox>
    </Stack>
  );
}
