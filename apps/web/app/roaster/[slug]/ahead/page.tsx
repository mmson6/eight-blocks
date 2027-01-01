import { type AheadPage, getAhead } from "@eightblocks/contracts";
import { MIN_WEEKS, PLAN_WEEKS } from "@eightblocks/core/live";
import { ButtonLink, OnComputer, OnPhone, Stack, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { CalendarButton } from "../../../../src/numbers/calendar";
import { Agenda, TenWeeks } from "../../../../src/numbers/ten-weeks";
import { Todo, Todos } from "../../../../src/numbers/todo";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../src/server/work";

export const metadata: Metadata = { title: "Plan ahead" };

/** What is missing before all ten weeks can be shown, each with the button that tells us. */
function StillNeeded({ p, shop }: { readonly p: AheadPage; readonly shop: string }) {
  const button = (to: string, words: string) => (
    <ButtonLink look="second" small to={paths.shop(shop, to)}>
      {words}
    </ButtonLink>
  );
  return (
    <Todos title="Then you see more here">
      {p.needsBalance ? (
        <Todo
          title="Type what is in the bank"
          text={`One number, from your banking app. From it we show each of the next ${PLAN_WEEKS * 7} days.`}
        >
          {button("ahead/cash", "Type it")}
        </Todo>
      ) : null}
      {p.needsCount ? (
        <Todo
          title="Count your green once"
          text="Then you see how long each coffee lasts, and when to order the next one."
        >
          {button("ahead/green/count", "Count the shelf")}
        </Todo>
      ) : null}
      {p.needsWeeks ? (
        <Todo
          title={`${w.sentence(w.numberWord(MIN_WEEKS))} weeks of sales`}
          text="Before that, how many bags to expect is a guess. Last year’s orders as a file count, too."
        >
          {button("review/files/new", "Upload a file")}
        </Todo>
      ) : null}
    </Todos>
  );
}

/** Ten weeks on one page (Web 16.1). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "ahead");
  only(work.can.numbers);
  const p = await askForPage(getAhead, { params: { shop: slug } }, paths.shop(slug, "ahead"));
  const { order, easier } = p.decide;
  const first = order?.lines[0];
  const hasStrip = !p.needsWeeks || !p.needsBalance || p.orders.length > 0 || p.fixed.length > 0;
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      tab="ahead"
      title={p.title}
      sub={`${w.monthDay(p.from)} to ${w.monthDay(p.until)}, ${p.until.slice(0, 4)}. Everything here is worked out again each night.`}
      actions={work.can.manager ? <CalendarButton shop={slug} /> : null}
    >
      <Stack gap={[36, 64]}>
        {hasStrip ? (
          <OnComputer>
            <TenWeeks p={p} shop={slug} />
          </OnComputer>
        ) : null}
        {p.agenda.length > 0 ? (
          <Stack gap={[6, 12]} as="section">
            <OnPhone>
              <Title>What is coming</Title>
            </OnPhone>
            <OnComputer>
              <Title>The same as a list</Title>
            </OnComputer>
            <Agenda p={p} shop={slug} today={work.today} opens={work.can.manager ? "all" : "books"} />
          </Stack>
        ) : null}
        {order || easier ? (
          <Todos title="Worth deciding now">
            {order && first ? (
              <Todo
                title={`Order ${w.list(order.lines.map((l) => l.word))} by ${w.longDay(order.by)}`}
                text={
                  <>
                    {order.runsOutOn
                      ? `${order.lines.length > 1 ? first.word : "It"} runs out on ${w.monthDay(order.runsOutOn)}. `
                      : ""}
                    {order.thenUntil
                      ? `${w.sentence(w.numberWord(first.bags))} ${first.bags === 1 ? "bag lasts" : "bags last"} until ${w.monthDay(order.thenUntil)}.`
                      : ""}
                  </>
                }
              >
                <ButtonLink
                  look="second"
                  small
                  to={paths.shop(slug, "ahead/green/order", { lot: first.lotId })}
                >
                  See the order
                </ButtonLink>
              </Todo>
            ) : null}
            {easier ? (
              <Todo
                title={`Pay for ${easier.what} when it arrives, not when you order`}
                text={`${w.monthDay(easier.on)} is your lowest day. Paying on ${w.monthDay(easier.paidOn)} keeps ${w.whole(easier.lowestThen)} in the bank then, instead of ${w.whole(easier.lowestNow)}.`}
              >
                <ButtonLink look="second" small to={paths.shop(slug, "ahead/cash")}>
                  See the cash plan
                </ButtonLink>
              </Todo>
            ) : null}
          </Todos>
        ) : null}
        {work.can.manager && (p.needsBalance || p.needsCount || p.needsWeeks) ? (
          <StillNeeded p={p} shop={slug} />
        ) : null}
      </Stack>
    </ShopPage>
  );
}
