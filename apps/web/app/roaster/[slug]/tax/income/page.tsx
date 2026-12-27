import { getIncomeTax } from "@eightblocks/contracts";
import {
  Facts,
  Halves,
  Meter,
  Muted,
  P,
  Row,
  Stack,
  State,
  Table,
  Text,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { MovedIt, PaidPart, TaxShare } from "../../../../../src/numbers/income-tax";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Income tax" };

/** So many days before it is due somebody may have paid it. */
const PAY_FROM_DAYS = 45;
const daysUntil = (on: string, today: string) =>
  Math.round((Date.parse(on) - Date.parse(today)) / 86_400_000);

/** A part of what was kept, moved to a second account every week (Web 17.7). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "tax/income");
  only(seesMoney(work));
  const p = await askForPage(getIncomeTax, { params: { shop: slug } }, paths.shop(slug, "tax/income"));
  const changes = leads(work);
  const percent = p.bps === null ? null : w.percent(p.bps);
  return (
    <ShopPage
      work={work}
      on="Tax"
      tab="tax/income"
      title={p.title}
      sub={
        percent === null
          ? "Nobody takes tax out of your pay when the business is yours."
          : `${percent} of what you kept. It belongs to the tax office, not to you.`
      }
    >
      <Stack gap={[40, 60]}>
        <Halves>
          {p.bps === null ? (
            <Stack gap={14}>
              <Title>Choose a part</Title>
              <P>
                Then this page says every Monday how much to move to a second account. On the day the payment
                is due, the money is there.
              </P>
              {changes ? <TaxShare shop={slug} bps={null} /> : null}
            </Stack>
          ) : p.next ? (
            <Stack gap={[14, 18]}>
              <Stack gap={2}>
                <Title>Ready for {w.monthDay(p.next.dueOn)}</Title>
                <Muted>What you put aside since {w.monthDay(p.next.from)}, of what you will need</Muted>
              </Stack>
              <Meter
                value={p.next.aside}
                max={p.next.needed}
                height={20}
                label={`${w.whole(p.next.aside)} put aside of about ${w.whole(p.next.needed)}`}
              />
              <Row between gap={16} wrap>
                <Text strong size={15}>
                  {w.whole(p.next.aside)} put aside
                </Text>
                <Muted>about {w.whole(p.next.needed)} needed</Muted>
              </Row>
              {changes && p.aside !== null && p.aside > 0 ? (
                <MovedIt shop={slug} cents={p.aside} movedOn={p.movedOn} today={p.today} />
              ) : null}
              <Muted>
                A second account at the same bank is enough. Move the money there and leave it alone.
              </Muted>
            </Stack>
          ) : null}
          <Stack gap={12}>
            <Title>How we get to it</Title>
            <Facts
              rows={[
                ["Kept last week", p.kept === null ? "A number is missing" : w.whole(p.kept)],
                ["The part you chose", percent ?? "Not yet"],
                ["To put aside", p.aside === null ? "Not known yet" : w.whole(p.aside)],
              ]}
            />
            {p.bps !== null ? (
              <>
                <Muted>
                  For federal and state tax together. Change it when your year changes, and ask your
                  accountant for the number.
                </Muted>
                {changes ? <TaxShare key={p.bps} shop={slug} bps={p.bps} /> : null}
              </>
            ) : null}
          </Stack>
        </Halves>
        {p.parts.length > 0 ? (
          <Stack gap={[8, 12]} as="section">
            <Title>Four payments a year</Title>
            <Table
              caption="Four payments a year"
              columns={[
                { name: "Due", width: "24%" },
                { name: "For", width: "32%" },
                { name: "About", right: true },
                { name: <span className="sr-only">Paid</span>, right: true },
              ]}
              rows={p.parts.map((x) => {
                const time = w.periodShort(x.from, x.until);
                const amount = x.cents === null ? "" : w.whole(x.cents);
                const state = x.paidOn ? (
                  <State key="paid" tone="good">
                    Paid {w.monthDay(x.paidOn)}
                  </State>
                ) : changes && daysUntil(x.dueOn, p.today) <= PAY_FROM_DAYS ? (
                  <PaidPart key="pay" shop={slug} dueOn={x.dueOn} cents={x.cents} today={p.today} />
                ) : x.isNext ? (
                  <State key="grows">Growing</State>
                ) : null;
                return {
                  key: x.dueOn,
                  cells: [w.monthDayYear(x.dueOn), time, amount || "Shown when the time comes", state],
                  phone: {
                    title: w.monthDayYear(x.dueOn),
                    sub: time,
                    value: amount,
                    ...(state ? { action: state } : {}),
                  },
                };
              })}
            />
            <Muted size={16}>
              The tax office wants four payments a year from anyone who will owe $1,000 or more.
            </Muted>
          </Stack>
        ) : null}
        <Halves>
          <Stack gap={12}>
            <Title>The safe amount</Title>
            <P>
              You avoid a penalty if you pay 90% of this year’s tax, or 100% of last year’s. If you earned
              more than $150,000 last year, it is 110% of last year’s.
            </P>
          </Stack>
          <Stack gap={12}>
            <Title>Not in here</Title>
            <P>
              This is arithmetic, not advice. A new roaster, a baby, or a second job changes the sum. Ask your
              accountant in June and in November.
            </P>
            <Row>
              <TextLink to={paths.shop(slug, "tax/year")}>Send them the numbers</TextLink>
            </Row>
          </Stack>
        </Halves>
      </Stack>
    </ShopPage>
  );
}
