import { type BankPlan, getCash } from "@hereabouts/contracts";
import {
  ButtonLink,
  ChartBox,
  Facts,
  Halves,
  KEEP,
  Muted,
  Note,
  P,
  Row,
  Stack,
  State,
  Table,
  TimeLines,
  Title,
} from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { FirstBalance, PayLater, UpdateBalance } from "../../../../../src/numbers/balance-form";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Will the money be enough?" };

const later = (on: string, days: number) =>
  new Date(Date.parse(on) + days * 86_400_000).toISOString().slice(0, 10);
const small = (word: string) =>
  /^[A-Z][a-z]/.test(word) ? word.charAt(0).toLowerCase() + word.slice(1) : word;
const sum = (some: readonly { readonly cents: number }[]) => some.reduce((n, i) => n + i.cents, 0);

function BankChart({
  plan,
  floor,
  today,
}: {
  readonly plan: BankPlan;
  readonly floor: number;
  readonly today: string;
}) {
  const lowest = plan.days.findIndex((d) => d.on === plan.lowest.on);
  const isTight = plan.lowest.balance < floor;
  const blocks = Array.from({ length: Math.ceil(plan.days.length / 7) }, (_, i) => {
    const from = later(today, 7 * i);
    const until = later(from, 6);
    const items = plan.items.filter((x) => x.on >= from && x.on <= until);
    return {
      from,
      comes: sum(items.filter((x) => x.cents > 0)),
      goes: sum(items.filter((x) => x.cents < 0)),
      end: plan.days.findLast((d) => d.on <= until)?.balance ?? null,
    };
  });
  return (
    <ChartBox
      title={
        isTight
          ? plan.lowest.balance < 0
            ? `On ${w.monthDay(plan.lowest.on)} ${w.whole(-plan.lowest.balance)} is missing`
            : `On ${w.monthDay(plan.lowest.on)} only ${w.whole(plan.lowest.balance)} is left`
          : `${w.whole(plan.lowest.balance)} is left on the lowest day`
      }
      sub="Money in the bank at the end of each day"
      table={
        <Table
          caption="The bank, week by week"
          columns={[
            { name: "Week from", width: "28%" },
            { name: "Comes in", right: true },
            { name: "Goes out", right: true },
            { name: "At the end", right: true },
          ]}
          rows={blocks.map((b) => ({
            key: b.from,
            cells: [
              w.monthDay(b.from),
              w.whole(b.comes),
              w.whole(b.goes),
              b.end === null ? "" : w.whole(b.end),
            ],
          }))}
        />
      }
    >
      <TimeLines
        label={`Money in the bank, day by day until ${w.monthDay(plan.days.at(-1)?.on ?? today)}`}
        height={320}
        unit="dollars"
        left={62}
        area
        stepLine
        names={plan.days.map((d) => w.day(d.on, today))}
        words={plan.days.map((d, i) => (i === 0 || /-(01|15)$/.test(d.on) ? w.monthDay(d.on) : ""))}
        series={[{ name: "In the bank", color: KEEP, points: plan.days.map((d) => d.balance) }]}
        floor={{ value: floor, label: `Never less than ${w.whole(floor)}`, end: true }}
        {...(lowest >= 0
          ? {
              point: {
                at: lowest,
                value: plan.lowest.balance,
                lines: [
                  w.whole(plan.lowest.balance),
                  `${
                    isTight && plan.because.length > 0
                      ? w.sentence(w.list(plan.because.map(small)))
                      : "Lowest day"
                  }, ${w.monthDay(plan.lowest.on)}`,
                ],
              },
            }
          : {})}
      />
    </ChartBox>
  );
}

/** The bank, day by day (Web 16.11). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ pay?: string }>;
}) {
  const { slug } = await params;
  const { pay } = await searchParams;
  const work = await workFor(slug, "ahead/cash");
  only(seesMoney(work));
  const p = await askForPage(getCash, { params: { shop: slug } }, paths.shop(slug, "ahead/cash"));
  if (!p.ready) {
    return (
      <ShopPage
        work={work}
        on="Plan ahead"
        tab="ahead/cash"
        title="Will the money be enough?"
        sub="The next ten weeks, with rent, wages, green, taxes, and your own pay"
      >
        <Stack gap={24}>
          <P style={{ maxWidth: 640 }}>
            It starts with one number: what is in the bank today. From it, from your regular costs, and from
            what you usually sell, we work out each of the next days. We never connect to your bank.
          </P>
          {leads(work) ? (
            <FirstBalance shop={slug} floor={p.floor} />
          ) : (
            <Muted>Nobody has typed the balance yet. The owner or a manager can do it here.</Muted>
          )}
        </Stack>
      </ShopPage>
    );
  }
  const isLater = pay === "later" && p.easier !== null;
  const plan = isLater && p.easier ? p.easier.plan : p.now;
  const isTight = p.now.lowest.balance < p.floor;
  const soon = plan.items.filter((i) => i.on <= later(p.today, 20));
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      tab="ahead/cash"
      title={plan.title}
      sub={`The next ${w.numberWord(p.weeks)} weeks, with rent, wages, green, taxes, and your own pay`}
    >
      <Stack gap={[40, 64]}>
        {p.isOld ? (
          <Note title={`This starts from ${w.monthDay(p.balance.on)}`}>
            <span>
              The balance is more than two weeks old. Type a new one, and every day here is right again.
            </span>
          </Note>
        ) : null}
        <BankChart plan={plan} floor={p.floor} today={p.today} />
        <Halves>
          {p.easier || isTight ? (
            <Stack gap={12}>
              <Title>Make {w.monthDay(p.now.lowest.on)} easier</Title>
              {p.easier ? (
                <>
                  <PayLater
                    shop={slug}
                    on={isLater}
                    label={`Pay for ${p.easier.what} when it arrives, ${w.monthDay(p.easier.paidOn)}`}
                    sub={`Ask ${p.easier.supplier ?? "your importer"} for “payment on delivery”. Many do that for shops that buy often.`}
                  />
                  <Muted>
                    Or order one bag less, or move your own pay by a week. Switch it on to see what changes.
                  </Muted>
                </>
              ) : (
                <P>
                  Order one bag less, move your own pay by a week, or ask who you pay on that day for a week
                  more. A short call before the day is better than a letter after it.
                </P>
              )}
            </Stack>
          ) : null}
          <Stack gap={12}>
            <Title>Sure and expected</Title>
            <P>
              Rent, wages, and payouts on their way are sure. Next week’s sales are a guess from the last 8
              weeks. The further out, the more is a guess.
            </P>
            <Facts
              rows={[
                [
                  p.balance.on === p.today
                    ? "In the bank today"
                    : `In the bank on ${w.monthDay(p.balance.on)}`,
                  `${w.whole(p.balance.cents)}, typed by ${w.firstName(p.balance.by)}`,
                ],
                [`On ${w.monthDay(p.until)}`, w.whole(plan.end)],
              ]}
            />
            {leads(work) ? (
              <Row>
                <UpdateBalance shop={slug} cents={p.balance.cents} floor={p.floor} />
              </Row>
            ) : null}
          </Stack>
        </Halves>
        <Stack gap={[8, 12]} as="section">
          <Title>The next three weeks</Title>
          <Table
            caption="What comes in and goes out in the next three weeks"
            columns={[
              { name: "When", width: "16%" },
              { name: "What", width: "38%" },
              { name: "How sure" },
              { name: "Comes in", right: true },
              { name: "Goes out", right: true },
            ]}
            rows={soon.map((i, n) => {
              const sure = i.sure ? "Sure" : "Expected";
              return {
                key: `${i.on} ${i.label} ${n}`,
                cells: [
                  w.day(i.on, work.today),
                  i.label,
                  <State key="sure" {...(i.sure ? { tone: "good" as const } : {})}>
                    {sure}
                  </State>,
                  i.cents > 0 ? w.whole(i.cents) : "",
                  i.cents < 0 ? w.whole(-i.cents) : "",
                ],
                phone: {
                  title: i.label,
                  sub: `${w.day(i.on, work.today)}, ${sure.toLowerCase()}`,
                  value: `${i.cents > 0 ? "+" : ""}${w.whole(i.cents)}`,
                },
              };
            })}
          />
          {leads(work) ? (
            <Row>
              <ButtonLink look="second" small to={paths.shop(slug, "costs/add")}>
                Add a payment
              </ButtonLink>
            </Row>
          ) : null}
        </Stack>
      </Stack>
    </ShopPage>
  );
}
