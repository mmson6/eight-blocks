import { getPayoutYear, getYear, listReaders, listShopCoffees } from "@eightblocks/contracts";
import {
  ButtonLink,
  Falls,
  Halves,
  Icon,
  Muted,
  OUT,
  P,
  Row,
  Stack,
  State,
  Table,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ShopPage } from "../../../../../src/frames/shop";
import { yearTotals } from "../../../../../src/money/money-words";
import { ChipLinks } from "../../../../../src/numbers/links";
import { Share } from "../../../../../src/numbers/share";
import { MilesForm, ShelfForm } from "../../../../../src/numbers/year-forms";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "For the accountant" };

type Sums = ReturnType<typeof yearTotals>;

/** From what customers paid to what reached the bank, so a letter from the tax office is no surprise. */
function OnTheForm({
  all,
  isOver,
  shop,
}: {
  readonly all: Sums;
  readonly isOver: boolean;
  readonly shop: string;
}) {
  const toYou = all.toBankCents + all.taxSentCents;
  const rest = all.grossCents - all.commissionCents - all.cardFeesCents - toYou;
  return (
    <Halves wide={1.25}>
      <Stack gap={[12, 16]}>
        <Stack gap={2}>
          <Title>Why the 1099-K is higher than your deposits</Title>
          <Muted>Orders on Eight Blocks</Muted>
        </Stack>
        <Falls
          label="From what customers paid to what you got"
          rows={[
            {
              name: "Customers paid",
              sub: "The number on the form",
              value: all.grossCents,
              text: w.usd(all.grossCents),
              kind: "in",
            },
            {
              name: "Commission",
              value: all.commissionCents,
              text: w.usd(all.commissionCents),
              kind: "out",
              color: OUT[1],
            },
            {
              name: "Card fees",
              value: all.cardFeesCents,
              text: w.usd(all.cardFeesCents),
              kind: "out",
              color: OUT[1],
            },
            ...(rest > 0
              ? [
                  {
                    name: "Postage and labels",
                    sub: isOver ? "And refunds" : "And what is still on its way to you",
                    value: rest,
                    text: w.usd(rest),
                    kind: "out" as const,
                    color: OUT[2],
                  },
                ]
              : []),
            {
              name: "To you",
              ...(all.taxSentCents > 0
                ? { sub: `With ${w.usd(all.taxSentCents)} of sales tax, which you file` }
                : {}),
              value: toYou,
              text: w.usd(toYou),
              kind: "left",
            },
          ]}
        />
      </Stack>
      <Stack gap={12}>
        <Title>In plain words</Title>
        <P>
          In January the payment company may tell the tax office what customers paid you, before any fee. Each
          state has its own limit for that. If your tax return shows only your deposits, a letter can follow.
          So report the higher number and deduct the fees. This list has both.
        </P>
        <Row>
          <TextLink to={paths.shop(shop, "payouts")}>Weekly statements</TextLink>
        </Row>
      </Stack>
    </Halves>
  );
}

/** One folder, so the two hours of an accountant are spent on advice (Web 17.8). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ year?: string; send?: string }>;
}) {
  const { slug } = await params;
  const { year, send } = await searchParams;
  const work = await workFor(slug, "tax/year");
  only(seesMoney(work));
  const here = paths.shop(slug, "tax/year", { year });
  const y = await askForPage(
    getYear,
    { params: { shop: slug }, query: year && /^20\d\d$/.test(year) ? { year: Number(year) } : {} },
    here,
  );
  const changes = leads(work);
  const [paid, people, shelf] = await Promise.all([
    y.soldHere && y.year >= 2026
      ? askForPage(getPayoutYear, { params: { shop: slug, year: y.year } }, here)
      : null,
    changes ? askForPage(listReaders, { params: { shop: slug } }, here).then((r) => r.people) : [],
    changes && y.isOver && y.shelfBags === null
      ? askForPage(listShopCoffees, { params: { shop: slug } }, here).then((r) =>
          r.coffees
            .filter((c) => c.kind === "coffee" && c.status !== "archived")
            .flatMap((c) => c.sizes.map((s) => ({ id: s.id, name: `${c.name}, ${s.label}` }))),
        )
      : [],
  ]);
  const hasAccountant = people.some((p) => p.role === "accountant");
  const missing = (n: number): ReactNode => <State tone="look">{n} missing</State>;
  const ready = <State tone="good">Ready</State>;
  const months = y.isOver
    ? y.months === 12
      ? "month by month"
      : `for ${w.count(y.months, "month")}`
    : "until today, month by month";
  const own = [
    y.miles === null ? "" : `${y.miles.toLocaleString("en-US")} miles`,
    y.homeOffice === null ? "" : `${y.homeOffice} square feet at home`,
  ].filter(Boolean);
  const day = y.isOver ? "on Dec 31" : "today";
  const rows: { name: string; about: string; state: ReactNode }[] = [
    {
      name: "Profit and loss",
      about: `Sales, costs by kind, and what was kept, ${months}`,
      state: y.months > 0 ? ready : <State tone="look">No numbers</State>,
    },
    {
      name: "Costs with receipts",
      about: `${w.count(y.payments, "payment")}, ${y.withoutReceipt === 0 ? "each with its receipt" : `${y.withoutReceipt} without a receipt`}`,
      state:
        y.payments === 0 ? (
          <State>Nothing typed</State>
        ) : y.withoutReceipt === 0 ? (
          ready
        ) : (
          missing(y.withoutReceipt)
        ),
    },
    {
      name: "Sales by place",
      about: "Counter, website, wholesale, and Eight Blocks",
      state: y.places ? ready : <State tone="look">No numbers</State>,
    },
    {
      name: "Sales tax",
      about:
        y.filings === 0
          ? "No return is filed yet"
          : `${w.sentence(w.numberWord(y.filings))} ${y.filings === 1 ? "return" : "returns"}${
              y.withoutNumber === 0
                ? " with confirmation numbers"
                : `, ${y.withoutNumber} without a confirmation number`
            }`,
      state:
        y.filings === 0 ? <State>Not yet</State> : y.withoutNumber === 0 ? ready : missing(y.withoutNumber),
    },
    {
      name: `What was on the shelf ${day}`,
      about: `${y.greenLb.toLocaleString("en-US")} lb of green, worth ${w.whole(y.greenCents)}${
        y.shelfBags === null
          ? y.isOver
            ? ". The roasted bags are not counted"
            : ""
          : `, and ${w.count(y.shelfBags, "bag")}, at what they cost`
      }`,
      state:
        y.isOver && y.shelfBags === null ? (
          changes && shelf.length > 0 ? (
            <ShelfForm shop={slug} year={y.year} sizes={shelf} />
          ) : (
            <State tone="look">Bags missing</State>
          )
        ) : (
          ready
        ),
    },
    {
      name: "Miles and home office",
      about: own.length > 0 ? w.sentence(w.list(own)) : "Nothing entered",
      state: changes ? (
        <MilesForm shop={slug} year={y.year} miles={y.miles} homeOffice={y.homeOffice} />
      ) : (
        <State>{own.length > 0 ? "Typed" : "Optional"}</State>
      ),
    },
  ];
  return (
    <ShopPage
      work={work}
      on="Tax"
      tab="tax/year"
      title="One folder for your accountant"
      sub="So the two hours you pay for are spent on advice, not on sorting paper"
    >
      <Stack gap={[40, 60]}>
        <Stack gap={[10, 14]} as="section">
          <Row between wrap gap={12}>
            <Title>{y.isOver ? `The year ${y.year}` : `${y.year} so far`}</Title>
            {y.years.length > 1 ? (
              <ChipLinks
                label="Years"
                links={y.years.map((n) => ({
                  label: String(n),
                  to: paths.shop(slug, "tax/year", { year: String(n) }),
                  on: n === y.year,
                }))}
              />
            ) : null}
          </Row>
          <Table
            caption={`What is in the folder for ${y.year}`}
            columns={[
              { name: "File", width: "30%" },
              { name: "What is in it", width: "48%" },
              { name: <span className="sr-only">How it stands</span>, right: true },
            ]}
            rows={rows.map((r) => ({
              key: r.name,
              cells: [r.name, r.about, <span key="state">{r.state}</span>],
              phone: { title: r.name, sub: r.about, action: r.state },
            }))}
          />
          <Row gap={10} wrap>
            <a className="btn" href={paths.shop(slug, "tax/year/folder", { year: String(y.year) })} download>
              <Icon name="down" size={18} />
              Download the folder
            </a>
            {hasAccountant ? (
              <Share shop={slug} what="year" of={String(y.year)} people={people} open={send !== undefined} />
            ) : work.role === "owner" ? (
              <ButtonLink look="second" to={paths.shop(slug, "team")}>
                Invite my accountant
              </ButtonLink>
            ) : null}
          </Row>
          <Muted>
            An accountant can look at numbers, costs, and receipts. Never at customers, and they cannot change
            anything.
          </Muted>
        </Stack>
        {paid ? <OnTheForm all={yearTotals(paid.months)} isOver={y.isOver} shop={slug} /> : null}
      </Stack>
    </ShopPage>
  );
}
