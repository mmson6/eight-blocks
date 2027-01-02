"use client";

import { type AlertTopic, type AnswerOf, type getTeam, setAlerts } from "@eightblocks/contracts";
import { Rule, Stack, Toggle } from "@eightblocks/ui";
import { Fragment, useState } from "react";
import { askApi } from "../browser/api";
import { useAtOnce, Wrong } from "../browser/use-call";

export interface AlertChoice {
  readonly topic: AlertTopic;
  readonly name: string;
  readonly sub: string;
}

/** What this person hears about. A switch counts at once, and it is only theirs. */
export function AlertToggles({
  shop,
  alerts: first,
  choices,
}: {
  readonly shop: string;
  readonly alerts: AnswerOf<typeof getTeam>["alerts"];
  readonly choices: readonly AlertChoice[];
}) {
  const [alerts, setAll] = useState(first);
  // Whoever does the taxes hears of tax dates and of nothing else. A switch that says no is not there.
  const theirs = choices.filter((c) => c.topic in first);
  const { wrong, save } = useAtOnce();
  const change = (topic: AlertTopic, on: boolean) => {
    // One email for each order, or one a day: never both.
    const other =
      topic === "new_order_each"
        ? "new_orders_daily"
        : topic === "new_orders_daily"
          ? "new_order_each"
          : null;
    const both = on && other ? { [topic]: true, [other]: false } : { [topic]: on };
    const before = Object.fromEntries(Object.keys(both).map((t) => [t, alerts[t as AlertTopic] ?? false]));
    setAll((now) => ({ ...now, ...both }));
    save(
      async () => {
        await askApi(setAlerts, { params: { shop }, body: { alerts: { [topic]: on } } });
      },
      () => setAll((now) => ({ ...now, ...before })),
    );
  };
  return (
    <>
      <Stack gap={2}>
        {theirs.map((a, i) => (
          <Fragment key={a.topic}>
            {i > 0 ? <Rule /> : null}
            <Toggle
              label={a.name}
              sub={a.sub}
              on={alerts[a.topic] ?? false}
              onChange={(on) => change(a.topic, on)}
            />
          </Fragment>
        ))}
      </Stack>
      <Wrong>{wrong}</Wrong>
    </>
  );
}
