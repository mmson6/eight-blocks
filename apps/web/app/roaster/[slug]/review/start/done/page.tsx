import { type FirstAnswer, getFirstAnswer } from "@eightblocks/contracts";
import { ButtonLink, type FallRow, Falls, OUT, Row, Stack, Tiles } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../src/frames/shop";
import { Todo, Todos } from "../../../../../../src/numbers/todo";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Your first answer" };

/** The week in four lines: what came in, what went with the bags, the shop, and what is left. */
function fourLines(a: FirstAnswer): FallRow[] {
  const of = (what: string) => a.went.find((x) => x.what === what)?.dollars ?? 0;
  const bags = of("beans") + of("packaging") + of("fees") + of("postage") + of("not_sold");
  const row = (name: string, value: number, kind: FallRow["kind"], more: Partial<FallRow> = {}): FallRow => ({
    name,
    value,
    text: w.dollars(value),
    kind,
    ...more,
  });
  return [
    row("Sales", of("sales"), "in"),
    ...(of("drinks") > 0 ? [row("Drinks and food, after milk and cups", of("drinks"), "in")] : []),
    row("Beans, bags, fees, postage", bags, "out", { color: OUT[0] }),
    row("The shop", of("shop") + of("one_offs"), "out", { color: OUT[2] }),
    row(a.kept < 0 ? "What the week cost you" : "What you kept", of("kept"), "left", {
      sub: "Before income tax and your own pay",
    }),
  ];
}

/** Rough, but real (Web 18.5). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const here = "review/start/done";
  const work = await workFor(slug, here);
  only(leads(work));
  const { answer: a } = await askForPage(getFirstAnswer, { params: { shop: slug } }, paths.shop(slug, here));
  if (!a) redirect(paths.shop(slug, "review/start"));
  const to = (page: string) => paths.shop(slug, page);
  const button = (page: string, words: string) => (
    <ButtonLink look="second" small to={to(page)}>
      {words}
    </ButtonLink>
  );
  return (
    <ShopPage
      work={work}
      on="Review"
      back="review/start"
      title={a.title}
      sub="Rough, but real. From now on it takes two minutes every Monday."
    >
      <Stack gap={[40, 60]}>
        <Falls label="From what came in to what you kept" rows={fourLines(a)} />
        <Tiles
          tiles={[
            ...(a.bag
              ? [
                  {
                    name: `One ${a.bag.label} ${a.bag.name} leaves`,
                    value: a.bag.left === null ? "Not known" : w.usd(a.bag.left),
                    sub: "At your counter",
                  },
                ]
              : []),
            ...(a.bagsForShop === null
              ? []
              : [
                  {
                    name: "The shop is paid for after",
                    value: w.count(a.bagsForShop, "bag"),
                    sub: a.hasWholesale ? "Each week, next to wholesale" : "Each week",
                  },
                ]),
            {
              name: "Of each dollar",
              value: `${Math.round(a.keptBps / 100)}¢`,
              sub: a.keptBps < 0 ? "Is missing" : "Stays with you",
            },
            {
              name: "How exact is this?",
              value: `Within ${a.withinPercent}%`,
              sub:
                a.guesses === 0
                  ? "All of it comes from you"
                  : `${w.sentence(w.numberWord(a.guesses))} ${a.guesses === 1 ? "guess is" : "guesses are"} still in it`,
            },
          ]}
        />
        {a.weigh || !a.counted || a.power ? (
          <Todos title="Make it exact, when you have a minute">
            {a.weigh ? (
              <Todo
                title={`Weigh one batch of ${a.weigh.name}`}
                text={`Your loss of ${w.percent(a.weigh.lossBps)} is a guess. One point more or less is about ${w.usd(a.weigh.pointCents)} a week.`}
              >
                {button("roasts/weigh", "Weigh a batch")}
              </Todo>
            ) : null}
            {!a.counted ? (
              <Todo title="Count your green once" text="Then we can tell you when to order.">
                {button("ahead/green/count", "Count the shelf")}
              </Todo>
            ) : null}
            {a.power ? (
              <Todo
                title="Add a photo of your last power bill"
                text={`Your guess was ${w.whole(a.power.cents)}.`}
              >
                {button("costs/receipt", "Take a photo")}
              </Todo>
            ) : null}
          </Todos>
        ) : null}
        <Row>
          <ButtonLink full="phone" to={to("review")}>
            Open my first review
          </ButtonLink>
        </Row>
      </Stack>
    </ShopPage>
  );
}
