import { getHow } from "@eightblocks/contracts";
import { Facts, Halves, Inline, Muted, P, Stack, State, Table, TextLink, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { mayOpen } from "../../../../../src/frames/for-books";
import { ShopPage } from "../../../../../src/frames/shop";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "How “kept” is worked out" };

const cent = (c: number): string => (c < 100 ? `${c}¢` : w.usd(c));
const rate = (r: { rateBps: number; fixedCents: number }): string =>
  `${w.percent(r.rateBps)} + ${r.fixedCents}¢`;

/** A week line by line, and where each number comes from (Web 15.9). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ week?: string }>;
}) {
  const { slug } = await params;
  const { week } = await searchParams;
  const work = await workFor(slug, "review/how");
  only(seesMoney(work));
  const query = week && /^\d{4}-\d\d-\d\d$/.test(week) ? { week } : {};
  const h = await askForPage(
    getHow,
    { params: { shop: slug }, query },
    paths.shop(slug, "review/how", { week }),
  );
  const changes = leads(work);
  const to = (page: string, words: string) =>
    mayOpen(changes ? "all" : "books", page) ? <Inline to={paths.shop(slug, page)}>{words}</Inline> : null;
  const line = (key: string, name: string, cents: number, from: string, right: ReactNode = null) => ({
    key,
    cells: [name, w.whole(cents), from, right],
    phone: {
      title: name,
      sub: right ? (
        <>
          {from}. {right}
        </>
      ) : (
        from
      ),
      value: w.whole(cents),
    },
  });
  const upTo = (day: string | null) => (day ? <State>{w.monthDay(day)}</State> : null);
  const SOURCE = {
    eightblocks: (n: number) => `Counted by us, order by order: ${w.count(n, "order")}`,
    website: (n: number, how: string) =>
      how === "file" ? `File from your store, ${w.count(n, "order")}` : "One number that you typed",
    counter: (n: number, how: string) =>
      how === "file" ? `File from your register, ${w.count(n, "payment")}` : "One number that you typed",
    wholesale: (_: number, how: string) =>
      how === "file" ? "From your file" : "What went out, as you typed it",
  } as const;
  const sizes = h.sizes.map((s) => `${cent(s.cents)} for a ${s.label} bag`);
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review"
      title="How “kept” is worked out"
      sub={`The week of ${w.weekName(h.from, h.until)}, line by line`}
    >
      <Stack gap={[36, 56]}>
        <Table
          caption="What was kept, line by line"
          columns={[
            { name: "", width: "25%" },
            { name: h.isLast ? "Last week" : "That week", right: true },
            { name: "Where it comes from", width: "43%" },
            { name: "Up to date" },
          ]}
          rows={[
            ...h.places.map((p, i) =>
              line(
                p.place,
                `${i === 0 ? "" : "+ "}${p.place === "eightblocks" ? "Sales on Eight Blocks" : w.placeName(p.place)}`,
                p.cents,
                p.how === "missing" ? "Nobody has told us yet" : SOURCE[p.place](p.orders, p.how),
                p.place === "eightblocks" ? <State tone="good">Live</State> : upTo(p.upTo),
              ),
            ),
            ...(h.drinks > 0
              ? [
                  line(
                    "drinks",
                    "+ Drinks and food",
                    h.drinks,
                    "What is left of them after milk, cups, and pastries",
                    to("review/drinks", "Change it"),
                  ),
                ]
              : []),
            line(
              "beans",
              "− Beans",
              h.beans,
              `${h.roastedLb} lb roasted took ${h.greenLb} lb of green, at what you paid for each lot`,
              to("ahead/green", "Your green"),
            ),
            line(
              "bags",
              "− Bags and labels",
              h.packaging,
              sizes.length > 0
                ? w.sentence(sizes.join(", "))
                : "The usual price of a bag, until you type yours",
              to("review/start/beans", "Change it"),
            ),
            line(
              "fees",
              "− Card fees and commission",
              h.fees,
              `Exact on Eight Blocks. ${rate(h.rates.counter)} at your counter, ${rate(h.rates.website)} on your website`,
              to("review/sources", changes ? "Change the rates" : "See the rates"),
            ),
            line(
              "postage",
              "− Postage",
              h.postage,
              h.boxCents + h.freePostageCents > 0
                ? `From your website: ${cent(h.boxCents)} for each box, ${cent(h.freePostageCents)} when you ship it free`
                : "What you paid yourself. You typed no box and no free postage",
              to("review/sources", changes ? "Change it" : "See it"),
            ),
            line(
              "not_sold",
              "− Coffee you did not sell",
              h.notSold,
              h.notSold > 0
                ? "Tastings, gifts, a burnt batch, as you wrote it down"
                : "Tastings, gifts, a burnt batch. You wrote down none",
              to("review/week", "Add some"),
            ),
            line(
              "shop",
              "− The shop",
              h.shop,
              "Your regular costs for a year, divided by 365, times 7",
              to("costs/regular", "See the list"),
            ),
            line(
              "once",
              "− Repairs and other one-offs",
              h.oneOffs,
              h.oneOffs > 0 ? "What you paid once in that week" : "Nothing was paid once that week",
              to("costs", "See the costs"),
            ),
          ]}
          foot={[
            h.kept >= 0 ? "What you kept" : "What it cost you",
            w.whole(h.kept),
            "Before your own pay and income tax",
            "",
          ]}
        />
        <Stack gap={[8, 12]} as="section">
          <Stack gap={4}>
            <Title>When does a payment count?</Title>
            <Muted size={16}>Money that leaves the bank is not always a cost of that week.</Muted>
          </Stack>
          <Table
            caption="When a payment counts"
            columns={[
              { name: "What you pay for", width: "34%" },
              { name: "When it counts" },
              { name: "Why" },
            ]}
            rows={(
              [
                ["Rent, wages, insurance", "A little every day", "They come back by themselves"],
                ["A repair, a market stand", "In the week you pay", "It happens once"],
                [
                  "Green, bags, postage",
                  "With each bag you sell",
                  "What is still on the shelf is not used up",
                ],
                [
                  "A roaster, a grinder",
                  "Bit by bit, over the years it lasts",
                  "You use it for years, so no single month looks terrible",
                ],
                [
                  "Sales tax, income tax, your own pay, paying back a loan",
                  "Never",
                  "It was the state’s or the bank’s money, or it is yours. It leaves the bank, so it is in the cash plan",
                ],
              ] as const
            ).map(([what, when, why]) => ({
              key: what,
              cells: [what, when, why],
              phone: { title: what, sub: `${when}. ${why}` },
            }))}
          />
        </Stack>
        <Halves>
          <Stack gap={14} as="section">
            <Title>What your accountant calls it</Title>
            <Facts
              sentences
              rows={[
                ["Sales", "Net sales: without sales tax and tips, less refunds"],
                ["Left after bag costs", "Contribution margin"],
                ["The shop", "Fixed costs, or overhead"],
                ["Kept", "Net profit before owner’s draw and income tax"],
              ]}
            />
          </Stack>
          <Stack gap={14} as="section">
            <Title>Why it is not your bank balance</Title>
            <P>
              {h.lastMonth
                ? `In ${w.monthName(`${h.lastMonth.month}-01`)} you paid for ${h.lastMonth.boughtLb} lb of green and used ${h.lastMonth.usedLb}. The`
                : "You buy green for many weeks at once. The"}{" "}
              review counts the beans you used, because that is what the week cost you. The money in the bank
              is on its own page.
            </P>
            <span>
              <TextLink to={paths.shop(slug, "ahead/cash")}>See the cash plan</TextLink>
            </span>
            <P>
              We never change a number to make it look good. If something is missing, the page says so at the
              top.
            </P>
          </Stack>
        </Halves>
      </Stack>
    </ShopPage>
  );
}
