import type { ShopOrder } from "@eightblocks/contracts";
import { Icon, Muted, Stack, Text, TextLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { ItIsReady, RoastTest } from "./buttons";
import { HandOver } from "./hand-over";
import { forCounter } from "./order";

const PLACE = { placed: 1, scheduled: 1, roasted: 2, ready: 3, fulfilled: 4 } as const;

/** What you do at the left, what your customer sees at the right (Web 7.22). */
export function TestSteps({
  shop,
  order: o,
  timeZone,
}: {
  readonly shop: string;
  readonly order: ShopOrder;
  readonly timeZone: string;
}) {
  const at = PLACE[o.status as keyof typeof PLACE] ?? 4;
  const given = o.history.findLast((h) => h.what === "handed_over");
  const theirs = paths.order(o.number);
  const steps: readonly {
    readonly you: string;
    readonly sub: string;
    readonly act?: ReactNode;
    readonly they: string;
  }[] = [
    {
      you: "The order arrived",
      sub: "It stands under Orders, marked “Test”",
      they: o.roastOn ? `“Thank you. Roasts ${w.day(o.roastOn, o.today)}.”` : "“Thank you.”",
    },
    {
      you: "You roast",
      sub: "You do not have to wait for the day. Tap it now",
      act: <RoastTest shop={shop} number={o.number} />,
      they: "“Just roasted”, by email",
    },
    {
      you: "You pack",
      sub: "Then you say that it is ready",
      act: <ItIsReady shop={shop} number={o.number} />,
      they: "“Ready. Say your name at the counter.”",
    },
    {
      you: "They come in",
      sub: "You search the name and hand it over",
      act: (
        <HandOver
          shop={shop}
          order={forCounter(o)}
          needsCode={o.needsCode}
          look="main"
          small={false}
          full="phone"
        />
      ),
      they: `“Picked up${given ? ` at ${w.time(given.at, timeZone)}` : ""}. Not you? Tell us.”`,
    },
  ];
  return (
    <ol className="test-steps">
      {steps.map((s, i) => {
        const state = i < at ? "done" : i === at ? "next" : "later";
        return (
          <li key={s.you} aria-current={state === "next" ? "step" : undefined}>
            <span className={`test-steps__mark is-${state}`} aria-hidden="true">
              {state === "done" ? <Icon name="check" size={16} stroke={2.4} /> : i + 1}
            </span>
            <Stack gap={10}>
              <Stack>
                <Text strong size={17}>
                  {s.you}
                </Text>
                <Muted>{s.sub}</Muted>
              </Stack>
              {state === "next" && s.act ? <div>{s.act}</div> : null}
            </Stack>
            <Stack gap={2} className="test-steps__they">
              <Muted size={14}>Your customer sees</Muted>
              <Text>{s.they}</Text>
              {state === "done" ? (
                <div>
                  <TextLink to={theirs}>Look at it</TextLink>
                </div>
              ) : null}
            </Stack>
          </li>
        );
      })}
    </ol>
  );
}
