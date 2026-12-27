"use client";

import type { WhatIfBase, WhatIfNow } from "@eightblocks/contracts";
import { whatIf } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Halves,
  KEEP,
  P,
  Panel,
  REST,
  Row,
  Slider,
  SmallTitle,
  Split,
  Stack,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { paths } from "../paths";

const START = { price: 100, bags: -5, green: 0, shop: 0 };
type Change = typeof START;

const sign = (n: number): string => (n > 0 ? "+" : "−");
const more = (cents: number): string => `${sign(cents)}${w.whole(Math.abs(cents))}`;

const Bar = ({
  name,
  cents,
  most,
  color,
}: {
  readonly name: string;
  readonly cents: number;
  readonly most: number;
  readonly color: string;
}) => (
  <div className="kept-bar">
    <span>{name}</span>
    <strong className="num">{w.whole(cents)}</strong>
    <i
      aria-hidden="true"
      style={{ width: `${Math.min(100, Math.max(1, (cents / most) * 100))}%`, background: color }}
    />
  </div>
);

/** How many bags may go missing, in words. */
function loseWords(canLose: number | null, bags: number): string {
  if (canLose === null) return "At this price no number of bags is enough.";
  if (canLose > 0) return `You could lose ${canLose} of ${bags} bags a week and still keep as much as now.`;
  if (canLose < 0) return `You would need ${w.count(-canLose, "more bag")} a week to keep as much as now.`;
  return "Move a slider to see how many bags it takes.";
}

/** Four sliders and what is left then (Web 16.12). It works in the browser, with the same sum as every other page. */
export function WhatIf({
  shop,
  base,
  now,
  changes,
}: {
  readonly shop: string;
  readonly base: WhatIfBase;
  readonly now: WhatIfNow | null;
  /** This person may change a price. */
  readonly changes: boolean;
}) {
  const [c, setChange] = useState<Change>(START);
  const set = (part: Partial<Change>) => setChange({ ...c, ...part });
  const r = whatIf(base, c);
  const diff = r.after - r.now;
  const scale = Math.max(1, r.now * 2, r.after);
  const prices =
    now?.lowPrice == null || now.highPrice === null
      ? undefined
      : now.lowPrice === now.highPrice
        ? `Now ${w.price(now.lowPrice)}`
        : `Now ${w.price(now.lowPrice)} to ${w.price(now.highPrice)}`;
  const most = now?.most ?? null;
  return (
    <Stack gap={[32, 56]}>
      <Split
        width={440}
        gap={[28, 72]}
        side={
          <Stack gap={[20, 24]}>
            <Panel>
              <output className="stack" style={{ gap: 18 }} aria-live="polite">
                <span className="kept">
                  <small>You would keep</small>
                  <span className="kept__sum num">{w.whole(r.after)}</span>
                  <strong>
                    {diff === 0 ? "The same as now" : `${more(diff)} a week, ${more(diff * 52)} a year`}
                  </strong>
                </span>
                <Bar name="Now" cents={r.now} most={scale} color={REST} />
                <Bar name="Then" cents={r.after} most={scale} color={KEEP} />
                <small className="kept__bags">{w.count(r.bagsThen, "bag")} a week</small>
              </output>
            </Panel>
            <Stack gap={4}>
              <SmallTitle>How many can leave?</SmallTitle>
              <P aria-live="polite">{loseWords(r.canLose, base.bags)}</P>
            </Stack>
          </Stack>
        }
      >
        <div className="sliders">
          <Slider
            label="Price of a 12 oz bag"
            sub={prices}
            min={-300}
            max={500}
            step={50}
            value={c.price}
            shown={c.price === 0 ? "Same" : `${sign(c.price)}${w.usd(Math.abs(c.price))}`}
            onChange={(price) => set({ price })}
          />
          <Slider
            label="Bags you sell"
            sub={`Now ${base.bags} a week`}
            min={-30}
            max={40}
            value={c.bags}
            shown={c.bags === 0 ? "Same" : `${sign(c.bags)}${Math.abs(c.bags)}%`}
            onChange={(bags) => set({ bags })}
          />
          <Slider
            label="Price of green coffee"
            sub={now?.greenPerLb == null ? undefined : `Now about ${w.usd(now.greenPerLb)} a pound`}
            min={-20}
            max={50}
            value={c.green}
            shown={c.green === 0 ? "Same" : `${sign(c.green)}${Math.abs(c.green)}%`}
            onChange={(green) => set({ green })}
          />
          <Slider
            label="Rent, wages, and the rest"
            sub={now ? `Now ${w.whole(now.shop)} a week, plus repairs` : undefined}
            min={-30_000}
            max={60_000}
            step={2000}
            value={c.shop}
            shown={c.shop === 0 ? "Same" : more(c.shop)}
            onChange={(value) => set({ shop: value })}
          />
        </div>
      </Split>
      <Halves>
        <Stack gap={12}>
          <Title>How to read this</Title>
          <P>
            Some people may leave, and nobody can tell you how many. So the question to ask is not “will they
            stay?” but “how many can I lose before it was a mistake?” That number is above.
          </P>
        </Stack>
        <Stack gap={12}>
          <Title>Then try it for real</Title>
          <P>
            Change one coffee first, for four weeks, and write a note in that week. Then compare the weeks
            before and after.
          </P>
          <Row gap={10} wrap>
            {changes && most ? (
              <ButtonLink look="second" small to={paths.shop(shop, `coffees/${most.id}`)}>
                Change {most.name} to {w.price(most.price + 100)}
              </ButtonLink>
            ) : null}
            <Button look="second" small onClick={() => setChange({ price: 0, bags: 0, green: 0, shop: 0 })}>
              Start again
            </Button>
          </Row>
        </Stack>
      </Halves>
    </Stack>
  );
}
