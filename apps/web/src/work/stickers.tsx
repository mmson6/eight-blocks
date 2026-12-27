"use client";

import type { AnswerOf, getStickers, Sticker } from "@eightblocks/contracts";
import { Button, Choices, Icon, Muted, Panel, Row, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { flushSync } from "react-dom";

type Bags = AnswerOf<typeof getStickers>;

const short = (on: string): string => w.day(on);
function Label({
  sticker: s,
  only,
  shop,
}: {
  readonly sticker: Sticker;
  readonly only: boolean;
  readonly shop: string;
}) {
  const facts: [string, string][] = [
    ["Roasted", s.roastedOn ? short(s.roastedOn) : ""],
    ["Best from", s.best ? w.monthDay(s.best.from) : ""],
    ...(only
      ? []
      : ([
          ["Grind", w.sentence(w.grind(s.grind))],
          [s.get === "pickup" ? "For" : "Ship to", s.name],
        ] as [string, string][])),
  ];
  return (
    <div className="sticker">
      <Row between align="baseline" gap={8}>
        <strong>{s.coffee}</strong>
        <span>{s.size}</span>
      </Row>
      <dl>
        {facts.map(([name, value]) =>
          value ? (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {s.ingredients ? <p>Ingredients: {s.ingredients}</p> : null}
      {s.allergens ? <p>Contains: {s.allergens}</p> : null}
      {only ? <p>{shop}</p> : null}
    </div>
  );
}

/** Stickers for the bags of a roast, or of one order (Web 7.21). */
export function Stickers({ bags }: { readonly bags: Bags }) {
  const [what, setWhat] = useState<"named" | "dates">("named");
  const [paper, setPaper] = useState<"roll" | "letter">("letter");
  const [first, setFirst] = useState(false);
  const dates = what === "dates";
  const all = dates
    ? [...new Map(bags.stickers.map((s) => [`${s.coffee}${s.size}${s.roastedOn}`, s])).values()]
    : bags.stickers;
  const shown = first ? all.slice(0, 1) : all;
  const sample = all[0];
  const print = (one: boolean) => {
    flushSync(() => setFirst(one));
    window.print();
    setFirst(false);
  };
  if (!sample) return null;
  return (
    <>
      <style>
        {paper === "roll"
          ? "@page { size: 4in 2in; margin: 0; }"
          : "@page { size: letter; margin: 0.5in 0.15in; }"}
      </style>
      <Split
        width={320}
        gap={[24, 56]}
        side={
          <Stack gap={16}>
            <Panel>
              <Choices
                name="paper"
                legend="Paper"
                value={paper}
                onChange={setPaper}
                options={[
                  { value: "letter", title: "A letter sheet", detail: "Ten labels, 2 × 4 inches" },
                  { value: "roll", title: "A label printer", detail: "One label, 2 × 4 inches" },
                ]}
              />
            </Panel>
            <Panel>
              <Stack gap={8}>
                <SmallTitle as="h2">Why it is worth it</SmallTitle>
                <Muted as="p">
                  The wrong grind is the most common problem with a bag. The grind on the sticker is the
                  simplest way to stop it.
                </Muted>
              </Stack>
            </Panel>
          </Stack>
        }
      >
        <Stack gap={[24, 32]}>
          <div className="sticker-stage">
            <Label sticker={sample} only={dates} shop={bags.shop} />
          </div>
          <Choices
            name="what"
            legend="What stands on them"
            hideLegend
            value={what}
            onChange={setWhat}
            options={[
              {
                value: "named",
                title: "One for each bag, with name and grind",
                detail: "The right bag finds the right person",
              },
              { value: "dates", title: "Only the roast date", detail: "For the bags on your shelf" },
            ]}
          />
          <Row gap={12} wrap>
            <Button full="phone" onClick={() => print(false)}>
              <Icon name="print" size={18} />
              Print {w.count(all.length, "sticker")}
            </Button>
            {all.length > 1 ? (
              <Button look="second" full="phone" onClick={() => print(true)}>
                Print one to test
              </Button>
            ) : null}
          </Row>
        </Stack>
      </Split>
      <div className={`sticker-sheet print-part sticker-sheet--${paper}`} aria-hidden="true">
        {shown.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: one for each bag, two bags can be the same
          <Label key={i} sticker={s} only={dates} shop={bags.shop} />
        ))}
      </div>
    </>
  );
}
