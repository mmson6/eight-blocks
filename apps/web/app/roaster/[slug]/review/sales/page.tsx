import { getSales } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Halves,
  HBars,
  Heat,
  Icon,
  Legend,
  Muted,
  P,
  placeColor,
  Stack,
  Stacked,
  Table,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { ViewLinks } from "../../../../../src/numbers/links";
import { Nothing } from "../../../../../src/numbers/nothing";
import { PlaceMark } from "../../../../../src/numbers/todo";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Sales" };

const SPANS = [
  ["13", "13 weeks"],
  ["26", "26 weeks"],
  ["52", "12 months"],
] as const;
const hour = (h: number): string => `${h % 12 || 12}`;

/** What was sold, by place, coffee, day and hour (Web 15.3). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ weeks?: string }>;
}) {
  const { slug } = await params;
  const asked = (await searchParams).weeks;
  const weeks = SPANS.find(([v]) => v === asked)?.[0] ?? "13";
  const work = await workFor(slug, "review/sales");
  only(seesMoney(work));
  const { page: s } = await askForPage(
    getSales,
    { params: { shop: slug }, query: { weeks } },
    paths.shop(slug, "review/sales", { weeks: asked }),
  );
  if (!s) {
    return (
      <ShopPage work={work} on="Review" tab="review/sales" title="What you sold, week by week">
        <Nothing
          shop={slug}
          text="Sales show here from the first week you tell us about."
          second={{ to: "review/files/new", button: "Upload a file" }}
        />
      </ShopPage>
    );
  }
  const keys = s.places.map((p) => ({ name: w.placeName(p.place), color: placeColor[p.place] }));
  const has = new Set(s.places.map((p) => p.place));
  const before = s.rows.every((r) => r.before !== null) ? s.rows.map((r) => r.before ?? 0) : null;
  const step = s.rows.length > 26 ? 6 : s.rows.length > 13 ? 4 : 2;
  const { hours } = s;
  const day = (n: number) => w.weekdayShort(n);
  return (
    <ShopPage
      work={work}
      on="Review"
      tab="review/sales"
      title={s.title}
      sub={`${w.monthDay(s.from)} to ${w.monthDay(s.until)}, ${s.until.slice(0, 4)}, ${s.places.length === 1 ? "one place" : `all ${w.numberWord(s.places.length)} places together`}`}
      actions={
        <>
          {leads(work) ? (
            <ButtonLink look="second" small to={paths.shop(slug, "review/note", { back: "sales" })}>
              Add a note
            </ButtonLink>
          ) : null}
          <a className="btn btn--second btn--small" href={paths.shop(slug, "review/sales/csv", { weeks })}>
            <Icon name="down" size={18} />
            CSV
          </a>
        </>
      }
    >
      <Stack gap={[44, 72]}>
        <Stack gap={[18, 22]}>
          <ViewLinks
            label="How long"
            views={SPANS.map(([v, label]) => ({
              label,
              to: paths.shop(slug, "review/sales", { weeks: v }),
              on: v === weeks,
              off: v !== "13" && s.known <= Number(SPANS[SPANS.findIndex((x) => x[0] === v) - 1]?.[0] ?? 0),
            }))}
          />
          <ChartBox
            title="Sales each week, by place"
            sub={before ? "The line is the same week a year before" : undefined}
            legend={
              <Legend
                items={[
                  ...keys,
                  ...(before ? [{ name: "A year before", color: "#1E2226", line: true }] : []),
                ]}
              />
            }
            table={
              <Table
                caption="Sales each week"
                columns={[
                  { name: "Week", width: "24%" },
                  ...keys.map((k) => ({ name: k.name, right: true })),
                  { name: "All", right: true },
                ]}
                rows={[...s.rows].reverse().map((r) => ({
                  key: r.from,
                  cells: [
                    w.weekName(r.from, r.until),
                    ...r.places.filter((p) => has.has(p.place)).map((p) => w.whole(p.cents)),
                    `${r.complete ? "" : "At least "}${w.whole(r.cents)}`,
                  ],
                }))}
              />
            }
          >
            <Stacked
              label="Sales each week by place"
              unit="dollars"
              height={340}
              keys={keys}
              before={before}
              data={s.rows.map((r, i) => ({
                parts: r.places.filter((p) => has.has(p.place)).map((p) => p.cents),
                label: i % step === 0 ? w.monthDay(r.from) : "",
                name: w.weekName(r.from, r.until),
              }))}
              marks={s.marks.flatMap((m) => {
                const at = s.rows.findIndex((r) => m.on >= r.from && m.on <= r.until);
                return at < 0 ? [] : [{ at, text: m.body }];
              })}
            />
          </ChartBox>
        </Stack>
        <Stack gap={[10, 16]} as="section">
          <Title>Where it was sold</Title>
          <Table
            caption="Sales by place"
            columns={[
              { name: "Where", width: "24%" },
              { name: "Sales", right: true },
              { name: "Share", right: true },
              { name: "Bags", right: true },
              { name: "Left after bag costs", right: true },
              { name: "Against last year", right: true },
            ]}
            rows={s.places.map((p) => {
              const bags =
                p.place === "wholesale"
                  ? `${p.bags} of ${s.wholesaleBagLb} lb`
                  : p.bags.toLocaleString("en-US");
              const change =
                p.changePercent === null
                  ? p.before === 0
                    ? "New"
                    : "No numbers yet"
                  : p.changePercent === 0
                    ? "Same"
                    : `${p.changePercent > 0 ? "+" : "−"}${Math.abs(p.changePercent)}%`;
              const mark = (
                <PlaceMark key="placemark" color={placeColor[p.place]}>
                  {w.placeName(p.place)}
                </PlaceMark>
              );
              return {
                key: p.place,
                cells: [
                  mark,
                  w.whole(p.cents),
                  `${Math.round(p.shareBps / 100)}%`,
                  bags,
                  `${w.whole(p.left)}, ${Math.round(p.leftBps / 100)}%`,
                  change,
                ],
                phone: {
                  title: mark,
                  sub: `${p.place === "wholesale" ? `${p.bags} bags of ${s.wholesaleBagLb} lb` : w.count(p.bags, "bag")}, left ${w.whole(p.left)}`,
                  value: w.whole(p.cents),
                  under: change,
                },
              };
            })}
          />
        </Stack>
        <Halves>
          {hours ? (
            <ChartBox
              title={
                hours.strongest.length === 2 && hours.strongestShare >= 0.45
                  ? `${w.list([...hours.strongest].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(w.weekdayLong))} carry the counter`
                  : "When the counter is busy"
              }
              sub="Bags sold over the counter in each hour, average of 8 weeks. From your register’s files"
              note={
                hours.twoPeople
                  ? `Two people at the counter from ${hour(hours.twoPeople.from)} to ${hour(hours.twoPeople.until)} on ${w.weekdayLong(hours.twoPeople.weekday)}s${hours.quietest !== null && hours.quietest !== hours.twoPeople.weekday ? `, one is enough on ${w.weekdayLong(hours.quietest)}s` : ""}.`
                  : undefined
              }
            >
              <Heat
                label="Bags in each hour"
                center
                min={0}
                height={40}
                nameWidth={[44, 70]}
                columns={hours.hours.map(
                  (h) => `${hour(h)}${h === hours.hours[0] || h === 12 ? (h < 12 ? " am" : " pm") : ""}`,
                )}
                rows={hours.rows.map((r) => ({
                  name: day(r.weekday),
                  cells: r.bags.map((b, i) => ({
                    value: b,
                    text: String(b),
                    tip: `${w.count(b, "bag")}, ${hour(hours.hours[i] ?? 0)}:00 to ${hour((hours.hours[i] ?? 0) + 1)}:00`,
                  })),
                }))}
              />
            </ChartBox>
          ) : (
            <Stack gap={8} as="section">
              <Title>Days and hours</Title>
              <P>
                They show here when your register’s file comes with the time of each sale. One number for a
                week does not know them, and we do not draw a guess.
              </P>
            </Stack>
          )}
          {s.coffees ? (
            <Stack gap={[12, 16]} as="section">
              <Title>Coffee by coffee</Title>
              <HBars
                label="Dollars a week for each coffee"
                nameWidth={190}
                valueWidth={70}
                rows={s.coffees.map((c) => ({
                  name: c.name,
                  value: c.cents,
                  text: w.whole(c.cents),
                  to: paths.shop(slug, `review/coffees/${c.id}`),
                }))}
              />
              <Muted size={14}>Dollars a week, average of 8 weeks. Open a coffee to see it on its own.</Muted>
            </Stack>
          ) : (
            <Stack gap={8} as="section">
              <Title>Coffee by coffee</Title>
              <P>
                One number for a place does not say which coffees were in it. With the file you see each one
                here.
              </P>
            </Stack>
          )}
        </Halves>
      </Stack>
    </ShopPage>
  );
}
