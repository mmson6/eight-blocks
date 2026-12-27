"use client";

import { type AnswerOf, type lookAtBatch, stopBatch } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Grid,
  Line,
  Lines,
  Muted,
  Panel,
  Row,
  Select,
  SmallTitle,
  Split,
  Stack,
  Text,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Look = AnswerOf<typeof lookAtBatch>;
type Kind = "quality" | "safety";

const textFor = (kind: Kind, coffee: string, on: string): string =>
  kind === "quality"
    ? `A batch of ${coffee} from ${on} came out wrong, and yours may be from it. You get a new bag or your money back. Keep the old one or throw it away.`
    : `Please do not drink ${coffee} roasted on ${on}. Throw it away, also if the bag is open. You get a new bag or your money back.`;

/** One roast leaves the shelf, and everybody who bought it here hears of it (Web 14.3). */
export function StopBatch({
  shop,
  today,
  look,
}: {
  readonly shop: string;
  readonly today: string;
  readonly look: Look;
}) {
  const router = useRouter();
  const c = look.chosen;
  const [kind, setKind] = useState<Kind>("quality");
  const [typed, setTyped] = useState<string | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  if (!c) return null;
  const day = w.longDay(c.roastedOn).replace(/^\w+, /, "");
  const message = typed ?? textFor(kind, c.coffee, day);
  const coffees = [...new Map(look.roasts.map((r) => [r.product, r.coffee]))];
  const days = look.roasts.filter((r) => r.product === c.product);
  const open = (product: string, roasted: string) => {
    setTyped(null);
    router.replace(paths.shop(shop, "problems/stop", { coffee: product, roasted }), { scroll: false });
  };
  const stop = () => {
    if (message.trim().length < 3) return setWrong("Write what people should know.");
    void run(async (key) => {
      const { stopId } = await askApi(
        stopBatch,
        {
          params: { shop },
          body: { product: c.product, roastedOn: c.roastedOn, kind, message: message.trim() },
        },
        { key },
      );
      router.push(paths.shop(shop, `problems/stopped/${stopId}`));
    });
  };
  const tell = [
    ...(c.people > 0 ? [w.count(c.people, "person", "people")] : []),
    ...(c.businesses.length > 0 ? [w.count(c.businesses.length, "business", "businesses")] : []),
  ];
  const where: readonly (readonly [string, string, string])[] = [
    ["On your shelf", w.count(c.shelf, "bag"), "Off sale the moment you press the button"],
    [
      "Bought here",
      `${w.count(c.bags, "bag")}, ${w.count(c.people, "person", "people")}`,
      "We write to them right away",
    ],
    ...(
      [
        ["Bought on your website", c.website, "You write to them. The text is ready to copy"],
        [
          "Cafés",
          c.wholesale,
          c.businesses.length > 0
            ? `We write to ${w.list(c.businesses)}. Call them, too: they pour it all day`
            : "Call them first. They pour it all day",
        ],
        ["Sold at the counter", c.counter, "Nobody knows who. Print a sign for the door"],
      ] as const
    ).flatMap(([name, grams, text]) => (grams > 0 ? [[name, w.pounds(grams), text] as const] : [])),
    ...(c.website + c.wholesale + c.counter === 0
      ? [
          [
            "Sold elsewhere",
            "Not known",
            "Cafés first, then a sign for the door. Both are ready on the next page",
          ] as const,
        ]
      : []),
  ];
  return (
    <Split
      width={340}
      gap={[28, 56]}
      side={
        <Stack gap={16}>
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">What it costs</SmallTitle>
              <Muted as="p">
                {c.cents === null
                  ? "The new bags or the money come out of the next payout."
                  : `For the orders here: up to ${w.dollars(Math.round(c.cents / 100))} if all want their money. New bags cost you the beans and the bag. `}
                We take no commission on them.
              </Muted>
            </Stack>
          </Panel>
          <Panel>
            <Stack gap={8}>
              <SmallTitle as="h2">If it could make someone ill</SmallTitle>
              <Muted as="p">
                Then people hear it at once, and we call you right away. The health department should know
                too, and we help you tell them.
              </Muted>
            </Stack>
          </Panel>
        </Stack>
      }
    >
      <Stack gap={[24, 32]}>
        <Grid cols={[1, 2]} gap={14}>
          <Select
            label="Coffee"
            value={c.product}
            onChange={(e) => {
              const first = look.roasts.find((r) => r.product === e.target.value);
              if (first) open(first.product, first.roastedOn);
            }}
            options={coffees.map(([value, label]) => ({ value, label }))}
          />
          <Select
            label="Roasted on"
            value={c.roastedOn}
            onChange={(e) => open(c.product, e.target.value)}
            options={days.map((r) => ({ value: r.roastedOn, label: w.day(r.roastedOn, today) }))}
          />
        </Grid>
        <Choices
          name="kind"
          legend="What is wrong?"
          value={kind}
          onChange={(k) => {
            setKind(k);
            setTyped(null);
          }}
          options={[
            {
              value: "quality",
              title: "It does not taste right",
              detail: "Burnt, sour, stale, the wrong beans in the bag",
            },
            {
              value: "safety",
              title: "Nobody should drink it",
              detail: "Something fell in, mold, cleaning agent, an allergen that is not on the bag",
            },
          ]}
        />
        <Stack gap={8} as="section">
          <SmallTitle as="h2">Where these bags are</SmallTitle>
          <Lines className="rows--lined" label="Where these bags are">
            {where.map(([name, count, text]) => (
              <Line key={name} title={name} sub={text} value={<Text strong>{count}</Text>} />
            ))}
          </Lines>
        </Stack>
        <TextArea
          label="What we tell people"
          rows={4}
          maxLength={1000}
          value={message}
          onChange={(e) => setTyped(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={12} wrap>
          <Button full="phone" busy={busy} onClick={stop}>
            {tell.length > 0 ? `Stop it and tell ${w.list(tell)}` : "Stop it"}
          </Button>
          <ButtonLink look="second" full="phone" to={paths.shop(shop, "problems")}>
            Not now
          </ButtonLink>
        </Row>
      </Stack>
    </Split>
  );
}
