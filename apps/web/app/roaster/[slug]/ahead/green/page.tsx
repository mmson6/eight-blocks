import { type GreenPage, getGreen } from "@eightblocks/contracts";
import { MIN_WEEKS } from "@eightblocks/core/live";
import {
  ButtonLink,
  ChartBox,
  Halves,
  Icon,
  Line,
  Lines,
  Note,
  P,
  Row,
  Runway,
  Stack,
  Table,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { orderLong, orderPage } from "../../../../../src/numbers/ahead-words";
import { NotComing } from "../../../../../src/numbers/not-coming";
import { Todo, Todos } from "../../../../../src/numbers/todo";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Green coffee" };

type Lot = GreenPage["lots"][number];

const dueWords = (l: Lot): string => {
  if (l.isLast) return l.runsOutOn ? `Ends ${w.monthDay(l.runsOutOn)}` : "No more to buy";
  if (l.state === "late") return "Too late, order today";
  if (l.state === "now") return "Order today";
  return l.orderBy ? `By ${w.monthDay(l.orderBy)}` : "";
};
const worth = (l: Lot): string => w.whole(l.worth);
const paid = (l: Lot): string => (l.centsPerLb === null ? "Not typed yet" : `${w.usd(l.centsPerLb)} a pound`);

/** How long each green coffee lasts, and what to order next (Web 16.4). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "ahead/green");
  only(work.can.numbers);
  const p = await askForPage(getGreen, { params: { shop: slug } }, paths.shop(slug, "ahead/green"));
  const changes = work.can.manager;
  const to = (page: string) => paths.shop(slug, page);
  const buttons = changes ? (
    <>
      {p.hasLots ? (
        <ButtonLink look="second" small to={to("ahead/green/count")}>
          Count the shelf
        </ButtonLink>
      ) : null}
      <ButtonLink small to={to("ahead/green/arrived")}>
        <Icon name="plus" size={18} />
        Green arrived
      </ButtonLink>
    </>
  ) : null;

  if (!p.hasLots) {
    return (
      <ShopPage work={work} on="Plan ahead" tab="ahead/green" title="Green coffee" actions={buttons}>
        <Stack gap={20}>
          <P style={{ maxWidth: 640 }}>
            Tell us what your beans cost and what stands on the shelf. Then this page says how long each
            coffee lasts, and by which day the next bags have to be ordered.
          </P>
          {changes ? (
            <Row>
              <ButtonLink to={to("review/start/beans")}>Put in what your beans cost</ButtonLink>
            </Row>
          ) : null}
        </Stack>
      </ShopPage>
    );
  }
  const longest = Math.max(28, ...p.lots.map((l) => Math.min(l.days, 70)));
  const weeks = Math.min(10, Math.ceil(longest / 7) + (longest % 7 > 4 ? 1 : 0));
  const step = weeks > 7 ? 2 : 1;
  const labels = Array.from({ length: Math.ceil(weeks / step) }, (_, i) =>
    i === 0 ? "Now" : w.count(i * step, "week"),
  );
  const lots = p.lots.filter((l) => l.runsOutOn !== null || l.aWeekLb > 0);
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      tab="ahead/green"
      title={p.title}
      sub={
        p.counted
          ? `${p.pounds.toLocaleString("en-US")} lb in the shop.${p.firstToRunOut ? ` ${p.firstToRunOut} runs out first of the coffees you can still buy.` : ""}`
          : undefined
      }
      actions={buttons}
    >
      <Stack gap={[44, 68]}>
        {p.withoutPrice.map((x) => (
          <Note key={x.id} kind="look" live={false} title={`What did the ${x.word} cost?`}>
            <span>
              {x.pounds.toLocaleString("en-US")} lb arrived on {w.day(x.arrivedOn, work.today)}
              {x.by ? `, ${w.byWhom(x.by)}` : ""}. Until you type the price, your numbers use the last one.
            </span>
            {changes ? (
              <div className="note__act">
                <ButtonLink
                  look="second"
                  small
                  to={paths.shop(slug, "ahead/green/arrived", { lot: x.lotId })}
                  label={`Type it: the price of the ${x.word}`}
                >
                  Type it
                </ButtonLink>
              </div>
            ) : null}
          </Note>
        ))}
        {!p.counted ? (
          <Note title="Count the shelf once">
            <span>
              We know your coffees, and not how much of each stands in your shop. Weigh the open bags and
              count the full ones. After that every roast and every delivery is counted by itself.
            </span>
          </Note>
        ) : !p.canPlan ? (
          <Note title={`After ${w.numberWord(MIN_WEEKS)} weeks we know how much you use`}>
            <span>Then this page says when each coffee runs out, and when to order the next one.</span>
          </Note>
        ) : null}
        {p.canPlan && lots.length > 0 ? (
          <ChartBox
            title="How long your green lasts"
            sub="The bar is what you have. The black mark is the last day to order."
            note={
              p.safetyDays > 0
                ? `We count ${w.count(p.safetyDays, "spare day")} into every date, so one late truck does not empty your shelf.`
                : null
            }
            table={
              <Table
                caption="How long your green lasts"
                columns={[
                  { name: "Green", width: "25%" },
                  { name: "In the shop", right: true },
                  { name: "A week", right: true },
                  { name: "Runs out" },
                  { name: "Order by" },
                  { name: "How much" },
                  { name: "Cost", right: true },
                ]}
                rows={lots.map((l) => ({
                  key: l.id,
                  cells: [
                    l.name,
                    `${l.onHandLb} lb`,
                    `${l.aWeekLb} lb`,
                    l.runsOutOn ? w.monthDay(l.runsOutOn) : "",
                    l.isLast ? "No more to buy" : l.orderBy ? w.monthDay(l.orderBy) : "",
                    l.isLast ? "" : `${w.count(l.bags, "bag")}, ${l.suggestLb} lb`,
                    l.isLast ? "" : w.whole(l.suggestCents),
                  ],
                  phone: {
                    title: l.name,
                    sub: `${l.onHandLb} lb, ${l.aWeekLb} lb a week${l.runsOutOn ? `, until ${w.monthDay(l.runsOutOn)}` : ""}`,
                    value: dueWords(l),
                    ...(l.isLast ? {} : { under: `${w.count(l.bags, "bag")}, ${w.whole(l.suggestCents)}` }),
                  },
                }))}
              />
            }
          >
            <Runway
              label="How long each green coffee lasts"
              weeks={weeks}
              labels={labels}
              rows={lots.map((l) => ({
                name: l.name,
                sub: `${l.onHandLb} lb, ${l.aWeekLb} lb a week`,
                days: l.days,
                orderIn: l.isLast ? null : l.orderIn,
                late: l.isLast || l.state === "late" || l.state === "now",
                text: dueWords(l),
              }))}
            />
          </ChartBox>
        ) : null}
        {p.waiting.length > 0 ? (
          <Stack gap={12} as="section">
            <Title>On its way</Title>
            <Lines label="On its way">
              {p.waiting.map((x) => (
                <Line
                  key={x.id}
                  title={`${x.word}, ${x.pounds} lb`}
                  sub={
                    x.expectedOn === null
                      ? "Ordered"
                      : x.late
                        ? `It should have been here on ${w.monthDay(x.expectedOn)}`
                        : `Expected ${w.when(x.expectedOn, work.today)}`
                  }
                >
                  {changes ? (
                    <Row gap={4} wrap>
                      <ButtonLink
                        look="second"
                        small
                        to={paths.shop(slug, "ahead/green/arrived", { lot: x.lotId })}
                        label={`It arrived: ${x.word}`}
                      >
                        It arrived
                      </ButtonLink>
                      <NotComing shop={slug} id={x.id} word={x.word} />
                    </Row>
                  ) : null}
                </Line>
              ))}
            </Lines>
          </Stack>
        ) : null}
        {p.orders.length > 0 || p.ending.length > 0 ? (
          <Halves>
            {p.orders.length > 0 ? (
              <Todos title="Order next">
                {p.orders.map((o) => (
                  <Todo
                    key={`${o.by} ${o.lines[0]?.lotId}`}
                    title={o.by <= work.today ? "Today" : `By ${w.day(o.by, work.today)}`}
                    text={`${o.supplier ? `${o.supplier}. ` : ""}${orderLong(o.lines)}, ${w.whole(o.cents)}.`}
                  >
                    <ButtonLink
                      look="second"
                      small
                      to={orderPage(slug, o)}
                      label={`Open the order of ${w.list(o.lines.map((l) => l.word))}`}
                    >
                      Open
                    </ButtonLink>
                  </Todo>
                ))}
              </Todos>
            ) : null}
            {p.ending.map((e) => {
              const [coffee] = e.coffees;
              const last = e.lastRoast ?? e.endsOn;
              return (
                <Stack key={e.lotId} gap={14}>
                  <Title>{e.word} ends</Title>
                  <P>
                    You have {e.onHandLb} lb and use {e.aWeekLb} lb a week. There is no more of this lot
                    {coffee
                      ? coffee.pageSays
                        ? `, but your page promises it until ${w.monthDay(coffee.pageSays)}.`
                        : ", and your page does not say when it ends."
                      : `. Your page says so, and the last one is roasted by ${w.monthDay(last)}.`}
                  </P>
                  {changes ? (
                    <Row gap={10} wrap>
                      {coffee ? (
                        <ButtonLink small to={paths.shop(slug, `coffees/${coffee.id}`, { until: last })}>
                          End it on {w.monthDay(last)}
                        </ButtonLink>
                      ) : null}
                      <ButtonLink look="second" small to={to("coffees/new")}>
                        Find a new one
                      </ButtonLink>
                    </Row>
                  ) : null}
                </Stack>
              );
            })}
          </Halves>
        ) : null}
        {p.lots.length > 0 ? (
          <Stack gap={[8, 12]} as="section">
            <Title>Everything in the shop</Title>
            <Table
              caption="Everything in the shop"
              columns={[
                { name: "Green", width: "28%" },
                { name: "In the shop", right: true },
                { name: "You paid", right: true },
                { name: "Worth", right: true },
                { name: "Counted" },
                { name: <span className="sr-only">Open</span>, right: true },
              ]}
              rows={p.lots.map((l) => {
                const open = (
                  <ButtonLink
                    key="open"
                    look="second"
                    small
                    to={to(`ahead/green/${l.id}`)}
                    label={`Open ${l.name}`}
                  >
                    Open
                  </ButtonLink>
                );
                return {
                  key: l.id,
                  cells: [
                    l.name,
                    `${l.onHandLb} lb`,
                    paid(l),
                    worth(l),
                    l.countedOn ? w.monthDay(l.countedOn) : "Not yet",
                    open,
                  ],
                  phone: {
                    title: l.name,
                    sub: `${paid(l)}, worth ${worth(l)}`,
                    value: `${l.onHandLb} lb`,
                    action: open,
                  },
                };
              })}
              foot={["Together", `${p.pounds.toLocaleString("en-US")} lb`, "", w.whole(p.worth), "", ""]}
              phoneFoot={{
                title: "Together",
                sub: `Worth ${w.whole(p.worth)}`,
                value: `${p.pounds.toLocaleString("en-US")} lb`,
              }}
            />
          </Stack>
        ) : null}
        {p.unknown.length > 0 ? (
          <Todos title="Not counted yet">
            {p.unknown.map((l) => (
              <Todo key={l.id} title={l.name} text="We do not know how much of it stands in your shop.">
                <ButtonLink look="second" small to={to(`ahead/green/${l.id}`)} label={`Open ${l.name}`}>
                  Open
                </ButtonLink>
              </Todo>
            ))}
          </Todos>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
