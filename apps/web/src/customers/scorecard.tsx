import type { Scorecard } from "@eightblocks/contracts";
import { SCORE_DAYS } from "@eightblocks/core/live";
import { Inline, Muted, Panel, Stack, State, Table, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";

/** What stands under the big words. */
function inShort(c: Scorecard): string {
  if (c.orders === 0) return "No order was due in these days.";
  if (!c.counts)
    return `${w.count(c.orders, "order")} so far. Everything counts from ${c.countsFrom} orders on.`;
  const onTime =
    c.onTime.share === null ? "" : `${w.reached(c.onTime.share, c.onTime.goal, "more")} ready on time, over `;
  return w.sentence(`${onTime}${w.count(c.orders, "order")}.`);
}
function whatFollows(c: Scorecard): string {
  switch (c.stands) {
    case "behind":
      return `Your coffees stand behind the others in our lists until every goal of the last ${SCORE_DAYS} days is met.`;
    case "hidden":
      return `Only people who have bought from you or follow you see your coffees in our lists, until every goal of the last ${SCORE_DAYS} days is met. Your own page works as always.`;
    default:
      return c.standing === "good" || c.standing === "too_new"
        ? ""
        : c.isEarly
          ? "Nothing changes by itself. One of us calls you."
          : "Nothing has changed yet. If it is still so in a month, your coffees stand behind the others until the number is back.";
  }
}

export function ScorecardOfShop({ shop, card: c }: { readonly shop: string; readonly card: Scorecard }) {
  const order = (number: string) => (
    <Inline key={number} to={paths.shop(shop, `orders/${number}`)}>
      {number}
    </Inline>
  );
  /** "1 late order: EB-1027", the newest five. */
  const these = (what: string, numbers: readonly string[]): ReactNode =>
    numbers.length === 0 ? null : (
      <>
        {w.count(numbers.length, what)}
        {numbers.length > 5 ? ", the last ones: " : ": "}
        {numbers.slice(-5).flatMap((n, i) => [i > 0 ? ", " : "", order(n)])}
      </>
    );
  const alone = "One alone never counts against you";
  const rows: readonly {
    readonly name: string;
    readonly met: boolean;
    readonly you: string;
    readonly goal: string;
    readonly how: ReactNode;
  }[] = [
    {
      name: w.GOALS.on_time,
      met: c.onTime.met,
      you: c.onTime.share === null ? "None yet" : w.reached(c.onTime.share, c.onTime.goal, "more"),
      goal: w.orMore(c.onTime.goal),
      how: these("late order", c.onTime.late) ?? "Every one was there on its day",
    },
    {
      name: w.GOALS.cancelled,
      met: c.cancelled.met,
      you: c.cancelled.share === null ? "None yet" : w.reached(c.cancelled.share, c.cancelled.goal, "less"),
      goal: w.orLess(c.cancelled.goal),
      how: these("order", c.cancelled.orders) ?? "Customer cancellations do not count",
    },
    {
      name: w.GOALS.mistakes,
      met: c.mistakes.met,
      you: c.orders === 0 ? "None yet" : `${c.mistakes.what.length} of ${c.orders}`,
      goal: w.orLess(c.mistakes.goal),
      how:
        c.mistakes.what.length === 0
          ? "Nothing went wrong on your side"
          : `${w.mistakesSay(c.mistakes.what.slice(-5))}${c.mistakes.what.length === 1 ? `. ${alone}` : ""}`,
    },
    {
      name: w.GOALS.answers,
      met: c.answers.met,
      you:
        c.answers.asked === 0
          ? "Nobody asked"
          : c.answers.minutes === null
            ? "No answer yet"
            : w.answeredIn(c.answers.minutes),
      goal: `Within ${w.count(c.answers.withinHours, "hour")}`,
      how: w.ofTenTimes(c.answers.goal),
    },
  ];
  const follows = whatFollows(c);
  return (
    <Stack gap={24}>
      <Panel>
        <Stack gap={4}>
          <Text strong tone="accent" size={14}>
            Last {SCORE_DAYS} days, {w.days(c.from, c.until)}
          </Text>
          <Title>{w.STANDINGS[c.standing]}</Title>
          <Text as="p">{inShort(c)}</Text>
          {follows ? <Text as="p">{follows}</Text> : null}
        </Stack>
      </Panel>
      <Table
        cards
        caption="Four numbers and their goals"
        columns={[
          { name: "What we count", width: "33%" },
          { name: "You", width: "15%" },
          { name: "Goal", width: "17%" },
          { name: "How it works" },
        ]}
        rows={rows.map((r) => ({
          key: r.name,
          cells: [
            r.name,
            r.met || !c.counts ? (
              r.you
            ) : (
              <State key="you" tone="bad">
                {r.you}
              </State>
            ),
            r.goal,
            r.how,
          ],
        }))}
      />
      <Muted as="p" size={14}>
        Counts only after {c.countsFrom} orders.{" "}
        {c.isEarly
          ? "Two months in a row under a goal, and one of us calls you. "
          : "Two months in a row under a goal, and your coffees stand behind the others until the number is back. "}
        Taste, the mail, snowstorms, and our own outages are left out. Nobody but you and us sees this page.
      </Muted>
    </Stack>
  );
}
