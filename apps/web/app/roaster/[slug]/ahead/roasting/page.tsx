import { getRoasting, type PlannedEvent } from "@eightblocks/contracts";
import { MIN_WEEKS } from "@eightblocks/core/live";
import {
  ButtonLink,
  ChartBox,
  color,
  Facts,
  Halves,
  Icon,
  KEEP,
  Legend,
  Line,
  Lines,
  Muted,
  P,
  Row,
  SOFT,
  Stack,
  Table,
  TimeLines,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { eventWhen, moreBags } from "../../../../../src/numbers/ahead-words";
import { Nothing } from "../../../../../src/numbers/nothing";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "How much to roast" };

const lb = (n: number, digits = 1) => `${n.toFixed(digits)} lb`;
/** What somebody roasts stands in quarter pounds, so its two parts have to add up on the page, too. */
const quarter = (n: number) => `${Number(n.toFixed(2))} lb`;

function OnlyYouKnow({
  shop,
  today,
  events,
  changes,
}: {
  readonly shop: string;
  readonly today: string;
  readonly events: readonly PlannedEvent[];
  readonly changes: boolean;
}) {
  return (
    <Stack gap={12}>
      <Title>What only you know</Title>
      <P>
        A market, a holiday trip, a new café. Add it here and it goes into the roast plan and the green order.
      </P>
      {events.length > 0 ? (
        <Lines label="Your events">
          {events.map((e) => (
            <Line
              key={e.id}
              title={e.name}
              sub={`${eventWhen(e, today)}, ${moreBags(e.extraBags)}${e.coffee ? `, all ${e.coffee}` : ""}`}
            >
              {changes ? (
                <ButtonLink
                  look="second"
                  small
                  to={paths.shop(shop, "ahead/event", { id: e.id })}
                  label={`Edit ${e.name}`}
                >
                  Edit
                </ButtonLink>
              ) : null}
            </Line>
          ))}
        </Lines>
      ) : null}
      {changes ? (
        <Row>
          <ButtonLink look="second" small to={paths.shop(shop, "ahead/event")}>
            <Icon name="plus" size={18} />
            Add something
          </ButtonLink>
        </Row>
      ) : null}
    </Stack>
  );
}

/** How many bags to expect, what to roast next, and how far to trust it (Web 16.2). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "ahead/roasting");
  only(work.can.numbers);
  const p = await askForPage(getRoasting, { params: { shop: slug } }, paths.shop(slug, "ahead/roasting"));
  const own = <OnlyYouKnow shop={slug} today={work.today} events={p.events} changes={work.can.manager} />;
  if (!p.ready) {
    return (
      <ShopPage
        work={work}
        on="Plan ahead"
        tab="ahead/roasting"
        title={`After ${w.numberWord(MIN_WEEKS)} weeks we can look ahead`}
      >
        <Stack gap={[36, 56]}>
          <Nothing
            shop={slug}
            text={`We count what you sold in the last weeks, and from four on that says something about the next ones. ${
              p.weeks === 0
                ? "There is no whole week yet."
                : `There ${p.weeks === 1 ? "is one" : `are ${w.numberWord(p.weeks)}`} so far.`
            } With last year’s orders as a file you see it today, with your seasons in it.`}
            to="review/files/new"
            button="Upload a file"
            second={{ to: "review/week", button: "Type a week" }}
          />
          {own}
        </Stack>
      </ShopPage>
    );
  }
  const past = p.sold.length;
  const none = (n: number): null[] => Array(n).fill(null);
  const latest = p.sold.at(-1)?.bags ?? null;
  const ahead = (what: "expected" | "low" | "high") => [
    ...none(Math.max(0, past - 1)),
    ...(past > 0 ? [latest] : []),
    ...p.points.map((x) => x[what]),
  ];
  const mondays = [...p.sold.map((x) => x.monday), ...p.points.map((x) => x.monday)];
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      tab="ahead/roasting"
      title={p.title}
      sub={`Between ${p.next.low} and ${p.next.high}, in 8 of 10 weeks.${p.hasWholesale ? " Wholesale comes on top, it is ordered ahead." : ""}`}
    >
      <Stack gap={[44, 68]}>
        <ChartBox
          title="Bags a week, sold and expected"
          sub="The pale band is where 8 of 10 weeks land"
          legend={
            <Legend
              items={[
                { name: "Sold", color: color.ink, line: true },
                { name: "Expected", color: KEEP, line: true },
                { name: "8 of 10 weeks land here", color: SOFT },
              ]}
            />
          }
          note={
            p.bump?.monday
              ? `The bump on ${w.monthDay(p.bump.monday)} is “${p.bump.name}”, which you added.`
              : null
          }
          table={
            <Table
              caption="Bags to expect in the next weeks"
              columns={[
                { name: "Week of", width: "34%" },
                { name: "Expected", right: true },
                { name: "Low", right: true },
                { name: "High", right: true },
              ]}
              rows={p.points.map((x) => ({
                key: x.monday,
                cells: [w.monthDay(x.monday), x.expected, x.low, x.high],
              }))}
            />
          }
        >
          <TimeLines
            label={`Bags sold in the last ${past} weeks, and what to expect in the next ${p.points.length}`}
            height={320}
            unit="count"
            left={40}
            names={mondays.map((d) => `Week of ${w.monthDay(d)}`)}
            words={mondays.map((d, i) => (i % 2 === 0 ? w.monthDay(d) : ""))}
            series={[
              {
                name: "Sold",
                color: color.ink,
                points: [...p.sold.map((x) => x.bags), ...none(p.points.length)],
              },
              { name: "Expected", color: KEEP, points: ahead("expected") },
            ]}
            range={{ low: ahead("low"), high: ahead("high") }}
            {...(past > 0 ? { now: past - 1, nowWords: ["Sold", "Expected"] as const } : {})}
          />
        </ChartBox>
        {p.day ? (
          <Stack gap={[8, 12]} as="section">
            <Row between wrap align="baseline" gap={16}>
              <Title>{w.longDay(p.day.on)}</Title>
              <Muted size={16}>
                {quarter(p.day.pounds)}
                {p.day.rows.every((r) => r.batches !== null)
                  ? ` in ${w.count(
                      p.day.rows.reduce((n, r) => n + (r.batches ?? 0), 0),
                      "batch",
                      "batches",
                    )}`
                  : ""}
              </Muted>
            </Row>
            <Table
              caption="What to roast on that day"
              columns={[
                { name: "Coffee", width: "28%" },
                { name: "Ordered so far", right: true },
                { name: "For the shelf", right: true },
                { name: "Roasted", right: true },
                { name: "Green to weigh", right: true },
                { name: "Batches" },
              ]}
              rows={p.day.rows.map((r) => {
                const batches =
                  r.batches === null || r.batchLb === null ? "" : `${r.batches} of ${lb(r.batchLb)}`;
                return {
                  key: r.coffeeId,
                  cells: [
                    r.name,
                    quarter(r.orderedLb),
                    quarter(r.shelfLb),
                    <strong key="roasted">{quarter(r.roastedLb)}</strong>,
                    lb(r.greenLb),
                    batches,
                  ],
                  phone: {
                    title: r.name,
                    sub: [`${lb(r.greenLb)} green`, batches].filter(Boolean).join(", "),
                    value: quarter(r.roastedLb),
                    under: `${quarter(r.orderedLb)} ordered`,
                  },
                };
              })}
            />
            {work.can.manager ? (
              <Row>
                <ButtonLink look="second" small to={paths.shop(slug, "roasts")}>
                  Roast plan
                </ButtonLink>
              </Row>
            ) : null}
          </Stack>
        ) : null}
        <Halves>
          <Stack gap={12}>
            <Title>
              {p.missPercent === null ? "How far off is this?" : `Off by ${p.missPercent}% on average`}
            </Title>
            <P>
              {p.missPercent === null
                ? "We will tell you after twelve weeks. Then we compare what this page said with what you sold."
                : `For each of the last ${w.numberWord(p.weeksTested)} weeks we compared what this page said with what you sold. That is how much to trust it.`}
            </P>
            <Facts
              rows={[
                ["How it works", "Average of 8 weeks, recent weeks count more"],
                p.hasSeason && ["Then", "Times the season, from your last year"],
                ["Then", "Plus what you add by hand"],
              ]}
            />
          </Stack>
          {own}
        </Halves>
      </Stack>
    </ShopPage>
  );
}
