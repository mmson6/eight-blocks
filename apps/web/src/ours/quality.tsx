import type { OurQuality } from "@eightblocks/contracts";
import {
  ButtonLink,
  ChartBox,
  Halves,
  HBars,
  KEEP,
  Muted,
  REST,
  Stack,
  Table,
  Tiles,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { ExcusedDays } from "./excused-days";

/** "3.3 in 100" */
const inHundred = (n: number, of: number): string => `${((n / of) * 100).toFixed(1)} in 100`;

export const qualityTitle = (q: OurQuality): string =>
  q.orders === 0
    ? "No orders yet"
    : q.problems === 0
      ? "Nothing went wrong in 30 days"
      : q.orders < q.rateFrom
        ? `${w.count(q.problems, "problem")} in 30 days`
        : `${Math.round((q.problems / q.orders) * 100) || "Under 1"} problems in 100 orders`;

const minutes = (n: number): string =>
  n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ""}`;

const kindsIn = (kinds: readonly string[]): string =>
  w.sentence(kinds.map((k) => w.problemForUs(k).toLowerCase()).join(", "));

/** "One goal is missed, since Apr 1": how a shop stood last night. */
function scorecardSays(s: OurQuality["shops"][number], today: string): string {
  if (!s.standing) return w.STANDINGS.too_new;
  const says = w.STANDINGS[s.standing];
  return s.since && s.standing !== "good" && s.standing !== "too_new"
    ? `${says}, since ${w.day(s.since, today).replace(/^\w{3}, /, "")}`
    : says;
}

/** Where more than half of our own cost comes from, and whether the plan holds. */
function planWords({ paid: p }: OurQuality): string {
  if (p.bpsOfSales === null) return "";
  const over = p.bpsOfSales > p.planBps;
  const most = p.usMostly[0];
  return `${w.percentShort(p.bpsOfSales)} of the coffee sold so far. The plan allows ${w.percentShort(p.planBps)}.${
    over && most ? ` Look at “${w.problemForUs(most).toLowerCase()}” first.` : ""
  }`;
}

/** Problems, the whole picture (Web 10.24). */
export function QualityPage({
  quality: q,
  answerHours,
}: {
  readonly quality: OurQuality;
  /** What our pages promise. */
  readonly answerHours: number;
}) {
  const since = q.paid.since ? `Since ${w.monthDayYear(q.paid.since)}` : "So far";
  const all = w.count(q.paid.problems, "problem");
  const payers = [
    { name: "We", sub: kindsIn(q.paid.usMostly), value: q.paid.us, color: KEEP },
    { name: "The roasteries", sub: kindsIn(q.paid.shopsMostly), value: q.paid.shops, color: REST },
    { name: "The mail paid us back", sub: "", value: q.paid.carrier, color: REST },
  ];
  return (
    <Stack gap={[36, 56]}>
      <Tiles
        tiles={[
          { name: "Orders in 30 days", value: q.orders },
          {
            name: "Problems",
            value: q.problems,
            sub: q.orders >= q.rateFrom ? inHundred(q.problems, q.orders) : null,
          },
          {
            name: "Solved without a person",
            value: q.problems === 0 ? "None yet" : `${q.byItself} of ${q.problems}`,
          },
          {
            name: "First answer",
            value: q.firstAnswerMinutes === null ? "None yet" : minutes(q.firstAnswerMinutes),
            sub: `Promised: ${w.workingHours(answerHours)}`,
          },
        ]}
      />
      {q.paid.problems === 0 ? null : (
        <Halves>
          <ChartBox
            title="Who paid for them"
            sub={`${since}, ${all}, ${w.usd(q.paid.us + q.paid.shops)}`}
            note={planWords(q)}
          >
            <HBars
              label="Who paid for problems"
              nameWidth={250}
              valueWidth={80}
              rows={payers.map((p) => ({
                name: p.name,
                ...(p.sub ? { sub: p.sub } : {}),
                value: p.value,
                text: w.usd(p.value),
                color: p.color,
              }))}
            />
          </ChartBox>
          <ChartBox title="What went wrong" sub={`${since}, ${all}`}>
            <HBars
              label="Kinds of problems"
              nameWidth={220}
              valueWidth={30}
              rows={q.kinds.map((k, i) => ({
                name: w.problemForUs(k.kind),
                value: k.count,
                text: String(k.count),
                color: i === 0 ? KEEP : REST,
              }))}
            />
          </ChartBox>
        </Halves>
      )}
      <Stack gap={[8, 12]} as="section">
        <Title>By roastery</Title>
        <Table
          caption="Problems by roastery, 30 days"
          columns={[
            { name: "Roastery", width: "20%" },
            { name: "Orders", width: "8%", right: true },
            { name: "Problems", width: "15%" },
            { name: "Mostly", width: "17%" },
            { name: "Taste refunds", width: "11%", right: true },
            { name: "Scorecard", width: "19%" },
            { name: <span className="sr-only">Open</span> },
          ]}
          rows={q.shops.map((s) => {
            // With a few orders the rate jumps, so it is not shown.
            const rate =
              s.orders >= q.rateFrom && s.problems > 0 ? `, ${inHundred(s.problems, s.orders)}` : "";
            const open = (
              <ButtonLink
                key="o"
                look="second"
                small
                to={paths.admin(`roasteries/${s.slug}`)}
                label={`Open ${s.name}`}
              >
                Open
              </ButtonLink>
            );
            const mostly = s.mostly ? w.problemForUs(s.mostly) : "";
            const card = scorecardSays(s, q.until);
            return {
              key: s.slug,
              cells: [s.name, s.orders, `${s.problems}${rate}`, mostly, s.tasteRefunds, card, open],
              phone: {
                title: s.name,
                sub: [
                  w.count(s.orders, "order"),
                  `${w.count(s.problems, "problem")}${rate}`,
                  mostly.toLowerCase(),
                  card.charAt(0).toLowerCase() + card.slice(1),
                ]
                  .filter(Boolean)
                  .join(", "),
                action: open,
              },
            };
          })}
        />
        <Muted>
          Under {q.rateFrom} orders the rate says nothing, so look at the cases. Over 5 in 100 for two months:
          we call.
        </Muted>
      </Stack>
      <ExcusedDays days={q.excused} cities={q.cities} today={q.until} />
    </Stack>
  );
}
