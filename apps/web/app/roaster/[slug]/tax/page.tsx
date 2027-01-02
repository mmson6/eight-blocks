import { getSalesTax } from "@eightblocks/contracts";
import { CERTIFICATE_YEARS } from "@eightblocks/core/live";
import {
  ButtonLink,
  Facts,
  Halves,
  Icon,
  Muted,
  Note,
  P,
  Row,
  Stack,
  Table,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { Buyers, OrderHere } from "../../../../src/numbers/buyers";
import { TaxEvery } from "../../../../src/numbers/tax-every";
import { TaxGaps } from "../../../../src/numbers/tax-gaps";
import { FILES, type TaxSheet, taxLines } from "../../../../src/numbers/tax-lines";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Sales tax" };

const mondayOf = (day: string): string => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return at.toISOString().slice(0, 10);
};

/** Who files the tax of the orders here, and where the money is. */
function OrdersHere({ p, shop }: { readonly p: TaxSheet; readonly shop: string }) {
  const state = w.stateName(p.state);
  return (
    <Stack gap={10} as="section">
      <Title>And the orders on Eight Blocks?</Title>
      <P style={{ maxWidth: 820 }}>
        {p.filedBy === "eightblocks"
          ? `We file the tax for them, so they are not in this sheet. In ${state} that begins when everything sold here, all shops together, reaches ${w.whole(p.marketplaceFrom)} in twelve months.`
          : `They are in line ${p.form.lines.tookIn ?? 1}. In ${state} the shop files the tax for them until everything sold here, all shops together, reaches ${w.whole(p.marketplaceFrom)} in twelve months.${
              p.here.tax > 0
                ? ` We kept your ${w.usd(p.here.tax)} apart${
                    p.payout
                      ? `, and it left for your bank on ${w.monthDay(p.payout.on)}, before you need it`
                      : " and send it to your bank before you need it"
                  }.`
                : ""
            } From ${w.whole(p.marketplaceFrom)} on we file it, and it leaves your sheet by itself.`}
      </P>
      {p.payout ? (
        <Row>
          <TextLink to={paths.shop(shop, "payouts")}>See the payout</TextLink>
        </Row>
      ) : null}
    </Stack>
  );
}

/** The numbers for the state's form (Web 17.5). We fill in the sheet, the shop files it. */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ from?: string }>;
}) {
  const { slug } = await params;
  const { from } = await searchParams;
  const work = await workFor(slug, "tax");
  only(work.can.numbers);
  const p = await askForPage(
    getSalesTax,
    { params: { shop: slug }, query: from && /^\d{4}-\d\d-\d\d$/.test(from) ? { from } : {} },
    paths.shop(slug, "tax", { from }),
  );
  if (!p.ready) {
    return (
      <ShopPage work={work} on="Tax" tab="tax" title="Sales tax">
        <P style={{ maxWidth: 640 }}>
          We look up the tax rates of a town before its first shop opens here. Yours are not in yet, so we
          cannot fill in a sheet for you. Your sales are safe, and the sheet will be complete from its first
          day.
        </P>
      </ShopPage>
    );
  }
  const changes = work.can.manager;
  const to = (page: string, query: Readonly<Record<string, string>> = {}) => paths.shop(slug, page, query);
  const lines = taxLines(p, work.today);
  const firstGap = p.gaps[0]?.days[0];
  const gap = firstGap && mondayOf(firstGap);
  const late = p.filed?.since ? { ...p, since: p.filed.since } : p.before;
  const changed = late && w.afterFiling(late, late.since);
  // A period that is over and filed says only what was filed. Everything else is about now.
  const isOld = p.filed !== null;
  return (
    <ShopPage
      work={work}
      on="Tax"
      tab="tax"
      title={p.title}
      sub={
        p.isOver
          ? `${w.sentence(w.period(p.from, p.until))}, from the sales you have here`
          : `${w.sentence(w.period(p.from, p.until))}. It is not over, so these numbers still grow`
      }
      actions={
        <ButtonLink look="second" small to={to("tax/print", { from: p.from })}>
          <Icon name="print" size={18} />
          Print or PDF
        </ButtonLink>
      }
    >
      <Stack gap={[36, 56]}>
        {p.filed ? (
          <Note icon="check" title={`Filed on ${w.monthDayYear(p.filed.on)}`}>
            <span>
              {p.filed.paid === null ? "" : `You paid ${w.usd(p.filed.paid)}. `}
              {p.filed.confirmation
                ? `Confirmation number ${p.filed.confirmation}. `
                : "There is no confirmation number yet. It is your proof if a letter comes. "}
              These are the lines as they were that day.
            </span>
            {changes ? (
              <span>
                <ButtonLink look="second" small to={to("tax/filed", { from: p.from })}>
                  {p.filed.confirmation ? "Change it" : "Type the number"}
                </ButtonLink>
              </span>
            ) : null}
          </Note>
        ) : p.isOver && p.gaps.length > 0 ? (
          <Stack gap={14}>
            {p.gaps.map(({ place, days }) => (
              <TaxGaps
                key={place}
                shop={slug}
                place={place}
                days={days}
                week={mondayOf(days[0] ?? p.from)}
                mayChange={changes}
              />
            ))}
          </Stack>
        ) : null}
        {changed ? (
          <Note kind="look" title={changed.title}>
            <span>{changed.text}</span>
          </Note>
        ) : null}
        <Stack gap={[8, 12]} as="section">
          <Title>
            {p.filed
              ? "What you filed"
              : p.isOver
                ? `Type these numbers into ${p.form.site}`
                : "The sheet so far"}
          </Title>
          <Table
            caption={`${p.form.name}, ${w.period(p.from, p.until)}`}
            columns={[
              { name: `Line on ${p.form.name}`, width: "34%" },
              { name: "Amount", right: true },
              { name: "Where it comes from", width: "50%" },
            ]}
            rows={lines.map((l) => ({
              key: l.key,
              cells: [l.name, l.amount, l.from],
              phone: { title: l.name, sub: l.from, value: l.amount },
            }))}
          />
          {p.isOver && !p.filed ? (
            <Row gap={10} wrap>
              <ButtonLink outside to={p.form.url}>
                Open {p.form.site}
                <Icon name="out" size={18} />
              </ButtonLink>
              {changes ? (
                <ButtonLink look="second" to={to("tax/filed", { from: p.from })}>
                  I filed it
                </ButtonLink>
              ) : null}
            </Row>
          ) : null}
          <Muted>
            The form wants whole dollars, so cents are rounded. We fill in the sheet, you file it. We are not
            tax advisers, so let your accountant look at the first one.
          </Muted>
        </Stack>
        {!isOld && (p.sellsWholesale || p.buyers.length + p.business.length > 0) ? (
          <Stack gap={[8, 12]} as="section">
            <Row between wrap gap={12}>
              <Title>Who buys wholesale from you</Title>
              {changes ? (
                <ButtonLink look="second" small to={to("tax/buyer")}>
                  Add one
                </ButtonLink>
              ) : null}
            </Row>
            {p.buyers.length + p.business.length === 0 ? (
              <Note kind="look" title="You sell wholesale, and we do not know to whom">
                <span>
                  Add each café and office. Until then we count all of it as sold on, without tax, and that
                  may be wrong.
                </span>
              </Note>
            ) : (
              <Buyers
                shop={slug}
                name={work.name}
                today={work.today}
                buyers={p.buyers}
                resaleForm={p.form.resale}
                mayChange={changes}
              />
            )}
            <OrderHere shop={slug} business={p.business} lead={changes} />
            <Muted>
              A café sells your coffee on and pays no tax to you, if you hold its resale certificate,{" "}
              {p.form.resale}. Without that paper the state can ask you for the tax, and every{" "}
              {w.numberWord(CERTIFICATE_YEARS)} years it has to be a new one. An office is like a customer at
              your counter: put the tax on its invoice.
            </Muted>
          </Stack>
        ) : null}
        {isOld ? null : (
          <Halves>
            <Stack gap={[12, 14]}>
              <Title>Did you sell mugs, filters, or drinks?</Title>
              <P>
                They are taxed at {w.percent(p.generalRateBps)}
                {p.groceryRates.at(-1) === undefined
                  ? ""
                  : `, not at ${w.percent(p.groceryRates.at(-1) ?? 0)}`}
                , and stand on their own line.{p.townNote ? ` ${p.townNote}` : ""}
              </P>
              {changes ? (
                <Row>
                  <ButtonLink look="second" small to={to("review/week", gap ? { week: gap } : {})}>
                    Add them
                  </ButtonLink>
                </Row>
              ) : null}
            </Stack>
            <Stack gap={14}>
              <Title>This money was never yours</Title>
              <P>
                At your counter and on your website you collect sales tax from customers and hand it on. Keep
                it apart, and the due date is no surprise.
              </P>
              <Facts
                rows={[
                  p.running !== null && [
                    `Collected since ${w.monthDay(p.running.since)}`,
                    w.usd(p.running.cents),
                  ],
                  ["How often you file", `${FILES[p.every]}${p.everyIsKnown ? "" : ", we think"}`],
                  [
                    p.filed || !p.isOver ? "Due" : "Next time",
                    w.day(p.isOver ? p.next.dueOn : p.dueOn, work.today),
                  ],
                ]}
              />
              <Muted>
                {w.stateName(p.state)} sets how often.
                {p.aMonth > 0
                  ? ` At about ${w.whole(p.aMonth)} of tax a month it is usually ${FILES[p.every].toLowerCase()}.`
                  : ""}
              </Muted>
              {changes ? (
                <Row>
                  <TaxEvery shop={slug} every={p.every} />
                </Row>
              ) : null}
            </Stack>
          </Halves>
        )}
        {isOld ? null : <OrdersHere p={p} shop={slug} />}
        {p.earlier.length > 0 || isOld ? (
          <Stack gap={[8, 12]} as="section">
            <Title>{isOld ? "The others" : "Earlier"}</Title>
            <Table
              caption="Periods that are filed"
              columns={[
                { name: "Period", width: "34%" },
                { name: "Taxed sales", right: true },
                { name: "Paid", right: true },
                { name: "Filed" },
                { name: <span className="sr-only">Open</span>, right: true },
              ]}
              rows={p.earlier.map((e) => {
                const name = w.sentence(w.period(e.from, e.until));
                const paid = e.paid === null ? "Not typed" : w.whole(e.paid);
                const filed = e.filedOn ? w.monthDay(e.filedOn) : "";
                const open = (
                  <ButtonLink
                    key="open"
                    look="second"
                    small
                    to={to("tax", { from: e.from })}
                    label={`Open ${name}`}
                  >
                    Open
                  </ButtonLink>
                );
                return {
                  key: e.from,
                  cells: [name, w.whole(e.taxed), paid, filed, open],
                  phone: {
                    title: name,
                    sub: `${w.whole(e.taxed)}${filed ? `, filed ${filed}` : ""}`,
                    value: paid,
                    action: open,
                  },
                };
              })}
            />
            {isOld ? (
              <Row>
                <TextLink to={to("tax")}>The one that is due next</TextLink>
              </Row>
            ) : null}
            <Muted>
              Each month counts with the rate it had. We look yours up twice a year, and tell you before it
              changes, because your register has to know it too.
            </Muted>
          </Stack>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
