import type { AnswerOf, getQuality, listShopProblems, Work } from "@hereabouts/contracts";
import {
  ButtonLink,
  ChartBox,
  Columns,
  Halves,
  HBars,
  Inline,
  KEEP,
  Muted,
  Note,
  OnPhone,
  REST,
  Row,
  Stack,
  State,
  Table,
  Text,
  Tiles,
  Title,
} from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { AddProblem } from "./add-problem";
import { ADVICE, decidedWords, kindWords, mostOf, PLACE_WORDS, shareWords } from "./problem-words";

type Problems = AnswerOf<typeof listShopProblems>;
type Quality = AnswerOf<typeof getQuality>;

/** One thing to do, why, and the button that does it. */
export function Todos({
  title,
  todos,
}: {
  readonly title: string;
  readonly todos: readonly {
    readonly title: string;
    readonly text: ReactNode;
    readonly button?: { readonly label: string; readonly to: string } | undefined;
  }[];
}) {
  if (todos.length === 0) return null;
  return (
    <Stack gap={[8, 12]} as="section">
      <Title>{title}</Title>
      <ul className="todos">
        {todos.map((t) => (
          <li key={t.title}>
            <Stack gap={3} className="grow">
              <Text strong size={[17, 18]}>
                {t.title}
              </Text>
              <Muted size={[15, 16]} style={{ maxWidth: 680 }}>
                {t.text}
              </Muted>
            </Stack>
            {t.button ? (
              <ButtonLink look="second" small to={t.button.to}>
                {t.button.label}
              </ButtonLink>
            ) : null}
          </li>
        ))}
      </ul>
    </Stack>
  );
}

/** With fewer orders a share says nothing. */
const ENOUGH = 30;

export const problemsTitle = (p: Problems): string =>
  p.questions.length === 0
    ? "Nothing waits for you"
    : p.questions.length === 1
      ? "One problem needs you"
      : `${w.sentence(w.numberWord(p.questions.length))} problems need you`;

/** Everything that went wrong in six months (Web 14.1). */
export function ProblemsPage({
  work,
  page: p,
  adding,
  coffees,
}: {
  readonly work: Work;
  readonly page: Problems;
  /** The sheet "Add one from your own shop" is open. */
  readonly adding: boolean;
  readonly coffees: readonly {
    readonly product: string;
    readonly coffee: string;
    readonly roastedOn: string;
  }[];
}) {
  const to = (page: string) => paths.shop(work.slug, page);
  const here = p.problems.filter((x) => x.place === "hereabouts").length;
  const most = mostOf(p.problems);
  const advice = most ? ADVICE[most.kind] : undefined;
  return (
    <Stack gap={[36, 56]}>
      {p.questions.map((q) => (
        <Note
          key={q.id}
          kind="look"
          title={
            q.kind === "given_to_someone_else"
              ? `${w.shortName(q.name)} says somebody else took the bag`
              : q.kind === "not_found"
                ? `${w.shortName(q.name)} is at your counter, and the bag was not found`
                : `${w.shortName(q.name)}: ${w.problemInText(q.kind)}`
          }
        >
          <span>
            {q.handedOverAt
              ? `You marked it handed over on ${w.dayAndTime(q.handedOverAt, work.timeZone, work.today)}. `
              : ""}
            Please answer by {w.deadline(q.answerBy, work.timeZone, work.today)}.{" "}
            <Inline to={to(`problems/${q.id}`)}>Answer</Inline>
          </span>
        </Note>
      ))}
      {p.stops.map((s) => (
        <Note
          key={s.id}
          kind={s.kind === "safety" ? "bad" : "look"}
          title={`${s.coffee}, roasted ${w.day(s.roastedOn, work.today)}, is stopped`}
          live={false}
        >
          <Inline to={to(`problems/stopped/${s.id}`)}>What is left to do</Inline>
        </Note>
      ))}
      <Tiles
        tiles={[
          {
            name: `Since ${w.monthName(p.since, work.today)}`,
            value: String(p.problems.length),
            sub: `Of ${w.count(p.orders, "order")} here, and what you added`,
          },
          p.orders < ENOUGH
            ? { name: "Orders with one", value: `${here} of ${p.orders}`, sub: "We aim for under 2 in 100" }
            : {
                name: "In 100 orders",
                value: ((here / p.orders) * 100).toFixed(1),
                sub: "We aim for under 2",
              },
          ...(p.shopPaidCents === null
            ? []
            : [
                {
                  name: "They cost you",
                  value: w.dollars(p.shopPaidCents / 100),
                  sub: "New bags and labels",
                },
              ]),
          { name: "We paid", value: w.dollars(p.wePaidCents / 100), sub: "A burnt taste, a late box" },
        ]}
      />
      <Stack gap={[8, 12]} as="section">
        <Row between gap={16} wrap>
          <Title>All of them</Title>
          <AddProblem shop={work.slug} today={work.today} coffees={coffees} open={adding} />
        </Row>
        {p.problems.length === 0 ? (
          <Muted as="p" size={16}>
            Nothing went wrong. If something does, it stands here, with what it cost and who paid.
          </Muted>
        ) : (
          <Table
            caption="Problems"
            columns={[
              { name: "When", width: "9%" },
              { name: "Who", width: "13%" },
              { name: "What", width: "19%" },
              { name: "Coffee", width: "21%" },
              { name: "Decided", width: "19%" },
              ...(p.shopPaidCents === null ? [] : [{ name: "Cost you", width: "9%", right: true }]),
              { name: <span className="sr-only">Open</span> },
            ]}
            rows={p.problems.map((x) => {
              const waits = x.status === "waits_for_shop";
              const when = x.on === work.today ? "Today" : w.monthDay(x.on);
              const who = x.name ? w.shortName(x.name) : PLACE_WORDS[x.place];
              const cost = x.costCents === null ? "" : w.usd(x.costCents);
              const open =
                x.place === "hereabouts" ? (
                  <ButtonLink
                    key="open"
                    look={waits ? "main" : "second"}
                    small
                    to={to(`problems/${x.id}`)}
                    label={`${waits ? "Answer" : "Open"}: ${kindWords(x.kind)}, ${who}`}
                  >
                    {waits ? "Answer" : "Open"}
                  </ButtonLink>
                ) : null;
              return {
                key: x.id,
                cells: [
                  when,
                  who,
                  kindWords(x.kind),
                  x.coffee ?? "",
                  waits ? (
                    <State key="state" tone="look">
                      {decidedWords(x)}
                    </State>
                  ) : (
                    decidedWords(x)
                  ),
                  ...(p.shopPaidCents === null ? [] : [cost]),
                  open,
                ],
                phone: {
                  title: kindWords(x.kind),
                  sub: [x.coffee, `${when}, ${who}`].filter(Boolean).join(". "),
                  value: cost,
                  action: open,
                },
              };
            })}
          />
        )}
      </Stack>
      <Todos
        title="What the pattern says"
        todos={[
          ...(most && advice
            ? [
                {
                  title: `${shareWords(most.count, p.problems.length)}: ${kindWords(most.kind).toLowerCase()}`,
                  text: advice.text,
                  button: { label: advice.button, to: to(advice.to) },
                },
              ]
            : []),
          {
            title: "Is a whole roast bad?",
            text: "If two people say the same about one roast, or you taste it yourself, stop the batch.",
            button: { label: "Stop a batch", to: to("problems/stop") },
          },
        ]}
      />
    </Stack>
  );
}

const WHY = ["too_sour", "too_bitter", "too_light", "too_dark", "tasted_old"] as const;

export function patternTitle(q: Quality): string {
  const all = q.kinds.reduce((n, k) => n + k.count, 0);
  const [top] = q.kinds;
  if (!top || all < 2) return "What the pattern says";
  const share = top.count / all;
  if (share < 0.4) return "No kind of problem stands out";
  return `${share >= 0.6 ? "Most" : share >= 0.45 ? "Half" : "Many"} of your problems: ${kindWords(top.kind).toLowerCase()}`;
}

/** Kinds, months, and what people taste (Web 14.5). */
export function PatternPage({ work, quality: q }: { readonly work: Work; readonly quality: Quality }) {
  const to = (page: string) => paths.shop(work.slug, page);
  const all = q.kinds.reduce((n, k) => n + k.count, 0);
  const top = q.kinds[0]?.kind;
  const advice = top ? ADVICE[top] : undefined;
  const rate = (m: Quality["months"][number]) => (m.orders > 0 ? (m.problems / m.orders) * 100 : 0);
  const month = (on: string) => w.monthDay(on).slice(0, 3);
  const last = q.months.at(-1);
  return (
    <Stack gap={[44, 64]}>
      <Halves>
        <ChartBox
          title="Why people wrote to you"
          sub={`${w.count(all, "problem")} since ${w.monthName(q.since, work.today)}`}
        >
          {all === 0 ? (
            <Muted as="p">Nobody did. That is the best this page can say.</Muted>
          ) : (
            <HBars
              label="Kinds of problems"
              nameWidth={200}
              valueWidth={30}
              max={Math.max(5, ...q.kinds.map((k) => k.count)) + 0.5}
              rows={q.kinds.map((k, i) => ({
                name: kindWords(k.kind),
                value: k.count,
                text: String(k.count),
                color: i === 0 ? KEEP : REST,
              }))}
            />
          )}
        </ChartBox>
        <ChartBox
          title="Problems in 100 orders"
          sub="Month by month, all places"
          note="This month is not over. Small numbers jump, so open the cases before you worry."
          table={
            <Table
              caption="Problems in 100 orders"
              columns={[
                { name: "Month" },
                { name: "Problems", right: true },
                { name: "Orders", right: true },
                { name: "In 100", right: true },
              ]}
              rows={q.months.map((m) => ({
                key: m.month,
                cells: [w.monthName(m.month, work.today), m.problems, m.orders, rate(m).toFixed(1)],
              }))}
            />
          }
        >
          <Columns
            label="Problems in 100 orders, month by month"
            unit="count"
            left={40}
            steps={4}
            goal={{ value: 2, label: "Our aim: under 2" }}
            data={q.months.map((m, i) => ({
              name: w.monthName(m.month, work.today),
              label: month(m.month),
              value: rate(m),
              text: `${m.problems} in ${w.count(m.orders, "order")}`,
              ...(i === q.months.length - 1 && last && last.problems > 0
                ? { over: `${last.problems} in ${last.orders}`, strong: true }
                : {}),
            }))}
          />
        </ChartBox>
      </Halves>
      <Stack gap={[8, 12]} as="section">
        <Stack gap={4}>
          <Title>What people taste</Title>
          <Muted as="p" size={16}>
            We ask a week after somebody’s first bag of a coffee: would you buy it again? Totals only, never
            names.
          </Muted>
        </Stack>
        {q.tastes.length === 0 ? (
          <Muted as="p">Nobody has answered yet.</Muted>
        ) : (
          <>
            <OnPhone>
              <ul className="rows">
                {q.tastes.map((t) => (
                  <li key={t.coffee}>
                    <Stack className="grow">
                      <strong>{t.coffee}</strong>
                      <Muted size={14}>
                        {t.why
                          ? WHY.filter((k) => (t.why?.[k] ?? 0) > 0)
                              .map((k) => `${t.why?.[k]} ${w.OFF_WORDS[k].toLowerCase()}`)
                              .join(", ") || "Nothing was off"
                          : "Under 5 answers"}
                      </Muted>
                    </Stack>
                    {t.again === null ? null : <Again again={t.again} of={t.answers} />}
                  </li>
                ))}
              </ul>
            </OnPhone>
            <div className="on-computer">
              <Table
                caption="What people taste"
                columns={[
                  { name: "Coffee", width: "25%" },
                  { name: "Would buy again", width: "29%" },
                  ...WHY.map((k) => ({
                    name: k === "tasted_old" ? "Tasted old" : w.OFF_WORDS[k],
                    right: true,
                  })),
                ]}
                rows={q.tastes.map((t) => ({
                  key: t.coffee,
                  cells: [
                    t.coffee,
                    t.again === null ? (
                      <Muted key="few">Under 5 answers, not shown</Muted>
                    ) : (
                      <Again key="again" again={t.again} of={t.answers} />
                    ),
                    ...WHY.map((k) => (t.why?.[k] ? String(t.why[k]) : "")),
                  ],
                }))}
              />
            </div>
          </>
        )}
        <Muted as="p">Few answers can only hint, so we never turn them into a grade.</Muted>
      </Stack>
      <Todos
        title="What helps"
        todos={[
          ...(advice && top && all > 1
            ? [
                {
                  title: `Against “${kindWords(top).toLowerCase()}”`,
                  text: advice.text,
                  button: { label: advice.button, to: to(advice.to) },
                },
              ]
            : []),
          ...(top === "burnt_or_stale"
            ? []
            : [
                {
                  title: "Weigh each batch",
                  text: "A batch that loses too much shows the same hour.",
                  button: { label: "Roast log", to: to("roast-log") },
                },
              ]),
        ]}
      />
    </Stack>
  );
}

const Again = ({ again, of }: { readonly again: number; readonly of: number }) => (
  <span className="again">
    <span className="again__bar" aria-hidden="true">
      <span style={{ width: `${Math.round((again / of) * 100)}%` }} />
    </span>
    {again} of {of}
  </span>
);
