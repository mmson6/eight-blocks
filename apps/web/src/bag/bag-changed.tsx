"use client";

import type { Bag, BagLine } from "@hereabouts/contracts";
import { Button, Muted, P, Panel, Stack, State, Text, ToolTitle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import { CoffeePhoto } from "../shop/picture";
import type { BagInBrowser } from "./cookie";

/** One sentence and at most one button for each thing (docs/WORDS.md, part 3). */
function says(l: BagLine, today: string): { state: string; text: string; to?: string } {
  switch (l.problem) {
    case "sold_out":
      return l.instead
        ? {
            state: "Sold out",
            text: `Next roast ${w.day(l.instead, today)}`,
            to: `Switch to ${w.monthDay(l.instead)}`,
          }
        : { state: "Sold out", text: "No roast is planned yet" };
    case "gone":
      return { state: "Gone", text: "It is off the menu" };
    case "size_gone":
      return { state: "Size gone", text: "This size is gone" };
    case "shop_paused":
      return { state: "On a break", text: "They take no orders right now" };
    default:
      break;
  }
  const [c] = l.changed;
  switch (c?.what) {
    case "day":
      return {
        state: "New date",
        text: `Now roasts ${w.day(c.now, today)}. Orders for ${w.monthDay(c.was)} closed`,
      };
    case "price":
      return { state: "New price", text: `Now ${w.usd(c.now)}. It was ${w.usd(c.was)}` };
    case "grind":
      return {
        state: "New grind",
        text: `They do not grind for ${w.grind(c.was)} any more. Now ${w.grind(l.grind)}`,
      };
    case "fewer":
      return { state: "Fewer left", text: `There ${c.now === 1 ? "is" : "are"} only ${c.now} left` };
    default:
      return { state: "", text: "" };
  }
}

const COUNT = ["", "One thing", "Two things", "Three things", "Four things", "Five things"];

/** "Two things changed" (Web 2.9). What is still possible is kept with one button. */
export function BagChanged({
  bag,
  change,
}: {
  readonly bag: Bag;
  readonly change: (next: (bag: BagInBrowser) => BagInBrowser) => void;
  readonly market: string;
}) {
  const { today } = bag;
  const odd = bag.lines.filter((l) => l.problem !== null || l.changed.length > 0);
  const kept = bag.lines.filter((l) => l.problem === null);
  const [only] = kept;

  /** What stands on this page now is what they have seen. */
  const accept = (also?: BagLine) =>
    change((b) => ({
      ...b,
      lines: b.lines.flatMap((wish, i) => {
        const l = bag.lines[i];
        if (!l) return [wish];
        if (l === also && l.instead) {
          return [{ ...wish, from: "roast" as const, saw: { priceCents: l.priceCents, day: l.instead } }];
        }
        if (l.problem !== null) return also ? [wish] : [];
        return [
          {
            ...wish,
            grind: l.grind as typeof wish.grind,
            quantity: l.quantity,
            saw: { priceCents: l.priceCents, day: l.day },
          },
        ];
      }),
    }));

  return (
    <Stack gap={[24, 36]} className="narrow">
      <Stack gap={[12, 16]}>
        <ToolTitle>{COUNT[odd.length] ?? `${odd.length} things`} changed</ToolTitle>
        <P size={[17, 18]}>While these waited in your bag.</P>
      </Stack>
      <ul>
        {odd.map((l) => {
          const say = says(l, today);
          return (
            <li key={`${l.variantId}${l.grind}${l.from}`} className="changed-line">
              <CoffeePhoto photo={l.photo} name={l.name} className="changed-line__photo" />
              <Stack gap={2} className="grow">
                <State tone="look">{say.state}</State>
                <Text strong size={17}>
                  {l.name || "A coffee"}
                </Text>
                <Muted>{say.text}</Muted>
              </Stack>
              {say.to ? (
                <Button look="second" small onClick={() => accept(l)}>
                  {say.to}
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {kept.length > 0 ? (
        <Panel>
          <dl className="money">
            <div className="money__sum">
              <dt>
                {kept.length === 1 && only
                  ? `${only.name}, before tax`
                  : `${w.count(kept.length, "coffee")}, before tax`}
              </dt>
              <dd className="num">{w.usd(kept.reduce((n, l) => n + l.priceCents * l.quantity, 0))}</dd>
            </div>
          </dl>
        </Panel>
      ) : null}
      <div className="row row--wrap" style={{ gap: 12 }}>
        {kept.length > 0 ? (
          <Button full="phone" onClick={() => accept()}>
            {kept.length === 1 && only ? `Keep the ${only.name}` : "Keep the rest"}
          </Button>
        ) : null}
        <Button look="second" full="phone" onClick={() => change(() => ({ lines: [], shops: [] }))}>
          Empty the bag
        </Button>
      </div>
    </Stack>
  );
}
