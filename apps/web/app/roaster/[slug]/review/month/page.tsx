import { getMonth, listReaders } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Facts,
  Halves,
  Icon,
  Inline,
  Muted,
  Note,
  Stack,
  Table,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { MonthNotes } from "../../../../../src/numbers/month-notes";
import { monthRows } from "../../../../../src/numbers/month-rows";
import { Nothing } from "../../../../../src/numbers/nothing";
import { Share } from "../../../../../src/numbers/share";
import { Turn } from "../../../../../src/numbers/turn";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "The month" };

/** A month against the same one a year before, and two notes that come back (Web 15.2). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ month?: string; send?: string }>;
}) {
  const { slug } = await params;
  const { month, send } = await searchParams;
  const work = await workFor(slug, "review/month");
  only(work.can.numbers);
  const here = paths.shop(slug, "review/month", { month });
  const asked = month && /^\d{4}-\d\d$/.test(month) ? { month } : {};
  const { page: m } = await askForPage(getMonth, { params: { shop: slug }, query: asked }, here);
  if (!m) {
    return (
      <ShopPage work={work} on="Review" tab="review/month" title="The month">
        <Nothing
          shop={slug}
          text="A month shows here once it is over and has numbers from its first day on."
        />
      </ShopPage>
    );
  }
  const people = work.can.manager
    ? (await askForPage(listReaders, { params: { shop: slug } }, here)).people
    : [];
  const name = w.monthName(`${m.month}-01`);
  const year = m.month.slice(0, 4);
  const yearBefore = String(Number(year) - 1);
  const { now, before } = m;
  const rows = monthRows(m);
  const at = (to: string | null) => (to === null ? null : paths.shop(slug, "review/month", { month: to }));
  const keptMore = before && before.kept > 0 ? Math.round((now.kept / before.kept - 1) * 100) : null;
  const soldMore = before && before.sales > 0 ? Math.round((now.sales / before.sales - 1) * 100) : null;
  return (
    <ShopPage
      work={work}
      on="Review"
      tab="review/month"
      title={m.title}
      sub={m.isBest ? `It is your best ${name} so far` : `${name} ${year}`}
      actions={
        <>
          <Turn way="back" label="The month before" to={at(m.older)} />
          <Turn way="next" label="The month after" to={at(m.newer)} />
          <ButtonLink look="second" small to={paths.shop(slug, "review/month/print", { month: m.month })}>
            <Icon name="down" size={18} />
            PDF
          </ButtonLink>
          <Share shop={slug} what="month" of={m.month} people={people} open={send === "1"} />
        </>
      }
    >
      <Stack gap={[44, 72]}>
        {m.complete ? null : (
          <Note kind="look" title={`${name} is not complete`}>
            <span>A week in it has no number for one of your places, so the real numbers are higher.</span>
          </Note>
        )}
        <ChartBox
          title="Kept, month by month"
          sub={
            before
              ? `${w.sentence(w.numberWord(m.bars.length))} months. This ${name} and last ${name} in blue`
              : `${w.count(m.bars.length, "month")} so far`
          }
          table={
            <Table
              caption="Each month"
              columns={[
                { name: "Month", width: "34%" },
                { name: "Sales", right: true },
                { name: "Kept", right: true },
                { name: "Of sales", right: true },
              ]}
              rows={[...m.bars].reverse().map((b) => ({
                key: b.month,
                cells: [
                  `${w.monthName(`${b.month}-01`)} ${b.month.slice(0, 4)}`,
                  w.whole(b.sales),
                  w.whole(b.kept),
                  `${Math.round(b.keptBps / 100)}%`,
                ],
              }))}
            />
          }
        >
          <Columns
            label="What was kept in each month"
            unit="dollars"
            height={300}
            data={m.bars.map((b) => ({
              value: b.kept,
              label: w.monthName(`${b.month}-01`).slice(0, 3),
              name: `${w.monthName(`${b.month}-01`)} ${b.month.slice(0, 4)}`,
              text: w.whole(b.kept),
              strong: b.isSame,
              ...(b.isSame ? { over: w.whole(b.kept) } : {}),
            }))}
          />
        </ChartBox>
        <Stack gap={[12, 18]} as="section">
          <Title>{before ? `This ${name} and last ${name}` : `${name} in numbers`}</Title>
          <Table
            caption={`${name} ${year} and ${name} ${yearBefore}`}
            columns={[
              { name: "", width: "34%" },
              { name: `${name} ${year}`, right: true },
              ...(before
                ? [
                    { name: `${name} ${yearBefore}`, right: true },
                    { name: "Change", right: true },
                  ]
                : []),
            ]}
            rows={rows.map((r) => ({
              key: r.title,
              cells: [r.title, r.now, ...(before ? [r.before, r.change] : [])],
              phone: {
                title: r.title,
                ...(before ? { sub: `${r.before} a year before`, under: r.change } : {}),
                value: r.now,
              },
            }))}
          />
          {keptMore !== null && soldMore !== null && soldMore > 0 && keptMore > soldMore ? (
            <Muted size={16}>
              Sales grew by {soldMore}%, and what you kept grew by {keptMore}%. The rent did not grow with
              them.
            </Muted>
          ) : null}
        </Stack>
        <Halves>
          <Stack gap={14} as="section">
            <Title>Look back</Title>
            {m.noteBefore ? (
              <Note title={`Your notes from ${w.monthName(`${m.noteBefore.month}-01`)}. Did it work?`}>
                {m.noteBefore.wentWell ? <span>Went well: {m.noteBefore.wentWell}</span> : null}
                {m.noteBefore.toChange ? <span>To change: {m.noteBefore.toChange}</span> : null}
              </Note>
            ) : null}
            <MonthNotes
              key={m.month}
              shop={slug}
              month={m.month}
              wentWell={m.note.wentWell}
              toChange={m.note.toChange}
              mayWrite={work.can.manager}
              backOn={m.comesBackOn}
            />
          </Stack>
          <Stack gap={14} as="section">
            <Title>Look ahead</Title>
            <Facts
              rows={[
                m.running && [
                  `${w.monthName(`${m.running.month}-01`)} so far`,
                  `${w.whole(m.running.cents)} sold in ${w.count(m.running.days, "day")}`,
                ],
                m.goal !== null && [
                  `Your goal, for ${m.goalDays} days`,
                  <Inline key="goal" to={paths.shop(slug, "review/goal")}>
                    {w.whole(m.goal)} kept
                  </Inline>,
                ],
                [
                  "Big payments",
                  <Inline key="cash" to={paths.shop(slug, "ahead/cash")}>
                    Green, rent, sales tax
                  </Inline>,
                ],
              ]}
            />
            <Muted>
              We bring your two notes back on {w.monthDay(m.comesBackOn)}, next to the numbers of the month
              after this one.
            </Muted>
          </Stack>
        </Halves>
      </Stack>
    </ShopPage>
  );
}
