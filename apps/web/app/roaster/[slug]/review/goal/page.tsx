import { getGoal } from "@eightblocks/contracts";
import { ButtonLink, ChartBox, Facts, Halves, KEEP, Note, P, Stack, Table, TimeLines } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { GoalForm } from "../../../../../src/numbers/goal-form";
import { Todo, Todos } from "../../../../../src/numbers/todo";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Your goal" };

/** One number to reach, and three ways to it (Web 15.10). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const work = await workFor(slug, "review/goal");
  only(seesMoney(work));
  const g = await askForPage(getGoal, { params: { shop: slug } }, paths.shop(slug, "review/goal"));
  const { goal, ways, points } = g;
  const last = points.length - 1;
  const form = leads(work) ? (
    <span>
      <GoalForm
        shop={slug}
        today={work.today}
        goal={goal}
        suggest={g.now && g.now > 0 ? w.dollars(Math.ceil((g.now * 1.25) / 10_000) * 100) : "$1,000"}
      />
    </span>
  ) : null;
  return (
    <ShopPage
      work={work}
      on="Review"
      tab="review/goal"
      title={g.title}
      sub="One number at a time. You set it, and we never push."
    >
      <Stack gap={[44, 72]}>
        {points.length < 2 ? (
          <Stack gap={20}>
            <P style={{ maxWidth: 640 }}>
              After a few weeks of numbers this page shows how far it is to your goal, and three ways to get
              there.
              {goal ? ` Yours is ${w.whole(goal.cents)} a week by ${w.monthDayYear(goal.by)}.` : ""}
            </P>
            {form}
          </Stack>
        ) : (
          <Halves wide={1.4}>
            <ChartBox
              title="Kept a week, average of 8 weeks"
              sub={
                goal ? `Your goal: ${w.whole(goal.cents)} a week by ${w.monthDayYear(goal.by)}` : undefined
              }
              note={
                g.hasDecember
                  ? "The hill is Christmas. Look at spring against spring, not against December."
                  : undefined
              }
              table={
                <Table
                  caption="Average kept in a week"
                  columns={[{ name: "Until" }, { name: "Average of 8 weeks", right: true }]}
                  rows={[...points]
                    .reverse()
                    .map((p) => ({ key: p.until, cells: [w.day(p.until), w.whole(p.kept)] }))}
                />
              }
            >
              <TimeLines
                label="Average kept in a week, over half a year"
                unit="dollars"
                height={270}
                series={[{ name: "Average of 8 weeks", color: KEEP, points: points.map((p) => p.kept) }]}
                names={points.map((p) => `Until ${w.monthDay(p.until)}`)}
                words={points.map((p, i) =>
                  i === last ? "Now" : i % 6 === 0 && i < last - 2 ? w.monthDay(p.until) : "",
                )}
                {...(goal ? { floor: { value: goal.cents, label: `Goal, ${w.whole(goal.cents)}` } } : {})}
              />
            </ChartBox>
            <Stack gap={14}>
              {goal ? (
                <Facts
                  rows={[
                    g.now !== null && ["Now", `${w.whole(g.now)} a week`],
                    ["Goal", `${w.whole(goal.cents)} a week`],
                    g.gap !== null &&
                      (g.gap > 0
                        ? ["Missing", `${w.whole(g.gap)} a week`]
                        : ["Over it by", `${w.whole(-g.gap)} a week`]),
                    ["By", w.monthDayYear(goal.by)],
                  ]}
                />
              ) : (
                <P>You keep about {w.whole(g.now ?? 0)} a week. What would you like it to be?</P>
              )}
              {form}
            </Stack>
          </Halves>
        )}
        {goal && g.gap !== null && g.gap <= 0 ? (
          <Note title="You are there">
            <span>Keep it for a while, or choose the next number. Both are fine.</span>
          </Note>
        ) : null}
        {ways ? (
          <Todos title={`${ways.cafe ? "Three" : "Two"} ways to get there`}>
            <Todo
              title={`Sell ${w.count(ways.bags, "more bag")} a week`}
              text={`At ${w.usd(g.leftPerBag ?? 0)} left for each. That is about ${w.numberWord(ways.bagsADay)} more on each of your ${w.numberWord(ways.openDays)} open days.`}
            >
              <ButtonLink look="second" small to={paths.shop(slug, "review/customers")}>
                Where from?
              </ButtonLink>
            </Todo>
            <Todo
              title={`Ask $1 more for every small bag${ways.bagsWithDollar > 0 ? `, and sell ${ways.bagsWithDollar} more` : ""}`}
              text={`The dollar alone brings about ${w.whole(ways.dollarBrings)} a week, if everybody stays.`}
            >
              <ButtonLink look="second" small to={paths.shop(slug, "ahead/what-if")}>
                Try it
              </ButtonLink>
            </Todo>
            {ways.cafe ? (
              <Todo
                title={
                  ways.cafe.cafes === 1
                    ? "Win one more café"
                    : `Win ${w.numberWord(ways.cafe.cafes)} more cafés`
                }
                text={`Three ${ways.cafe.bagLb} lb bags of ${ways.cafe.name} a week leave about ${w.whole(ways.cafe.leaves)}. It is the same work every week.`}
              >
                <ButtonLink look="second" small to={paths.shop(slug, "review/bags")}>
                  What a pound leaves
                </ButtonLink>
              </Todo>
            ) : null}
          </Todos>
        ) : null}
      </Stack>
    </ShopPage>
  );
}
