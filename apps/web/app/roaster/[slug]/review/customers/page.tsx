import { getRegulars } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Facts,
  Halves,
  Icon,
  Legend,
  Muted,
  P,
  placeColor,
  Stack,
  Table,
  TimeLines,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { CustomerAsks } from "../../../../../src/numbers/customer-asks";
import { Nothing } from "../../../../../src/numbers/nothing";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Customers" };

const BY = {
  card: { name: "Scanned the card at your counter", short: "Scanned the card", color: placeColor.counter },
  website: { name: "Found your website", short: "Found your website", color: placeColor.website },
  eightblocks: { name: "Found you on Eight Blocks", short: "Eight Blocks", color: placeColor.eightblocks },
} as const;
const KEEPS: Readonly<Record<string, string>> = {
  two_coffees: "Bought two different coffees in the first month",
  big_bag_first: "Bought a big bag first",
  follows: "Followed you for roast days",
  one_coffee: "Bought one bag, never again a different one",
};
const share = (v: number | null): string => (v === null ? "Too early" : `${Math.round(v)}%`);
const every = (weeks: number): string => (weeks === 1 ? "every week" : `every ${w.numberWord(weeks)} weeks`);

/** Who comes back, and who has gone quiet (Web 15.7). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const work = await workFor(slug, "review/customers");
  only(seesMoney(work));
  const c = await askForPage(getRegulars, { params: { shop: slug } }, paths.shop(slug, "review/customers"));
  if (c.known === 0) {
    return (
      <ShopPage work={work} on="Review" tab="review/customers" title="Who comes back">
        <Nothing
          shop={slug}
          text="People show here once we know their orders: from Eight Blocks by themselves, and from your own store when you upload its file with the email addresses in it."
          to="review/files/new"
          button="Upload a file"
          second={{ to: "links", button: "Print the counter card" }}
        />
      </ShopPage>
    );
  }
  const curves = c.curves.filter((x) => x.people >= 10);
  const manages = leads(work);
  const two = c.keeps.find((k) => k.by === "two_coffees");
  const one = c.keeps.find((k) => k.by === "one_coffee");
  return (
    <ShopPage
      work={work}
      on="Review"
      tab="review/customers"
      title={c.title}
      sub="People you know by name, from your card, your website, and Eight Blocks"
      actions={
        manages ? (
          <a className="btn btn--second btn--small" href={paths.shop(slug, "review/customers/csv")}>
            <Icon name="down" size={18} />
            Your list, CSV
          </a>
        ) : null
      }
    >
      <Stack gap={[44, 72]}>
        <Halves wide={1.4}>
          {curves.length > 0 ? (
            <ChartBox
              title="How many buy again, and when"
              sub="Of 100 people who bought for the first time"
              legend={
                <Legend
                  items={curves.map((x) => ({
                    name: `${BY[x.by].name}, ${w.count(x.people, "person", "people")}`,
                    color: BY[x.by].color,
                    line: true,
                  }))}
                />
              }
              table={
                <Table
                  caption="How many bought again"
                  columns={[{ name: "After" }, ...curves.map((x) => ({ name: BY[x.by].short, right: true }))]}
                  rows={c.weeks.map((week, i) => ({
                    key: String(week),
                    cells: [w.count(week, "week"), ...curves.map((x) => share(x.points[i] ?? null))],
                  }))}
                />
              }
            >
              <TimeLines
                label="Share of first-time customers who bought again"
                unit="percent"
                height={290}
                series={curves.map((x) => ({
                  name: BY[x.by].short,
                  color: BY[x.by].color,
                  points: [0, ...x.points.map((v) => (v === null ? null : v / 100))],
                }))}
                at={[0, ...c.weeks]}
                names={["The first bag", ...c.weeks.map((x) => `${w.count(x, "week")} after the first bag`)]}
                words={["First bag", ...c.weeks.map((x, i) => (i % 2 === 1 || x === 26 ? `${x} wk` : ""))]}
              />
            </ChartBox>
          ) : (
            <Stack gap={8} as="section">
              <Title>How many buy again, and when</Title>
              <P>This needs ten people who bought for the first time a few weeks ago. Soon.</P>
            </Stack>
          )}
          <Stack gap={[14, 18]}>
            <Facts
              rows={[
                ["Known by name", w.count(c.known, "person", "people")],
                ["Bought in the last 12 months", c.inYear.toLocaleString("en-US")],
                ["Bought in the last 8 weeks", c.inEightWeeks.toLocaleString("en-US")],
                ["New in the last 8 weeks", c.newInEightWeeks.toLocaleString("en-US")],
                c.newFromEightBlocks > 0 && [
                  "Of these, brought by Eight Blocks",
                  String(c.newFromEightBlocks),
                ],
                c.spentInYear !== null && [
                  "An average customer spent",
                  `${w.whole(c.spentInYear)} in 12 months`,
                ],
              ]}
            />
            <Muted>
              People who pay at the counter without scanning the card have no name, so they are not in here.
            </Muted>
            {manages ? (
              <span>
                <ButtonLink look="second" small to={paths.shop(slug, "links")}>
                  Print the counter card
                </ButtonLink>
              </span>
            ) : null}
          </Stack>
        </Halves>
        {c.quiet.length > 0 ? (
          <Stack gap={[10, 14]} as="section">
            <Stack gap={4}>
              <Title>
                {w.sentence(w.numberWord(c.quietCount))}{" "}
                {c.quietCount === 1 ? "regular has" : "regulars have"} gone quiet
              </Title>
              <Muted size={16}>They used to come like clockwork, and it is twice as long as usual.</Muted>
            </Stack>
            <Table
              caption="Regulars who have gone quiet"
              columns={[
                { name: "Who", width: "18%" },
                { name: "Used to buy" },
                { name: "Last bag" },
                { name: "Usually" },
                { name: "Bags so far", right: true },
                ...(manages ? [{ name: "" }] : []),
              ]}
              rows={c.quiet.map((q) => {
                const usual = q.coffee
                  ? `${q.quantity > 1 ? `${w.numberWord(q.quantity)} bags of ` : ""}${q.coffee}${q.size ? `, ${q.size}` : ""}`
                  : "Different ones";
                const write = q.mayWrite ? (
                  <ButtonLink
                    key="buttonlink"
                    look="second"
                    small
                    to={paths.shop(slug, `review/customers/${q.person}`)}
                    label={`Write to ${q.name}`}
                  >
                    Write
                  </ButtonLink>
                ) : (
                  <Muted key="muted" size={14}>
                    Did not allow messages
                  </Muted>
                );
                return {
                  key: q.person,
                  cells: [
                    q.name,
                    w.sentence(every(q.everyWeeks)),
                    w.monthDay(q.lastOn),
                    w.sentence(usual),
                    q.bags,
                    ...(manages ? [write] : []),
                  ],
                  phone: {
                    title: q.name,
                    sub: `${w.sentence(usual)}, ${every(q.everyWeeks)}. Last ${w.monthDay(q.lastOn)}`,
                    ...(manages ? { action: write } : {}),
                  },
                };
              })}
            />
            <Muted>
              {c.quietCount > c.quiet.length
                ? `These ${w.numberWord(c.quiet.length)} bought the most. The others are in your list, CSV. `
                : ""}
              Only your own customers show here. For people we brought, we send the message for you and never
              show an address.
            </Muted>
          </Stack>
        ) : null}
        {c.keeps.length > 0 ? (
          <Halves>
            <Stack gap={12} as="section">
              <Title>What keeps people</Title>
              <ul className="counted">
                {c.keeps.map((k) => (
                  <li key={k.by}>
                    {KEEPS[k.by] ?? k.by}
                    <strong className="t--nowrap">{k.percent}% came back</strong>
                  </li>
                ))}
              </ul>
            </Stack>
            {two && one && two.percent > one.percent ? (
              <Stack gap={12} as="section">
                <Title>So try this</Title>
                <P>
                  Offer a second coffee with the first bag: a set of two small bags. People who taste two
                  kinds in the first month stay{" "}
                  {two.percent >= one.percent * 1.8 ? "twice as often" : "more often"}.
                </P>
                {manages ? (
                  <span>
                    <ButtonLink look="second" small to={paths.shop(slug, "coffees/sets")}>
                      Make a coffee set
                    </ButtonLink>
                  </span>
                ) : null}
              </Stack>
            ) : (
              <span />
            )}
          </Halves>
        ) : null}
        {c.hasFile ? null : (
          <Muted>
            This is only what was sold on Eight Blocks. With the file of your own store you see everybody who
            buys there, too.
          </Muted>
        )}
        {manages && c.hasFile ? <CustomerAsks shop={slug} /> : null}
      </Stack>
    </ShopPage>
  );
}
