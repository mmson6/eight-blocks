import { getWeekSoFar, type WeekSoFar } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Figure,
  Line,
  Lines,
  Muted,
  Note,
  placeColor,
  Stack,
  Table,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { PlaceMark } from "../../../../../src/numbers/todo";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "This week so far" };

const PLACE = {
  counter: { name: "Counter", color: placeColor.counter },
  eightblocks: { name: "Eight Blocks", color: placeColor.eightblocks },
  website: { name: "Your website", color: placeColor.website },
  wholesale: { name: "Wholesale", color: placeColor.wholesale },
} as const;
const whole = (cents: number): string => w.whole(cents);

/** What was sold since Monday (roasters 6.1). The review of a whole week comes when all numbers are in. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "review/now";
  const work = await workFor(slug, here);
  only(seesMoney(work));
  const p = await askForPage(getWeekSoFar, { params: { shop: slug } }, paths.shop(slug, here));
  const { today, timeZone } = work;
  const trouble =
    p.trouble && w.sourceTrouble(p.trouble.source, p.trouble.why, { at: p.trouble.since, timeZone, today });
  return (
    <ShopPage
      work={work}
      on="Review"
      tab={here}
      title="Sold since Monday"
      sub={`Until ${w.longDay(p.today)}. The whole week comes on Monday morning.`}
    >
      <Stack gap={[32, 48]}>
        <Stack gap={6}>
          <Figure size={[56, 84]}>{whole(p.cents)}</Figure>
          {p.more === null ? null : (
            <Text as="p" size={18}>
              {p.more === 0
                ? `As much as last ${w.weekdayName(p.today)} at this time`
                : `${whole(Math.abs(p.more))} ${p.more > 0 ? "more" : "less"} than last ${w.weekdayName(p.today)} at this time`}
            </Text>
          )}
        </Stack>
        {trouble ? (
          <Note kind="look" title={trouble.title} live={false}>
            <span>{trouble.text}</span>
            {leads(work) ? (
              <div className="note__act">
                <ButtonLink look="second" small to={paths.shop(slug, "review/sources")}>
                  Where your numbers come from
                </ButtonLink>
              </div>
            ) : null}
          </Note>
        ) : null}
        <Days p={p} />
        <Places p={p} timeZone={work.timeZone} />
        <Next p={p} slug={slug} />
      </Stack>
    </ShopPage>
  );
}

const Days = ({ p }: { readonly p: WeekSoFar }) => (
  <ChartBox
    title="Day by day"
    sub="The light column is the same day of the week before."
    table={
      <Table
        caption="Sold on each day"
        columns={[{ name: "Day" }, { name: "This week", right: true }, { name: "Last week", right: true }]}
        rows={p.days.map((d) => ({
          key: d.on,
          cells: [w.day(d.on, p.today), d.cents === null ? "" : whole(d.cents), whole(d.before)],
        }))}
      />
    }
  >
    <Columns
      label="Sold on each day of this week"
      unit="dollars"
      height={220}
      data={p.days.map((d) => ({
        value: (d.cents ?? 0) / 100,
        beside: d.before / 100,
        label: w.weekdayName(d.on).slice(0, 3),
        name: w.longDay(d.on),
        text:
          d.cents === null
            ? `Still to come. Last week ${whole(d.before)}`
            : `${whole(d.cents)}, last week ${whole(d.before)}`,
        strong: d.on === p.today,
        ...(d.on === p.today && d.cents !== null ? { over: whole(d.cents) } : {}),
      }))}
    />
  </ChartBox>
);

const Places = ({ p, timeZone }: { readonly p: WeekSoFar; readonly timeZone: string }) => (
  <Stack gap={12} as="section">
    <Title>Where it was sold</Title>
    <Table
      caption="Where it was sold"
      columns={[{ name: "Place" }, { name: "Since Monday", right: true }]}
      rows={[
        ...p.places.map((x) => ({
          key: x.place,
          cells: [
            <PlaceMark key="place" color={PLACE[x.place].color}>
              {PLACE[x.place].name}
            </PlaceMark>,
            x.cents === null ? "Comes on Monday" : whole(x.cents),
          ],
        })),
        ...(p.drinks === null
          ? []
          : [{ key: "drinks", cells: ["Drinks and food, not in the sum above", whole(p.drinks)] }]),
      ]}
    />
    {p.asOf ? (
      <Muted as="p">
        Your register and your website count as of {w.dayAndTime(p.asOf, timeZone, p.today)}.
      </Muted>
    ) : null}
  </Stack>
);

/** One line for everything else that somebody asks at this moment. */
function Next({ p, slug }: { readonly p: WeekSoFar; readonly slug: string }) {
  const to = (page: string) => paths.shop(slug, page);
  const lines = [
    p.lastWeek && {
      key: "week",
      title:
        p.lastWeek.kept === null
          ? "Last week is not complete"
          : p.lastWeek.kept < 0
            ? `Last week cost you ${whole(-p.lastWeek.kept)}`
            : `Last week you kept ${whole(p.lastWeek.kept)}`,
      to: to("review"),
    },
    p.payout && {
      key: "payout",
      title: `${w.usd(p.payout.cents)} goes to your bank`,
      sub: w.day(p.payout.on, p.today),
      to: to("payouts"),
    },
    p.lowest && {
      key: "lowest",
      title: `The lowest day of your bank is ${w.day(p.lowest.on, p.today)}`,
      sub: whole(p.lowest.cents),
      to: to("ahead/cash"),
    },
    p.costs && {
      key: "costs",
      title: `Costs in ${w.monthName(`${p.costs.month}-01`)}`,
      sub: `${whole(p.costs.cents)} so far`,
      to: to("costs"),
    },
    p.bags && {
      key: "bags",
      title: "What each bag leaves",
      sub: `From ${w.usd(p.bags.from)} to ${w.usd(p.bags.until)}`,
      to: to("review/bags"),
    },
    p.papers > 0 && {
      key: "papers",
      title: `${w.sentence(w.count(p.papers, "paper"))} ${p.papers === 1 ? "waits" : "wait"} for your yes`,
      to: to("costs"),
    },
  ].filter((x) => x !== null && x !== false);
  if (lines.length === 0) return null;
  return (
    <Lines label="More of your numbers" className="rows--lined">
      {lines.map(({ key, ...line }) => (
        <Line key={key} {...line} />
      ))}
    </Lines>
  );
}
