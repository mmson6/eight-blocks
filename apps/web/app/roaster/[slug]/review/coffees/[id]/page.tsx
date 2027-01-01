import { getCoffeeNumbers } from "@eightblocks/contracts";
import { ASK_AFTER_DAYS } from "@eightblocks/core/live";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Facts,
  Halves,
  HBars,
  Inline,
  KEEP,
  Muted,
  Note,
  Photo,
  Split,
  Stack,
  Table,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { Todo, Todos } from "../../../../../../src/numbers/todo";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "One coffee" };

/** One coffee: what it leaves, where, and what people say (Web 15.4). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const work = await workFor(slug, `review/coffees/${id}`);
  only(work.can.numbers);
  const c = await askForPage(
    getCoffeeNumbers,
    { params: { shop: slug, id } },
    paths.shop(slug, `review/coffees/${id}`),
  );
  const { taste, green, size } = c;
  const sold = c.bars.some((b) => b.bags > 0);
  const last = c.bars.length - 1;
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/sales"
      title={sold ? c.title : c.name}
      sub={
        sold
          ? `${c.name}. ${c.weeks === 1 ? "Last week" : `Average of the last ${c.weeks} weeks`}, after its beans, bags, and fees`
          : "Nothing sold of it yet, as far as we know"
      }
    >
      <Stack gap={[40, 64]}>
        {sold && c.missingFrom.length > 0 ? (
          <Note kind="look" title="Not all of it is here" live={false}>
            <span>
              For {w.list(c.missingFrom.map(w.placeInText))} you type one number a week, and it does not say
              which coffees were in it.{" "}
              <Inline to={paths.shop(slug, "review/sources")}>With the file you see each one</Inline>
            </span>
          </Note>
        ) : null}
        <Split
          width={360}
          gap={[28, 56]}
          side={
            <Stack gap={16}>
              <div style={{ width: 176 }}>
                <Photo photo={c.photo} name={c.name} height={[200, 220]} />
              </div>
              <Facts
                rows={[
                  [`Sold in ${w.count(c.weeks, "week")}`, `${w.count(c.bags, "bag")}, ${w.whole(c.sales)}`],
                  taste &&
                    taste.answers > 0 && [
                      "Would buy it again",
                      `${taste.again} of ${w.count(taste.answers, "person", "people")}`,
                    ],
                  [
                    "Usual loss in the roaster",
                    `${w.percent(c.lossBps)}${c.lossFrom === "usual" ? ", a guess" : ""}`,
                  ],
                  green && [
                    "Beans left",
                    green.lotId ? (
                      <Inline key="green" to={paths.shop(slug, `ahead/green/${green.lotId}`)}>
                        {green.pounds} lb{green.until ? `, until ${w.monthDay(green.until)}` : ""}
                      </Inline>
                    ) : (
                      <Inline key="green" to={paths.shop(slug, "ahead/green")}>
                        {green.pounds} lb{green.until ? `, the first until ${w.monthDay(green.until)}` : ""}
                      </Inline>
                    ),
                  ],
                ]}
              />
            </Stack>
          }
        >
          {sold ? (
            <ChartBox
              title={`Bags of ${c.word} each week`}
              sub={
                c.missingFrom.length > 0
                  ? `All sizes, without ${w.list(c.missingFrom.map(w.placeInText))}`
                  : "All places and sizes"
              }
              table={
                <Table
                  caption="Bags each week"
                  columns={[{ name: "Week" }, { name: "Bags", right: true }]}
                  rows={[...c.bars]
                    .reverse()
                    .map((b) => ({ key: b.from, cells: [w.weekName(b.from, b.until), b.bags] }))}
                />
              }
            >
              <Columns
                label={`Bags of ${c.word} each week`}
                unit="count"
                height={240}
                allStrong
                data={c.bars.map((b, i) => ({
                  value: b.bags,
                  label: (last - i) % 2 === 0 ? w.monthDay(b.from) : "",
                  name: w.weekName(b.from, b.until),
                  text: w.count(b.bags, "bag"),
                }))}
              />
            </ChartBox>
          ) : (
            <Muted>Its bags show here from the first file or order with its name.</Muted>
          )}
        </Split>
        {size && c.leaves.length > 0 ? (
          <Stack gap={[12, 16]} as="section">
            <Title>What one {size.label} bag leaves</Title>
            <HBars
              label={`What one ${size.label} bag leaves at each place`}
              nameWidth={300}
              max={size.price}
              rows={c.leaves.map((l) => ({
                name: `${w.placeName(l.place)}${l.place === "eightblocks" ? ", buying again" : ""}`,
                value: l.left,
                text: w.usd(l.left),
                color: KEEP,
              }))}
            />
            <Muted size={14}>The bar ends at {w.usd(size.price)}, the price of the bag.</Muted>
          </Stack>
        ) : (
          <Muted>
            We do not know what its beans cost.{" "}
            <Inline to={paths.shop(slug, "review/start/beans")}>Type the price of a pound</Inline>
          </Muted>
        )}
        <Halves>
          <Stack gap={12} as="section">
            <Title>What people said</Title>
            {taste && taste.answers > 0 ? (
              <>
                <ul className="counted">
                  {(
                    [
                      ["Too light", taste.tooLight],
                      ["Too sour", taste.tooSour],
                      ["Too bitter", taste.tooBitter],
                      ["Too dark", taste.tooDark],
                      ["Tasted old", taste.tastedOld],
                    ] as const
                  ).map(([name, n]) => (
                    <li key={name}>
                      {name}
                      <strong>{n}</strong>
                    </li>
                  ))}
                </ul>
                <Muted size={14}>
                  From the question we ask {w.span(ASK_AFTER_DAYS)} after an order here. Totals only, never
                  names.
                  {taste.answers < 10
                    ? ` ${w.sentence(w.numberWord(taste.answers))} answers are too few to say much.`
                    : ""}
                </Muted>
              </>
            ) : (
              <Muted>Nobody has answered yet. We ask {w.span(ASK_AFTER_DAYS)} after an order here.</Muted>
            )}
          </Stack>
          {work.can.manager && (c.tryBig || c.tryPrice) ? (
            <Todos title="Things to try">
              {c.tryBig && c.tryBig.left !== null && c.tryBig.webOneIn !== null ? (
                <Todo
                  title={`Say more about the ${c.tryBig.label} bag here`}
                  text={`It leaves ${w.usd(c.tryBig.left)}. On your own website one customer in ${w.numberWord(c.tryBig.webOneIn)} takes it, here ${c.tryBig.here === 0 ? "nobody has yet" : "far fewer do"}. Say on the page who it is for.`}
                >
                  <ButtonLink look="second" small to={paths.shop(slug, `coffees/${c.id}`)}>
                    Edit the page
                  </ButtonLink>
                </Todo>
              ) : null}
              {c.tryPrice ? (
                <Todo
                  title={`Ask for ${w.price(c.tryPrice.price)}`}
                  text={
                    c.tryPrice.canLose
                      ? `You could lose ${c.tryPrice.canLose} of every 100 bags and still earn the same.`
                      : "A bag leaves little today, so a dollar more counts."
                  }
                >
                  <ButtonLink look="second" small to={paths.shop(slug, "ahead/what-if")}>
                    Try it
                  </ButtonLink>
                </Todo>
              ) : null}
            </Todos>
          ) : (
            <span />
          )}
        </Halves>
      </Stack>
    </ShopPage>
  );
}
