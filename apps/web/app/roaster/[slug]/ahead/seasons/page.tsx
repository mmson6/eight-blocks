import { getSeasons, getTeam } from "@eightblocks/contracts";
import { SEASON_NOTICE_DAYS } from "@eightblocks/core/live";
import { ChartBox, Columns, Halves, P, Stack, Table, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { Nothing } from "../../../../../src/numbers/nothing";
import { SeasonSteps } from "../../../../../src/numbers/season-steps";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";
import { AlertToggles } from "../../../../../src/team/alert-toggles";

export const metadata: Metadata = { title: "Seasons" };

/** What last year looked like, and what to get ready for this one (Web 16.13). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "ahead/seasons");
  only(work.can.numbers);
  const here = paths.shop(slug, "ahead/seasons");
  const [p, team] = await Promise.all([
    askForPage(getSeasons, { params: { shop: slug } }, here),
    // One of us who looks is on no team, and has nothing to be reminded of.
    work.lookingUntil ? null : askForPage(getTeam, { params: { shop: slug } }, here),
  ]);
  if (!p.ready) {
    return (
      <ShopPage work={work} on="Plan ahead" tab="ahead/seasons" title="After a year you see your seasons">
        <Nothing
          shop={slug}
          text={`${
            p.months === 0 ? "" : `We know ${w.count(p.months, "month")} so far. `
          }With last year’s orders as a file you see them today: which months sell more, and when to get ready for them.`}
          to="review/files/new"
          button="Upload a file"
        />
      </ShopPage>
    );
  }
  const best = p.months.reduce((a, m) => (m.bags > a.bags ? m : a));
  const over = Math.round((best.bags / p.average - 1) * 100);
  const summer = p.summerPercent;
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      tab="ahead/seasons"
      title={p.title}
      sub="What last year looked like, and what to get ready for this one"
    >
      <Stack gap={[44, 68]}>
        <ChartBox
          title={`Bags sold in each month of ${p.year}`}
          sub="The dashed line is an average month"
          note="One year can be luck, so the forecast counts only half of each month’s difference."
          table={
            <Table
              caption={`Bags sold in each month of ${p.year}`}
              columns={[
                { name: "Month", width: "40%" },
                { name: "Bags", right: true },
                { name: "Against an average month", right: true },
              ]}
              rows={p.months.map((m) => {
                const than = Math.round((m.bags / p.average - 1) * 100);
                return {
                  key: m.month,
                  cells: [
                    w.monthName(`${m.month}-01`),
                    m.bags.toLocaleString("en-US"),
                    `${than > 0 ? "+" : than < 0 ? "−" : ""}${Math.abs(than)}%`,
                  ],
                };
              })}
            />
          }
        >
          <Columns
            label={`Bags sold in each month of ${p.year}`}
            unit="count"
            height={300}
            left={46}
            data={p.months.map((m) => ({
              value: m.bags,
              label: w.monthDay(`${m.month}-01`).split(" ")[0] ?? "",
              name: w.monthName(`${m.month}-01`),
              text: w.count(m.bags, "bag"),
              strong: m.bags > p.average * 1.1,
              ...(m === best ? { over: `+${over}%` } : {}),
            }))}
            goal={{ value: p.average, label: `Average month, ${p.average.toLocaleString("en-US")} bags` }}
          />
        </ChartBox>
        <Stack gap={[6, 12]} as="section">
          <Title>What to do before December, and when</Title>
          <SeasonSteps shop={slug} steps={p.steps} opens={work.can.manager ? "all" : "books"} />
        </Stack>
        <Halves>
          <Stack gap={12}>
            <Title>{summer < -4 ? "And the quiet months" : "And the summer"}</Title>
            <P>
              {summer < -4
                ? `June to August sold ${Math.abs(summer)}% less than an average month. It is a good time for your own holiday, for repairs, and for finding a new café.`
                : summer > 4
                  ? `June to August sold ${summer}% more than an average month. Your quiet time is another one, so plan your own holiday by the chart.`
                  : "June to August sold about as much as an average month."}
            </P>
          </Stack>
          {team && "season_dates" in team.alerts ? (
            <Stack gap={12}>
              <Title>Remind me</Title>
              <div className="lined-toggle">
                <AlertToggles
                  shop={slug}
                  alerts={team.alerts}
                  choices={[
                    {
                      topic: "season_dates",
                      name: `Tell me ${w.span(SEASON_NOTICE_DAYS)} before each date`,
                      sub: "In the Monday review, not as an extra email",
                    },
                  ]}
                />
              </div>
            </Stack>
          ) : null}
        </Halves>
      </Stack>
    </ShopPage>
  );
}
